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
            // Дата Ozon по Москве (UTC+3). Баланс как в приложении («Текущий баланс») = закрытие окна «сегодня–сегодня»
            // (проверено 3 декабря 2026: 1 028 574,77 и в приложении 1 028 575). Из чего он состоит и что списывало берём из окна «с начала месяца»:
            // оно непрерывно в течение месяца, поэтому разницу между снимками можно честно считать.
            const msk = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
            const first = msk.slice(0, 8) + '01';
            const rd = await ozonCall(creds, '/v1/finance/balance', { date_from: msk, date_to: msk }, fetchFn);
            const rm = await ozonCall(creds, '/v1/finance/balance', { date_from: first, date_to: msk }, fetchFn);
            const td = (rd.total || {}) as { closing_balance?: { value?: number; currency_code?: string }; opening_balance?: { value?: number } };
            const tm = (rm.total || {}) as { accrued?: { value?: number }; closing_balance?: { value?: number }; opening_balance?: { value?: number } };
            const flat = flatten(rm);
            // «Начислено в <месяце>» в приложении = начислено за месяц без подписки «Аналитика Pro» и медийной рекламы (сошлось до рубля 3 декабря 2026)
            const accrued = Number(tm.accrued?.value) || 0;
            const accruedApp = Math.round((accrued - (flat['cashflows.services.analytics_pro.amount'] || 0) - (flat['cashflows.services.display_advertising_placement.amount'] || 0)) * 100) / 100;
            const alt = { v: 3, day: msk, month_closing: Number(tm.closing_balance?.value) || 0, month_opening: Number(tm.opening_balance?.value) || 0, day_opening: Number(td.opening_balance?.value) || 0, accrued_month: accrued, accrued_app: accruedApp };
            const { data: prevRow } = await admin.from('ozon_balance_log').select('closing, flat, alt').eq('cabinet_id', cab.id).order('at', { ascending: false }).limit(1).maybeSingle();
            const prevAny = prevRow as { closing?: number; flat?: Record<string, number>; alt?: { v?: number } | null } | null;
            // совместимы снимки с окном месяца: старые (без alt) и новые (v: 3); снимок v: 2 (окно вчера–сегодня) не сравниваем
            const compat = !!prevAny && (!prevAny.alt || prevAny.alt.v === 3);
            const closing = Number(td.closing_balance?.value) || 0;
            const prevClosing = prevAny && prevAny.alt && prevAny.alt.v === 3 ? Number(prevAny.closing || 0) : (prevAny ? Number(prevAny.closing || 0) : 0);
            const diff = compat ? diffFlat(prevAny!.flat, flat) : [];
            const delta = prevAny && prevAny.alt && prevAny.alt.v === 3 ? Math.round((closing - prevClosing) * 100) / 100 : null;
            const { error: insErr } = await admin.from('ozon_balance_log').insert({
                cabinet_id: cab.id, closing, opening: Number(td.opening_balance?.value) || 0, currency: td.closing_balance?.currency_code || 'RUB',
                delta, flat, diff: diff.slice(0, 60), raw: rm, alt,
            });
            if (insErr) throw new Error(insErr.message);
            // Храним неделю: старше 8 дней удаляем (владелец, 3 декабря 2026), чтобы журнал не рос
            await admin.from('ozon_balance_log').delete().eq('cabinet_id', cab.id).lt('at', new Date(Date.now() - 8 * 86400_000).toISOString());
            results.push({ cabinet: cab.name, closing, delta, accrued_app: accruedApp, changed: diff.length });
        } catch (e) {
            results.push({ cabinet: cab.name, error: e instanceof OzonError ? `Ozon ${e.status}: ${e.message}` : String((e as Error)?.message || e) });
        }
    }
    return json({ ok: true, results });
});
