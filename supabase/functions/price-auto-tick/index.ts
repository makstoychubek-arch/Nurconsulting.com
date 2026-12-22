// Автоцена (владелец, 5 декабря 2026): раз в сутки проходит по правилам price_auto_rules и считает шаг цены по каждому артикулу
// (понижение: нет заказов и много остатка; повышение: мало остатка или много заказов). ТЕСТОВЫЙ РЕЖИМ: пишет в price_auto_log статус 'planned'
// и НЕ отправляет цены в WB. Отправка включится отдельно (price_auto_config.live) только по слову владельца. Только сервис.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceAuthorized } from '../_shared/service-auth.ts';
import { pageAll } from '../_shared/page-all.ts';
import { decide, type DownRule, type UpRule } from '../_shared/price-auto.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const DAY = 86_400_000;

Deno.serve(async (req) => {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!await isServiceAuthorized(req, serviceKey)) return json({ ok: false, error: 'Unauthorized' }, 401);
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey);
    const now = Date.now();
    const { data: rules, error } = await admin.from('price_auto_rules').select('cabinet_id, group_key, nm_ids, down, up, snapshot');
    if (error) return json({ ok: false, error: error.message }, 500);
    let planned = 0, checked = 0;
    for (const r of (rules || []) as Array<{ cabinet_id: string; group_key: string; nm_ids: number[]; down: DownRule; up: UpRule; snapshot: Record<string, number> }>) {
        if (!r.down?.on && !r.up?.on) continue;
        const nms = (r.nm_ids || []).map(Number).filter((n) => n > 0);
        if (!nms.length) continue;
        const maxDays = Math.max(r.down?.days || 7, 3);
        const [oRes, sRes, pcRes, lgRes] = await Promise.all([
            pageAll(() => admin.from('wb_orders').select('nm_id, order_date').eq('cabinet_id', r.cabinet_id).in('nm_id', nms).eq('is_return', false).gte('order_date', new Date(now - maxDays * DAY).toISOString())),
            pageAll(() => admin.from('wb_stocks').select('nm_id, quantity, synced_at').eq('cabinet_id', r.cabinet_id).in('nm_id', nms).gte('synced_at', new Date(now - 2 * DAY).toISOString())),
            admin.from('price_changes').select('nm_id, new_price, new_discount, created_at').eq('cabinet_id', r.cabinet_id).in('nm_id', nms).order('created_at', { ascending: false }).limit(2000),
            admin.from('price_auto_log').select('nm_id, kind, new_price, created_at').eq('cabinet_id', r.cabinet_id).in('nm_id', nms).order('created_at', { ascending: false }).limit(2000),
        ]);
        const orders = (oRes.data || []) as Array<{ nm_id: number; order_date: string }>;
        const stockLatest = new Map<number, { at: string; q: number }>();
        for (const s of (sRes.data || []) as Array<{ nm_id: number; quantity: number; synced_at: string }>) {   // остаток = сумма складов самой свежей выгрузки
            const cur = stockLatest.get(s.nm_id);
            if (!cur || s.synced_at > cur.at) stockLatest.set(s.nm_id, { at: s.synced_at, q: Number(s.quantity) || 0 });
            else if (s.synced_at === cur.at) cur.q += Number(s.quantity) || 0;
        }
        for (const nm of nms) {
            checked++;
            let price = Number(r.snapshot?.[String(nm)]) || 0, lastChange = 0;
            const pc = ((pcRes.data || []) as Array<{ nm_id: number; new_price: number; new_discount: number; created_at: string }>).find((x) => Number(x.nm_id) === nm);
            if (pc) { price = Math.round(pc.new_price * (1 - (pc.new_discount || 0) / 100)); lastChange = new Date(pc.created_at).getTime(); }
            const lg = ((lgRes.data || []) as Array<{ nm_id: number; kind: string; new_price: number; created_at: string }>).find((x) => Number(x.nm_id) === nm);
            if (lg && new Date(lg.created_at).getTime() > lastChange) { price = lg.new_price; lastChange = new Date(lg.created_at).getTime(); }
            if (!(price > 0)) continue;
            const mine = orders.filter((o) => Number(o.nm_id) === nm);
            const w = r.down?.days || 7;
            const ctx = {
                price,
                stock: stockLatest.get(nm)?.q ?? 0,
                ordersWindow: mine.filter((o) => new Date(o.order_date).getTime() >= now - w * DAY).length,
                ordersPerDay: mine.filter((o) => new Date(o.order_date).getTime() >= now - 3 * DAY).length / 3,
                daysSinceChange: lastChange ? (now - lastChange) / DAY : 999,
            };
            const step = decide(r.down, r.up, ctx);
            if (!step) continue;
            const { error: e2 } = await admin.from('price_auto_log').insert({ cabinet_id: r.cabinet_id, group_key: r.group_key, nm_id: nm, kind: step.kind, old_price: price, new_price: step.newPrice, reason: step.reason, status: 'planned' });
            if (!e2) planned++;
        }
    }
    return json({ ok: true, rules: (rules || []).length, checked, planned, live: false });
});
