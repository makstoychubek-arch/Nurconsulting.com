/**
 * Дашборд на телефоне: готовые цифры с сервера (заказы dash_snapshots, финансы dash_fin_daily) показываются сразу, пока тяжёлые запросы ещё идут.
 * Запуск: node e2e/dash-snapshot.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const iso = (n) => new Date(Date.now() + 3 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const yIso = () => { const d = new Date(Date.now() + 0); return iso(1); };
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    dash_snapshots: [
        { cabinet_id: CAB, kind: 'ob3', d_from: iso(75), d_to: iso(1), updated_at: new Date().toISOString(), payload: { wb: [{ order_date: iso(40), orders_count: 7, sales_count: 3 }, { order_date: iso(2), orders_count: 40, sales_count: 10 }], oz: [] } },
        { cabinet_id: CAB, kind: 'ob', d_from: iso(28), d_to: iso(1), updated_at: new Date().toISOString(), payload: { wb: [{ order_date: iso(2), orders_count: 40, sales_count: 10 }, { order_date: iso(1), orders_count: 60, sales_count: 20 }], oz: [{ order_date: iso(1), orders_count: 25, sales_count: 5 }] } },
    ],
    dash_fin_daily: Array.from({ length: 28 }, (_, i) => ({ cabinet_id: CAB, d: iso(28 - i), cost_wb: i === 27 ? 5000 : 0, cost_oz: i === 27 ? 600 : 0,
        wb: { adv: i === 27 ? 60 : 0, tot: i === 27 ? { realization: 3000, to_transfer: 2100, delivery: 300, storage: 15, penalty: 0, deduction: 150, acceptance: 0, compensation: 0, additional: 0 } : {} },
        oz: i === 27 ? { realization: 1500, to_transfer: 1170, delivery_sum: 180, storage_sum: 6, penalty_sum: 0, deduction_sum: 90, ad_charged: 60 } : {} })),
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 60, tables, rpcs: { is_super_admin: true, rnp_orders_daily: [], ozon_orders_daily: [], rnp_cabinet_totals: [], rnp_cabinet_fin_split: [], ozon_finance_daily: [], ozon_rnp_articles: [] }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        // тяжёлые запросы идут долго: снимок должен успеть раньше
        await page.route(/\/rest\/v1\/rpc\/(rnp_orders_daily|ozon_orders_daily|rnp_cabinet_totals|rnp_cabinet_fin_split|ozon_finance_daily|ozon_rnp_articles)/, async (r) => { await sleep(6000); r.fallback(); });
        // заглушка базы не фильтрует строки, а настоящая база отдаёт одну строку по cabinet_id и kind
        await page.route(/\/rest\/v1\/dash_snapshots/, async (r) => { const k = new URL(r.request().url()).searchParams.get('kind') || ''; const ks = k.startsWith('in.(') ? k.slice(4, -1).split(',') : [k.replace(/^eq\./, '')]; const rows = tables.dash_snapshots.filter((x) => ks.includes(x.kind)); await r.fulfill({ json: rows, headers: { 'content-range': '0-0/1' } }); });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); try { localStorage.removeItem('nr_fin_last_' + currentCabinetId); } catch (_) {} });
        const t0 = Date.now();
        await page.waitForFunction(() => document.querySelector('#tm-big b') && !document.querySelector('#tm-rows .nrs') && /шт/.test(document.querySelector('#tm-tick b').textContent), null, { timeout: 4500 });
        const t1 = Date.now() - t0, t = await page.evaluate(() => [document.querySelector('#tm-rows b').textContent, document.querySelector('#tm-tick').textContent].join(' ').replace(/\s/g, ' '));
        assert.ok(/^4 500 /.test(t), 'реализация WB 3 000 и Ozon 1 500 из готовых цифр по дням: ' + t); assert.ok(/85 шт/.test(t), 'заказы вчера из снимка: WB 60, Ozon 25: ' + t);
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e снимок дашборда: цифры за ' + t1 + ' мс при запросах по 6 с — все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
