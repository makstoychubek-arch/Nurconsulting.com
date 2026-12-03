// wb-balance-log: раз в час записывает баланс WB (current / for_withdraw) и разницу к прошлому снимку (владелец, 3 декабря 2026).
// Нужен для окна «Баланс WB по часам» на сайте. Только чтение из WB (лимит 1 запрос в минуту на аккаунт), запись в wb_balance_log. Храним 8 дней.
// Запуск: cron (service role) или вручную { cabinet_id }.
import '../_shared/wb-user-agent.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceAuthorized } from '../_shared/service-auth.ts';
import { sanitizeWbToken } from '../_shared/wb-cabinet-tokens.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const BALANCE_URL = 'https://finance-api.wildberries.ru/api/v1/account/balance';

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!await isServiceAuthorized(req, serviceKey)) return json({ error: 'Unauthorized' }, 401);
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey);
    const body = await req.json().catch(() => ({}));
    const only = body?.cabinet_id ? String(body.cabinet_id) : '';
    let q = admin.from('cabinets').select('id, name, wb_token').not('wb_token', 'is', null).gt('wb_token', '');
    if (only) q = q.eq('id', only);
    const { data: cabs, error } = await q;
    if (error) return json({ error: error.message }, 500);
    const results: Record<string, unknown>[] = [];
    for (const cab of (cabs || []) as { id: string; name: string; wb_token: string }[]) {
        const token = sanitizeWbToken(cab.wb_token);
        if (!token) { results.push({ cabinet: cab.name, error: 'нет токена' }); continue; }
        try {
            const res = await fetch(BALANCE_URL, { headers: { Authorization: token }, signal: AbortSignal.timeout(20000) });
            if (!res.ok) { results.push({ cabinet: cab.name, error: `HTTP ${res.status}` }); continue; }
            const b = await res.json();
            const cur = Number(b?.current), wd = Number(b?.for_withdraw);
            if (!Number.isFinite(cur)) { results.push({ cabinet: cab.name, error: 'нет поля current' }); continue; }
            const { data: prev } = await admin.from('wb_balance_log').select('current').eq('cabinet_id', cab.id).order('at', { ascending: false }).limit(1).maybeSingle();
            const delta = prev ? Math.round((cur - Number((prev as { current: number }).current)) * 100) / 100 : null;
            const { error: insErr } = await admin.from('wb_balance_log').insert({ cabinet_id: cab.id, current: cur, for_withdraw: Number.isFinite(wd) ? wd : null, currency: b?.currency ?? null, delta });
            if (insErr) throw new Error(insErr.message);
            await admin.from('wb_balance_log').delete().eq('cabinet_id', cab.id).lt('at', new Date(Date.now() - 8 * 86400_000).toISOString());
            results.push({ cabinet: cab.name, current: cur, delta });
        } catch (e) {
            results.push({ cabinet: cab.name, error: String((e as Error)?.message || e) });
        }
    }
    return json({ ok: true, results });
});
