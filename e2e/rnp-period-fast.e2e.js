/**
 * РНП: смена периода внутри уже загруженного отрезка не ждёт базу (владелец, 20 декабря 2026, «мгновенно, раз и навсегда»).
 * Заказы по дням копятся одним отрезком на кабинет; другой период внутри него и возврат на прежний рисуются из памяти,
 * свежие приходят в фоне. Проверка: после первой загрузки база замедлена до 1,5 с, период 7 дней рисуется быстрее.
 * Запуск: node e2e/rnp-period-fast.e2e.js
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const NM = 1001;
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a0', cabinet_id: CAB, nm_id: NM, seller_article: 'a', name: 'a', category: 'К1', is_active: true, cost_price: 1000, photo_url: null, sort_order: 0 }],
};
const orders = Array.from({ length: 40 }, (_, d) => ({ nm_id: NM, order_date: day(d), orders_count: 5, orders_sum: 5000, returns_count: 0, price_base: 1000, price_disc: 1000, price_spp: 1000 }));
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let failed = 0;
    const run = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message || e).split('\n')[0]); } };
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true, rnp_orders_daily: orders }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        await page.evaluate(() => showTab('rnp'));
        await page.waitForFunction(() => document.querySelector('#tab-rnp .rnp-sheet-table td[data-rnp-metric="orders_count"]'), null, { timeout: 20000 });
        await page.evaluate(async () => { await RNP.setDateRange(new Date(Date.now() + 6 * 3600e3 - 27 * 864e5).toISOString().slice(0, 10), new Date(Date.now() + 6 * 3600e3 - 864e5).toISOString().slice(0, 10)); });
        await page.waitForTimeout(2500);
        await run('отрезок заказов лежит в памяти устройства', async () => {
            const k = await page.evaluate(() => Object.keys(localStorage).filter((x) => x.startsWith('nr_rng_v1_rnp_orders_daily_')));
            assert.ok(k.length === 1, 'ключей: ' + k.length);
        });
        const LAT = 1500;
        let calls = 0;
        await page.route(/rpc\/rnp_orders_daily/, async (r) => { calls++; await new Promise((x) => setTimeout(x, LAT)); await r.fallback(); });
        const t0 = Date.now();
        await page.evaluate(() => { const f = new Date(Date.now() + 6 * 3600e3 - 7 * 864e5).toISOString().slice(0, 10), t = new Date(Date.now() + 6 * 3600e3 - 864e5).toISOString().slice(0, 10); RNP.setDateRange(f, t); });
        await page.waitForFunction(() => document.querySelectorAll('#tab-rnp .rnp-sheet-table td[data-rnp-metric="orders_count"]').length > 0 && !document.querySelector('#rnp-sheet-body[data-rnp-wait]'), null, { timeout: 20000, polling: 50 });
        const dt = Date.now() - t0;
        await run('период 7 дней внутри загруженных 28 рисуется быстрее, чем отвечает база (' + dt + ' мс при базе ' + LAT + ' мс)', async () => assert.ok(dt < LAT, dt + ' мс'));
        await run('ошибок скриптов нет', async () => assert.deepStrictEqual(env.errors || [], []));
    } finally { await browser.close(); srv.close(); }
    if (failed) { console.log('e2e быстрой смены периода: провалено ' + failed); process.exit(1); }
    console.log('e2e быстрой смены периода: все проверки прошли');
})();
