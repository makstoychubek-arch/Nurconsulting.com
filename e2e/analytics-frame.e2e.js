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
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1500, height: 900 });
        await page.evaluate(() => { try { localStorage.setItem('nr_sub_analytics', 'content'); } catch (e) {} showTab('analytics'); });
        await page.waitForSelector('#an2-tabs .an2-b', { state: 'attached', timeout: 15000 });
        await page.evaluate(() => NrNav.go('analytics', 'stock'));
        await page.waitForTimeout(800); if (process.env.DBG) console.log(await page.evaluate(() => { const t = document.getElementById('tab-analytics'); const b = document.querySelector('#an2-tabs .an2-b'); const cs = getComputedStyle(t); return JSON.stringify({ cls: t.className, disp: cs.display, vis: cs.visibility, op: cs.opacity, bw: b.getBoundingClientRect().width, bh: b.getBoundingClientRect().height, cur: typeof getCurrentActiveTab === 'function' ? getCurrentActiveTab() : '' }); }));
        await page.waitForSelector('#an2-tabs .an2-b', { state: 'visible', timeout: 5000 });
        const n = await page.evaluate(() => document.querySelectorAll('#an2-tabs .an2-b').length);
        assert.strictEqual(n, 6, 'в переключателе ' + n + ' разделов вместо 6');
        const first = await page.evaluate(() => ({ on: document.querySelector('#an2-tabs .an2-b.on').dataset.an, vis: [...document.querySelectorAll('.an2-pane')].filter((p) => !p.hidden).length, kpi: document.querySelectorAll('.an2-pane:not([hidden]) .an2-k').length, hasOld: !!document.querySelector('.an-tab, #cc-root, #wo-root, #rv-root, #an-rnp-root') }));
        assert.deepStrictEqual(first, { on: 'stock', vis: 1, kpi: 4, hasOld: false }, 'первый экран: ' + JSON.stringify(first));
        console.log('ok   шесть разделов, по умолчанию «Запас», старых вкладок нет, прежний подраздел «content» не ломает');
        for (const id of ['returns', 'ads', 'abc', 'season', 'price', 'stock']) {
            await page.click('#an2-tabs [data-an="' + id + '"]');
            const r = await page.evaluate((id) => ({ on: document.querySelector('#an2-tabs .an2-b.on').dataset.an, vis: [...document.querySelectorAll('.an2-pane')].filter((p) => !p.hidden).map((p) => p.id), rows: document.querySelectorAll('#an-' + id + ' .an2-r').length, lab: document.querySelector('#an2-tabs .an2-b.on span').getBoundingClientRect().width > 0 }), id);
            assert.deepStrictEqual([r.on, r.vis.join(), r.lab], [id, 'an-' + id, true], 'раздел ' + id + ': ' + JSON.stringify(r));
            assert.ok(r.rows >= 9, 'в разделе ' + id + ' мало строк каркаса: ' + r.rows);
        }
        console.log('ok   каждый раздел открывается, у выбранного подпись, строки каркаса на месте');
        await page.evaluate(() => NrNav.go('analytics', 'price'));
        await page.waitForTimeout(300);
        assert.strictEqual(await page.evaluate(() => document.querySelector('#an2-tabs .an2-b.on').dataset.an), 'price', 'левое меню не переключает раздел');
        const items = await page.evaluate(() => [...document.querySelectorAll('#fly-analytics .nav-item, #fly-analytics [data-nr-it]')].length);
        if (process.env.SHOT) { await page.setViewportSize({ width: 1500, height: 900 }); await page.evaluate(() => NrNav.go('analytics', 'ads')); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT }); }
        console.log('ok   левое меню переключает раздел (пунктов во всплывающем меню: ' + items + ')');
        // телефонная ширина: переключатель и карточки без горизонтальной прокрутки страницы
        await page.setViewportSize({ width: 390, height: 800 });
        await page.waitForTimeout(200);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(ov <= 1, 'горизонтальная прокрутка страницы на 390: ' + ov);
        console.log('ok   на ширине 390 страница не уезжает вбок');
        assert.deepStrictEqual(errs, [], 'ошибки страницы: ' + errs.join(' | '));
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
