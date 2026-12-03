// ozon-balance-log: раз в час записывает баланс Ozon (в рублях) и из чего он состоит, считает разницу к прошлому снимку.
// Нужен, чтобы понять, когда и что списывает с баланса (владелец, 2 декабря 2026). Только чтение из Ozon, запись в ozon_balance_log.
// Запуск: cron (service role) или вручную { cabinet_id }.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceAuthorized } from '../_shared/service-auth.ts';
import { ozonCall, OzonError, type FetchFn, type OzonCreds } from '../_shared/ozon-api.ts';
import { diffFlat, flatten } from '../_shared/ozon-balance-log.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fetchFn: FetchFn = (url, init) => fetch(url, init);

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!await isServiceAuthorized(req, serviceKey)) return json({ error: 'Unauthorized' }, 401);
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey);
    const body = await req.json().catch(() => ({}));
    const only = body?.cabinet_id ? String(body.cabinet_id) : '';
    let q = admin.from('cabinets').select('id, name, ozon_client_id, ozon_api_key').not('ozon_api_key', 'is', null).neq('ozon_api_key', '');
    if (only) q = q.eq('id', only);
    const { data: cabs, error } = await q;
    if (error) return json({ error: error.message }, 500);
    const results: Record<string, unknown>[] = [];
    for (const cab of (cabs || []) as { id: string; name: string; ozon_client_id: string; ozon_api_key: string }[]) {
        const creds: OzonCreds = { clientId: String(cab.ozon_client_id || '').trim(), apiKey: String(cab.ozon_api_key || '').trim() };
        if (!creds.clientId || !creds.apiKey) continue;
        try {
            const now = new Date();
            const today = now.toISOString().slice(0, 10);
            const yest = new Date(now.getTime() - 86400_000).toISOString().slice(0, 10);
            const first = today.slice(0, 8) + '01';
            // Баланс как в приложении Ozon («Текущий баланс») совпал с окном «вчера–сегодня»; окно «с начала месяца» даёт другое число (проверено 3 декабря 2026).
            // Основной снимок это окно вчера–сегодня, окно месяца пишем рядом (alt) для сверки.
            const r = await ozonCall(creds, '/v1/finance/balance', { date_from: yest, date_to: today }, fetchFn);
            let alt: Record<string, number> | null = null;
            try {
                const rm = await ozonCall(creds, '/v1/finance/balance', { date_from: first, date_to: today }, fetchFn);
                const tm = (rm.total || {}) as { closing_balance?: { value?: number }; opening_balance?: { value?: number } };
                alt = { month_closing: Number(tm.closing_balance?.value) || 0, month_opening: Number(tm.opening_balance?.value) || 0 };
            } catch { alt = null; }
            const t = (r.total || {}) as { closing_balance?: { value?: number; currency_code?: string }; opening_balance?: { value?: number } };
            const flat = flatten(r);
            const { data: prevRow } = await admin.from('ozon_balance_log').select('closing, flat, alt').eq('cabinet_id', cab.id).order('at', { ascending: false }).limit(1).maybeSingle();
            // прежние снимки (до 3 декабря) были по окну месяца: с ними не сравниваем, иначе разница будет ложной
            const prevAny = prevRow as { closing?: number; flat?: Record<string, number>; alt?: unknown } | null;
            const prev = prevAny && prevAny.alt ? prevAny : null;
            const closing = Number(t.closing_balance?.value) || 0;
            const diff = prev ? diffFlat(prev.flat, flat) : [];
            const { error: insErr } = await admin.from('ozon_balance_log').insert({
                cabinet_id: cab.id, closing, opening: Number(t.opening_balance?.value) || 0, currency: t.closing_balance?.currency_code || 'RUB',
                delta: prev ? Math.round((closing - Number(prev.closing || 0)) * 100) / 100 : null, flat, diff: diff.slice(0, 60), raw: r, alt,
            });
            if (insErr) throw new Error(insErr.message);
            results.push({ cabinet: cab.name, closing, delta: prev ? Math.round((closing - Number(prev.closing || 0)) * 100) / 100 : null, changed: diff.length });
        } catch (e) {
            results.push({ cabinet: cab.name, error: e instanceof OzonError ? `Ozon ${e.status}: ${e.message}` : String((e as Error)?.message || e) });
        }
    }
    return json({ ok: true, results });
});
