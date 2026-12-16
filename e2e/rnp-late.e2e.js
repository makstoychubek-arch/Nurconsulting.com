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

const ORD = ARTS.flatMap((a, i) => Array.from({ length: 60 }, (_, d) => ({ nm_id: a.nm, order_date: day(d), orders_count: 10 + i + d, orders_sum: 50000, sales_count: 6, sales_sum: 30000 })));
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true, rnp_orders_daily: ORD },
            functions: { 'wb-proxy': async () => ({}) },
        });
        const { page } = env;
        page.on('console', (m) => { if (/RNP/.test(m.text())) console.log('   console:', m.text().slice(0, 160)); });
        const LATE = 700;
        // «поздние» данные (финансы, реклама, итоги, FBS, логистика) идут по очереди, каждая по 0,7 с
        await page.route(/rpc\/(rnp_fin_by_nm|rnp_cabinet_totals|rnp_cabinet_fin_split|rnp_cabinet_comm|rnp_log_split_by_nm|rnp_fbs_split|rnp_general_head)|advertising_daily_stats/, async (r) => { await new Promise((x) => setTimeout(x, LATE)); r.fallback(); });
        // каркас стоит в самой разметке, до любых скриптов: названия метрик и шапка уже есть в первом кадре
        const raw = await (await page.request.get(page.url().split('#')[0].replace(/\/[^/]*$/, '/') + 'dashboard.html')).text().catch(() => '');
        const m0 = raw.match(/<div class="rnp-sheet-body" id="rnp-sheet-body">([\s\S]*?)<\/div><!--\/rnp-frame-->/);
        assert.ok(m0 && /nrs-rnp-row/.test(m0[1]) && /Касса/.test(m0[1]) && /Продажи/.test(m0[1]), 'в dashboard.html нет статичного каркаса РНП');
        assert.ok(/id="rnp-sheet-tabs"><div class="nrs-wrap rnp-static-tabs"/.test(raw), 'в ленте вкладок нет статичных плашек');
        console.log('ok   каркас РНП (названия метрик, шапка, лента) стоит в разметке страницы');
        await page.evaluate(() => showTab('rnp'));
        await page.waitForFunction(() => [...document.querySelectorAll('.rnp-sheet-table td[data-rnp-metric="orders_count"]')].some((c) => parseFloat(c.getAttribute('data-rnp-value')) > 0), null, { timeout: 15000 });
        if (process.env.DBG) console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.rnp-sheet-table tr')].slice(0, 14).map((r) => (r.cells[0] || {}).textContent.trim().slice(0, 14) + ' | ' + (r.cells[5] ? r.cells[5].innerHTML.slice(0, 90) : '')))));
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
        const t0 = Date.now();
        const st1 = await page.evaluate(() => ({ lsk: document.querySelectorAll('.rnp-sheet-table td > i.rnp-lsk').length, zeros: [...document.querySelectorAll('.rnp-sheet-table tr')].filter((r) => /Реклама|Комиссия|Логистика/.test((r.cells[0] || {}).textContent || '')).length }));
        assert.ok(st1.lsk > 0, 'после появления заказов у поздних метрик нет плашек с бликом: ' + JSON.stringify(st1));
        console.log('ok   заказы уже есть, поздние метрики стоят плашками с бликом (' + st1.lsk + ' ячеек)');
        await page.waitForFunction(() => !document.querySelector('.rnp-sheet-table td > i.rnp-lsk'), null, { timeout: 20000 });
        console.log('ok   плашки ушли, когда пришли данные (' + (Date.now() - t0) + ' мс после заказов)');
        const real = await page.evaluate(() => [...document.querySelectorAll('.rnp-sheet-table td[data-rnp-metric="orders_count"]')].some((c) => parseFloat(c.getAttribute('data-rnp-value')) > 0));
        assert.ok(real, 'после догрузки цифры заказов пропали');
        console.log('ok   цифры заказов на месте');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
