// ozon-reviews: отзывы Ozon. Вызов по расписанию отвечает на новые отзывы (тумблер «Ответы на отзывы» общий с WB, cabinet_features);
// вызов с сайта { action: 'list' | 'answer', cabinet_id, id?, text? }: отзывы без ответа и ручной ответ (владелец кабинета и команда).
// Журнал общий: review_reply_log, feedback_id = 'oz:' + id. Строка пишется ДО отправки, поэтому дважды на один отзыв не ответим.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceAuthorized } from '../_shared/service-auth.ts';
import { filterFeatureActive } from '../_shared/cabinet-features.ts';
import { geminiChat } from '../_shared/gemini-fallback.ts';
import { OZON_HOST, ozonCall, type FetchFn, type OzonCreds } from '../_shared/ozon-api.ts';
import { clean, hasText, messages, noTextReply, pick, PREFIX, type LogRow, type OzonReview } from '../_shared/ozon-reviews.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fetchFn: FetchFn = (url, init) => fetch(url, init);
const LIMIT = 8;
type Cab = { id: string; name: string; user_id?: string; ozon_client_id: string; ozon_api_key: string };
const credsOf = (c: Cab): OzonCreds => ({ clientId: String(c.ozon_client_id), apiKey: String(c.ozon_api_key) });

async function unanswered(c: Cab): Promise<OzonReview[]> {
    const r = await ozonCall(credsOf(c), '/v1/review/list', { limit: 100, sort_dir: 'DESC', status: 'UNPROCESSED' }, fetchFn);
    return (r.reviews as OzonReview[]) || [];
}
/** Публикация ответа: одна попытка (повтор мог бы создать второй комментарий). */
async function publish(c: Cab, id: string, text: string): Promise<string | null> {
    try {
        const r = await fetch(OZON_HOST + '/v1/review/comment/create', { method: 'POST', headers: { 'Client-Id': String(c.ozon_client_id), 'Api-Key': String(c.ozon_api_key), 'Content-Type': 'application/json' }, body: JSON.stringify({ review_id: id, text, mark_review_as_processed: true }), signal: AbortSignal.timeout(20000) });
        return r.ok ? null : `Ozon ${r.status}: ${(await r.text()).slice(0, 160)}`;
    } catch (e) { return String((e as Error)?.message || e).slice(0, 160); }
}
async function think(r: OzonReview, product: string): Promise<{ text: string; model: string } | null> {
    const msg = messages(r, product), key = (Deno.env.get('OPENAI_API_KEY') ?? '').trim(), model = (Deno.env.get('OPENAI_REVIEW_MODEL') ?? 'gpt-4o').trim();
    if (key) {
        try {
            const res = await fetch((Deno.env.get('OPENAI_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, temperature: 0.4, max_tokens: 260, messages: msg }), signal: AbortSignal.timeout(25000) });
            const t = res.ok ? clean((await res.json())?.choices?.[0]?.message?.content) : null;
            if (t) return { text: t, model };
        } catch { /* запасной вариант ниже */ }
    }
    const g = await geminiChat(msg, { temperature: 0.4, maxTokens: 260 }), t = g.ok && g.text ? clean(g.text) : null;
    return t ? { text: t, model: 'gemini' } : null;
}
// deno-lint-ignore no-explicit-any
async function names(admin: any, cab: string, list: OzonReview[]): Promise<Map<number, string>> {
    const { data } = list.length ? await admin.from('ozon_products').select('sku, offer_id, name').eq('cabinet_id', cab).in('sku', [...new Set(list.map((r) => r.sku))]) : { data: [] };
    return new Map(((data || []) as { sku: number; offer_id: string; name: string }[]).map((p) => [Number(p.sku), p.name || p.offer_id]));
}
// deno-lint-ignore no-explicit-any
async function save(admin: any, c: Cab, r: OzonReview, product: string, text: string, model: string): Promise<string | null> {
    const row = { cabinet_id: c.id, cabinet_name: c.name, feedback_id: PREFIX + r.id, nm_id: r.sku, rating: r.rating, review_text: r.text || null, reply_text: text, model, product_name: product || null, review_created_at: r.published_at, order_status: r.order_status || null, status: 'sending', sent_to_wb: false, sent_to_tg: false, created_at: new Date().toISOString() };
    const ins = await admin.from('review_reply_log').insert(row);
    if (ins.error) {
        if (ins.error.code !== '23505') return ins.error.message;
        // запись уже есть: берём её, только если прошлая попытка не удалась
        const up = await admin.from('review_reply_log').update(row).eq('cabinet_id', c.id).eq('feedback_id', row.feedback_id).eq('status', 'failed').select('id');
        if (up.error || !up.data?.length) return 'уже отвечен';
    }
    const err = await publish(c, r.id, text);
    await admin.from('review_reply_log').update(err ? { status: 'failed' } : { status: 'published', sent_to_wb: true, published_at: new Date().toISOString() }).eq('cabinet_id', c.id).eq('feedback_id', row.feedback_id);
    return err;
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const url = Deno.env.get('SUPABASE_URL') ?? '', service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', admin = createClient(url, service);
    const body = await req.json().catch(() => ({} as Record<string, unknown>)), F = 'id, name, user_id, ozon_client_id, ozon_api_key';
    try {
        if (body.action === 'list' || body.action === 'answer') {
            const auth = req.headers.get('Authorization') ?? '';
            const { data: { user } } = await createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: auth } } }).auth.getUser();
            if (!user) return json({ error: 'Invalid session' }, 401);
            const id = String(body.cabinet_id || ''); if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'cabinet_id required' }, 400);
            const { data: cab } = await admin.from('cabinets').select(F).eq('id', id).maybeSingle();
            const { data: staff } = await admin.from('team_staff').select('email').eq('email', String(user.email || '').toLowerCase()).maybeSingle();
            if (cab?.user_id !== user.id && !staff) return json({ error: 'Нет доступа к кабинету' }, 403);
            if (!cab?.ozon_api_key) return json({ error: 'В кабинете не подключён Ozon' }, 400);
            const list = await unanswered(cab), nm = await names(admin, cab.id, list);
            if (body.action === 'list') return json({ ok: true, reviews: list.map((r) => ({ ...r, product_name: nm.get(Number(r.sku)) || '' })) });
            const r = list.find((x) => x.id === String(body.id)), text = String(body.text || '').trim();
            if (!r) return json({ error: 'Отзыв уже отвечен или не найден' }, 404);
            if (text.length < 2 || text.length > 1000) return json({ error: 'Ответ от 2 до 1000 символов' }, 400);
            const err = await save(admin, cab, r, nm.get(Number(r.sku)) || '', text, 'manual');
            return err ? json({ error: err }, 502) : json({ ok: true });
        }
        if (!await isServiceAuthorized(req, service)) return json({ error: 'Unauthorized' }, 401);
        const { data: all, error } = await admin.from('cabinets').select(F).not('ozon_api_key', 'is', null).neq('ozon_api_key', '');
        if (error) throw error;
        const dry = body.dry_run === true, out: unknown[] = [];
        for (const c of await filterFeatureActive(admin, (all || []) as Cab[], 'reviews')) {
            try {
                const list = await unanswered(c);
                const { data: log, error: le } = await admin.from('review_reply_log').select('feedback_id, status, created_at').eq('cabinet_id', c.id).in('feedback_id', list.map((r) => PREFIX + r.id));
                if (le) throw le; // без журнала не отвечаем: можно ответить дважды
                const go = pick(list, (log || []) as LogRow[], Date.now(), LIMIT), nm = await names(admin, c.id, go), done: unknown[] = [];
                for (const r of go) {
                    const product = nm.get(Number(r.sku)) || '', a = hasText(r) ? await think(r, product) : { text: noTextReply(r), model: 'template' };
                    if (!a) { done.push({ rating: r.rating, skipped: 'нет ответа модели' }); continue; }
                    const err = dry ? null : await save(admin, c, r, product, a.text, a.model);
                    done.push({ rating: r.rating, review: r.text, reply: a.text, model: a.model, error: err || undefined });
                }
                out.push({ cabinet: c.name, unanswered: list.length, done });
            } catch (e) { out.push({ cabinet: c.name, error: String((e as Error)?.message || e).slice(0, 200) }); }
        }
        return json({ ok: true, dry, out });
    } catch (e) { return json({ error: String((e as Error)?.message || e).slice(0, 200) }, 500); }
});
