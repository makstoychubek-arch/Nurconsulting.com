/**
 * РНП: первая отрисовка таблицы не ждёт тяжёлую выборку по дням (финансы/реклама/FBS).
 * Запуск: npm run test:e2e. Путь к Chromium можно задать через PW_CHROMIUM.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ARTS = [{ nm: 1001, sa: 'a', cat: 'К1' }, { nm: 1002, sa: 'b', cat: 'К1' }, { nm: 2001, sa: 'c', cat: 'К2' }];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map((a, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: a.nm, seller_article: a.sa, name: a.sa, category: a.cat, is_active: true, cost_price: 1000, photo_url: null, sort_order: i })),
    rnp_daily_data: ARTS.flatMap((a, i) => Array.from({ length: 14 }, (_, d) => ({ cabinet_id: CAB, nm_id: a.nm, date: day(d), orders_count: 10 + i, orders_sum: 50000, sales_count: 6, sales_sum: 30000, ad_spend: 500, impressions: 1000, clicks: 50 }))),
};

(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true },
            functions: { 'wb-proxy': async () => ({}) },
        });
        const { page } = env;
        await page.setViewportSize({ width: 1500, height: 900 });
        await page.evaluate(() => showTab('rnp'));
        await page.waitForSelector('#rnp-sheet-tabs .rnp-pin .rnp-all-btn', { timeout: 15000 });
        const r = await page.evaluate(async () => {
            const bar = document.getElementById('rnp-sheet-tabs');
            const pill = bar.querySelector('.rnp-vpill'), btn = bar.querySelector('.rnp-all-btn');
            const x0 = [pill.getBoundingClientRect().left, btn.getBoundingClientRect().left];
            bar.style.width = '300px'; bar.scrollLeft = 400; await new Promise((q) => setTimeout(q, 50));
            return { scrollable: bar.scrollWidth > bar.clientWidth, scrolled: bar.scrollLeft, x0, x1: [pill.getBoundingClientRect().left, btn.getBoundingClientRect().left] };
        });
        assert.ok(r.scrollable && r.scrolled > 0, 'ряд не прокручивается: ' + JSON.stringify(r));
        assert.deepStrictEqual(r.x1.map(Math.round), r.x0.map(Math.round), 'закреплённые блоки сдвинулись: ' + JSON.stringify(r));
        console.log('ok   РНП: переключатель видов и «Общее» закреплены слева при прокрутке ряда');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
