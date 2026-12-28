/** Площадку сменили и сразу вернули (WB → Ozon → WB, и наоборот): поздний ответ прежней площадки не подставляется в новую. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - (n + 1) * 86400e3).toISOString().slice(0, 10);
const oart = { id: 'ozon-a', name: 'озон_товар', nm_id: 9993927562, category: 'ОзонГруппа', is_active: true, cost_price: 100, sort_order: 0, manual_data: {}, other_costs_unit: 0, logistics_unit: 0 };
const fin = (nm, n) => Array.from({ length: 20 }, (_, d) => ({ cabinet_id: CAB, nm_id: nm, date: day(d), orders_count: n, funnel_orders: n, orders_sum: n * 1000, sales_count: n, sales_sum: n * 1000, realization: n * 1000, to_transfer: n * 780 }));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Z', wb_token_set: true, ozon_client_id: '123', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: [1001, 1002].map((n, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: n, name: 'вб_товар_' + i, category: 'ВбГруппа', is_active: true, cost_price: 700, sort_order: i })),
    rnp_daily_data: fin(1001, 21).concat(fin(1002, 21)), ozon_products: [], ozon_stocks: [],
};
const rpcs = { is_super_admin: true, ozon_rnp_articles: [oart], ozon_finance_daily: fin(oart.nm_id, 7), ozon_stock_rows: [], ozon_orders_daily: [] };
(async () => {
    const srv = await serve(), browser = await chromium.launch();
    let bad = 0;
    try {
        for (const [tab, open] of [['rnp', "NrNav.go('rnp','rnp')"], ['rnp-planfact', "NrNav.go('rnp','planfact')"]]) for (const [home, away, slow] of [['wb', 'ozon', /ozon_/], ['ozon', 'wb', /rest\/v1\/(rnp_articles|rnp_daily_data)|rnp_cabinet/]]) {
            const { page, ctx, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs, functions: { 'wb-proxy': async () => ({}) } });
            await page.evaluate((m) => { document.getElementById('nr-splash')?.remove(); NrMp.set(m); }, home);
            await page.evaluate(open); await page.waitForTimeout(3000);
            await page.route(slow, async (r) => { await new Promise((d) => setTimeout(d, 1800)); return r.fallback(); });
            await page.evaluate((m) => NrMp.set(m), away); await page.waitForTimeout(700);
            await page.evaluate((m) => NrMp.set(m), home); await page.waitForTimeout(5000);
            const r = await page.evaluate((t) => ({ mp: NrMp.get(), txt: document.getElementById('tab-' + t).innerText + ' ' + [...document.getElementById('tab-' + t).querySelectorAll('[title],[aria-label],[alt]')].map((e) => (e.title || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.alt || '')).join(' '), // группы в полосе без надписей: имя в подсказке
                cats: [...document.querySelectorAll('#tab-' + t + ' [data-nmid], #tab-' + t + ' [data-nm]')].length }), tab);
            const own = home === 'wb' ? /ВбГруппа|вб_товар/i : /ОзонГруппа|озон_товар/i, alien = home === 'wb' ? /ОзонГруппа|озон_товар/i : /ВбГруппа|вб_товар/i;
            try { assert.strictEqual(r.mp, home); assert.ok(own.test(r.txt), 'свои товары на месте'); assert.ok(!alien.test(r.txt), 'чужих товаров нет'); assert.deepStrictEqual(errors.filter((e) => !/404|400|favicon/.test(e)), []); console.log('ok   ' + tab + ': ' + home + ' → ' + away + ' → ' + home); }
            catch (e) { bad++; console.log('FAIL ' + tab + ': ' + home + ' → ' + away + ' → ' + home + ': ' + e.message.slice(0, 200) + ' | ' + r.txt.replace(/\s+/g, ' ').slice(0, 260)); }
            await ctx.close();
        }
    } finally { await browser.close(); srv.close(); }
    if (bad) process.exit(1);
    console.log('e2e смены площадки на полпути: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
