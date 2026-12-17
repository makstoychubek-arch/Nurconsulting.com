// Снимок цен WB раз в сутки (владелец, 17 декабря 2026): по каждому кабинету с токеном берёт текущие цены артикулов из РНП
// (discounts-prices-api) и пишет в price_snapshots (одна строка на кабинет, артикул и день). Только чтение из WB, только сервис.
import '../_shared/wb-user-agent.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceAuthorized } from '../_shared/service-auth.ts';
import { PRICES_API } from '../_shared/wb-agent-wow.ts';
import { parseGoods, chunk } from '../_shared/price-snapshot.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!await isServiceAuthorized(req, serviceKey)) return json({ ok: false, error: 'Unauthorized' }, 401);
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey);
    const day = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);   // день по Бишкеку
    const { data: cabs, error } = await admin.from('cabinets').select('id, wb_token').not('wb_token', 'is', null);
    if (error) return json({ ok: false, error: error.message }, 500);
    let saved = 0, failed = 0;
    for (const cab of (cabs || []) as Array<{ id: string; wb_token: string }>) {
        if (!cab.wb_token) continue;
        const { data: arts } = await admin.from('rnp_articles').select('nm_id').eq('cabinet_id', cab.id).limit(5000);
        const nms = [...new Set(((arts || []) as Array<{ nm_id: number }>).map((a) => Number(a.nm_id)).filter((n) => n > 0))];
        for (const part of chunk(nms, 200)) {
            try {
                const res = await fetch(`${PRICES_API}/api/v2/list/goods/filter`, { method: 'POST', headers: { Authorization: cab.wb_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ nmList: part }) });
                if (!res.ok) { failed++; continue; }
                const rows = parseGoods(await res.json()).map((r) => ({ cabinet_id: cab.id, day, ...r }));
                if (!rows.length) continue;
                const { error: e2 } = await admin.from('price_snapshots').upsert(rows, { onConflict: 'cabinet_id,nm_id,day' });
                if (e2) failed++; else saved += rows.length;
            } catch (_e) { failed++; }
            await new Promise((r) => setTimeout(r, 300));   // WB ограничивает частоту запросов
        }
    }
    return json({ ok: true, day, cabinets: (cabs || []).length, saved, failed });
});
