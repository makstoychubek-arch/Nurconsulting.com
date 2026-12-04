/**
 * РНП на ПК: шторка и затемнение только при смене площадки, а не при смене артикула, «Общий» или «по артикулам».
 * Запуск: npm run test:e2e. Путь к Chromium можно задать через PW_CHROMIUM.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ARTS = [{ nm: 1001, sa: 'костюм_оверсайз_бежевый', cat: 'К1' }, { nm: 1002, sa: 'b', cat: 'К1' }, { nm: 2001, sa: 'c', cat: 'К2' }];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map((a, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: a.nm, seller_article: a.sa, name: a.sa, category: a.cat, is_active: true, cost_price: 1000, photo_url: null, sort_order: i })),
    rnp_daily_data: ARTS.flatMap((a, i) => Array.from({ length: 14 }, (_, d) => ({ cabinet_id: CAB, nm_id: a.nm, date: day(d), orders_count: 10 + i, orders_sum: 50000, sales_count: 6, sales_sum: 30000, ad_spend: 500, impressions: 1000, clicks: 50 }))),
};

(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        await page.setViewportSize({ width: 1400, height: 900 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); showTab('rnp'); });
        await page.waitForFunction(() => [...document.querySelectorAll('tr')].some((r) => /ЗАКАЗЫ/.test(r.textContent) && /\d/.test(r.textContent.replace('ЗАКАЗЫ', ''))), null, { timeout: 8000 });
        await page.evaluate(() => { window.__cur = 0; const run = NrCurtain.run; NrCurtain.run = function () { window.__cur++; return run.apply(this, arguments); }; });
        await page.evaluate(() => { RNP.pick(1002); });
        await page.waitForTimeout(600);
        await page.evaluate(() => { RNP.pick('general'); });
        await page.waitForTimeout(600);
        await page.evaluate(() => { RNP.pick(1001); });
        await page.waitForTimeout(600);
        const n = await page.evaluate(() => window.__cur);
        assert.strictEqual(n, 0, 'при смене артикула и «Общий» шторка не включается: ' + n);
        const dim = await page.evaluate(() => !!document.querySelector('.nr-curtain, .nrc-on, html.nr-curtain'));
        assert.ok(!dim, 'экран не затемнён');
        await page.evaluate(() => NrMp.set('ozon'));
        await page.waitForSelector('#nr-curtain img', { state: 'attached', timeout: 1500 });
        const lg = await page.evaluate(() => { const i = document.querySelector('#nr-curtain img'); const r = i.getBoundingClientRect(), v = i.parentElement.getBoundingClientRect(); return Math.abs((r.left + r.width / 2) - (v.left + v.width / 2)) < 3 && Math.abs((r.top + r.height / 2) - (v.top + v.height / 2)) < 3; });
        assert.ok(lg, 'логотип по центру шторки');
        await page.waitForTimeout(600);
        const m = await page.evaluate(() => window.__cur);
        assert.ok(m >= 1, 'при смене площадки шторка остаётся: ' + m);
        console.log('e2e РНП на ПК: шторка только при смене площадки');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
