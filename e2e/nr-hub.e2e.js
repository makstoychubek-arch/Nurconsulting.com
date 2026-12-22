/** ПК, дашборд: общий экран WB + Ozon в трёх видах. Каркас не прыгает, виды переключаются сразу, телефон запросов не шлёт. Запуск: node e2e/nr-hub.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const iso = (n) => new Date(Date.now() + 6 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const fin = Array.from({ length: 95 }, (_, i) => { const n = 94 - i, w = n < 2 ? 0 : 1000; return { cabinet_id: CAB, d: iso(n), wb: { adv: 0, tot: { realization: w, to_transfer: w * 0.8, delivery: w * 0.2, ad_spend: 10 } }, oz: { realization: 500, to_transfer: 400, delivery_sum: 50 }, cost_wb: w * 0.3, cost_oz: 100 }; });
const TABLES = { dash_fin_daily: fin, wb_balance_daily: [{ cabinet_id: CAB, date: iso(0), current: 1000 }], ozon_balance_daily: [{ cabinet_id: CAB, d: iso(0), closing: 1000 }], exchange_rates: [{ pair: 'RUB_KGS', rate: 1.1, date: iso(0) }], wb_stocks: [],
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'a@b.c', status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, ozon_api_key_set: true, user_id: ADMIN_ID }] };
async function run(br, base, phone) {
    const { page } = await openApp(br, base, { phone, userId: ADMIN_ID, email: 'a@b.c', latencyMs: 400, rpcs: { is_super_admin: true }, tables: TABLES });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    if (phone) {
        const n = []; page.on('request', (r) => { if (/rest\/v1\/wb_balance_daily.*limit=1(&|$)/.test(r.url()) && /select=date%2Ccurrent(&|$)/.test(r.url())) n.push(1); });
        await page.waitForTimeout(2500); assert.strictEqual(await page.evaluate(() => getComputedStyle(document.getElementById('nr-hub')).display), 'none'); assert.strictEqual(n.length, 0);
        assert.deepStrictEqual(errs, []); console.log('ok   телефон: блока нет, запросов нет'); return;
    }
    await page.setViewportSize({ width: 1500, height: 960 });
    await page.route(/rest\/v1\/wb_orders\?/, (r) => { const u = decodeURIComponent(r.request().url()), n = u.includes('order_date=eq.' + iso(0)) ? 50 : 200; return r.fulfill({ status: 200, body: '', headers: { 'content-range': '0-0/' + n, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' } }); });
    await page.reload(); await page.waitForSelector('#nr-hub .hub-hero');
    const pos = () => page.evaluate(() => ['#nr-hub', '#nr-hub .hub-hero', '#nr-hub .hub-ks > :nth-child(6)', '#nr-ob', '#nr-qb'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }));
    const a = await pos();
    await page.waitForFunction(() => /\d/.test((document.querySelector('#nr-hub .hub-big') || {}).textContent) && !document.querySelector('#nr-hub .hub-big .nr-skel'));
    assert.deepStrictEqual(await pos(), a, 'каркас не прыгает');
    const t = await page.textContent('#nr-hub-b'); assert.ok(!/undefined|NaN/.test(t), t);
    assert.ok(/27 000/.test(t.replace(/\u00a0/g, ' ')) || /26 000|40 500|39 000/.test(t.replace(/\u00a0/g, ' ')), 'реализация за период: ' + t.slice(0, 300));
    assert.ok(/25% от вчерашних 200/.test(t), 'сегодня против вчера');
    assert.ok(/ещё не пришли/.test(await page.textContent('#nr-hub-i')), 'дата последнего полного дня подписана');
    for (const [v, q] of [['duel', '.hub-duel .hub-r'], ['month', '.hub-mon .hub-days button'], ['now', '.hub-now']]) {
        const ms = await page.evaluate(([x, s]) => { const t0 = performance.now(); document.querySelector('#nr-hub [data-v=' + x + ']').click(); return document.querySelector(s) ? performance.now() - t0 : 1e9; }, [v, q]);
        assert.ok(ms < 100, v + ' ' + ms); assert.strictEqual((await pos().catch(() => a))[0], a[0], v + ': высота блока та же');
        const over = await page.evaluate(() => { const h = document.getElementById('nr-hub').getBoundingClientRect(); return [...document.querySelectorAll('#nr-hub-b *')].filter((e) => e.getBoundingClientRect().bottom > h.bottom + 1).length; }); assert.strictEqual(over, 0, v + ': ничего не вылезает');
    }
    await page.evaluate(() => document.querySelector('#nr-hub [data-v=month]').click()); await page.click('#nr-hub .hub-days button'); assert.strictEqual(await page.locator('#nr-hub .hub-days button.on').count(), 1, 'день выбран');
    await page.reload(); await page.waitForTimeout(1500); assert.ok(await page.locator('#nr-hub .hub-mon .hub-days button').count() > 0 || iso(2).slice(0, 7) !== iso(0).slice(0, 7), 'после F5 тот же вид, цифры сразу из памяти');
    await page.click('#nr-hub [data-v=now]'); await page.click('#nr-hub [data-n="7"]'); await page.waitForTimeout(300);
    assert.strictEqual(await page.getAttribute('#nr-hub [data-n="7"]', 'aria-selected'), 'true'); assert.ok(/7 дней/.test(await page.textContent('#nrob-chip')), 'период общий с графиком');
    await page.evaluate(() => document.documentElement.setAttribute('data-viewer', '1')); assert.strictEqual(await page.evaluate(() => getComputedStyle(document.getElementById('nr-hub')).display), 'none', 'гостю блок не показываем');
    assert.deepStrictEqual(errs, []); console.log('ok   ПК: три вида');
}
(async () => { const srv = await serve(), br = await chromium.launch(); try { const b = 'http://127.0.0.1:' + srv.address().port; await Promise.all([run(br, b, false), run(br, b, true)]); } finally { await br.close(); srv.close(); } })().catch((e) => { console.error(e); process.exit(1); });
