// wb-promos: товары в обычных акциях WB (календарь акций, только чтение). Вызывает сайт от имени пользователя.
//   { cabinet_id } → { promos: [{ id, name, start, end, items: [{ nm_id, price, plan_price, discount, plan_discount }] }], auto: [{ id, name, start, end }], error? }
// Автоакции WB список товаров не отдаёт (в документации «not applicable for auto promotions»), поэтому они только перечислены.
import '../_shared/wb-user-agent.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { parseItems, parsePromos, pickRegular } from '../_shared/wb-promos.ts';
import { pickCabinetToken } from '../_shared/wb-cabinet-tokens.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const API = 'https://dp-calendar-api.wildberries.ru/api/v1/calendar/promotions';

async function wb(path: string, token: string): Promise<{ status: number; body: any }> {
    const r = await fetch(API + path, { headers: { Authorization: token } });
    const body = await r.json().catch(() => null);
    return { status: r.status, body };
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const url = Deno.env.get('SUPABASE_URL') ?? '', anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '', service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const auth = req.headers.get('Authorization') ?? '';
    if (!auth) return json({ error: 'Unauthorized' }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Invalid session' }, 401);
    const body = await req.json().catch(() => ({} as Record<string, unknown>));
    const cabinetId = String(body.cabinet_id || '');
    if (!/^[0-9a-fA-F-]{36}$/.test(cabinetId)) return json({ error: 'cabinet_id required' }, 400);
    // Доступ: кабинет виден пользователю по его правам (RLS), токен читаем сервисным ключом.
    const { data: vis } = await userClient.from('cabinets').select('id').eq('id', cabinetId).maybeSingle();
    if (!vis) return json({ error: 'Нет доступа к кабинету' }, 403);
    const admin = createClient(url, service);
    const { data: cab } = await admin.from('cabinets').select('id, wb_token, wb_token_analytics, wb_token_promotion').eq('id', cabinetId).maybeSingle();
    const token = cab ? pickCabinetToken(cab, 'default') : '';
    if (!token) return json({ error: 'no_token' });

    const now = Date.now(), from = new Date(now - 864e5).toISOString().slice(0, 19) + 'Z', to = new Date(now + 30 * 864e5).toISOString().slice(0, 19) + 'Z';
    const list = await wb(`?startDateTime=${from}&endDateTime=${to}&allPromo=false&limit=100&offset=0`, token);
    if (list.status === 401 || list.status === 403) return json({ error: 'no_access' });
    if (list.status !== 200) return json({ error: 'wb_' + list.status });
    const { regular, auto } = pickRegular(parsePromos(list.body), now);
    const promos: unknown[] = [];
    for (const p of regular.slice(0, 20)) {
        const items = [];
        for (let off = 0; off < 5000; off += 1000) {
            await sleep(650); // лимит WB: 10 запросов за 6 секунд
            const r = await wb(`/nomenclatures?promotionID=${p.id}&inAction=true&limit=1000&offset=${off}`, token);
            if (r.status !== 200) break;
            const part = parseItems(r.body); items.push(...part);
            if (part.length < 1000) break;
        }
        promos.push({ id: p.id, name: p.name, start: p.start, end: p.end, items });
    }
    return json({ promos, auto: auto.map((p) => ({ id: p.id, name: p.name, start: p.start, end: p.end })) });
});
