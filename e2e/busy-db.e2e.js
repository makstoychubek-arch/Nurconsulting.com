/**
 * База занята (statement timeout) и память браузера полна: РНП повторяет загрузку сам, английских ошибок нет,
 * новый кэш записывается, а настройки и планы человека остаются.
 * Запуск: node e2e/busy-db.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ARTS = [1001, 1002, 1003];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map((nm, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, seller_article: 'арт' + nm, name: 'арт' + nm, category: 'К', is_active: true, cost_price: 1000, sort_order: i })),
    rnp_daily_data: ARTS.flatMap((nm) => Array.from({ length: 14 }, (_, d) => ({ id: nm * 100 + d, cabinet_id: CAB, nm_id: nm, date: day(d), orders_count: 10, orders_sum: 50000, sales_count: 6, sales_sum: 30000 }))),
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    const base = 'http://127.0.0.1:' + srv.address().port, opt = { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } };
    try {
        const { page } = await openApp(browser, base, opt);
        let left = 2, asked = 0;
        await page.route(/\/rpc\/rnp_orders_daily/, (r) => { asked++; return left-- > 0 ? r.fulfill({ status: 500, json: { code: '57014', message: 'canceling statement due to statement timeout' } }) : r.fallback(); });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); showTab('rnp'); });
        const seen = page.waitForFunction(() => /canceling statement/i.test(document.body.innerText), null, { timeout: 12000 }).then(() => true, () => false);
        await page.waitForSelector('#tab-rnp .rnp-sheet-table', { timeout: 20000 });
        await page.waitForTimeout(500);
        assert.ok(asked >= 3, 'РНП повторил загрузку сам: запросов ' + asked);
        assert.strictEqual(await seen, false, 'технической ошибки на экране нет');
        console.log('ok   база занята: РНП загрузился сам с повтора, ошибки на экране не было');

        const r = await page.evaluate((cab) => {
            const big = 'я'.repeat(300000), out = { plan: 'план человека' };
            localStorage.setItem('nr_plansheet_' + cab, out.plan);
            for (let i = 0; i < 60; i++) localStorage.setItem('nr_fin_v1_' + cab + '_2026-01-01_' + i, big);
            localStorage.setItem('nr_ob_big', big);
            out.last = (localStorage.getItem('nr_fin_v1_' + cab + '_2026-01-01_59') || '').length;
            out.keep = localStorage.getItem('nr_plansheet_' + cab); out.auth = !!localStorage.getItem('sb-fiukyfyhotctvfdidktx-auth-token'); out.other = (localStorage.getItem('nr_ob_big') || '').length;
            // чистить больше нечего: ошибка честно доходит до вызывающего
            Object.keys(localStorage).filter((k) => NrStore.isCache(k)).forEach((k) => localStorage.removeItem(k));
            try { localStorage.setItem('nr_ob_big', 'я'.repeat(6e6)); out.err = ''; } catch (e) { out.err = e.name; }
            return out;
        }, CAB);
        assert.deepStrictEqual(r, { plan: 'план человека', last: 300000, keep: 'план человека', auth: true, other: 300000, err: 'QuotaExceededError' });
        console.log('ok   память полна: старые снимки убраны, новое записано, план и вход на месте');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
