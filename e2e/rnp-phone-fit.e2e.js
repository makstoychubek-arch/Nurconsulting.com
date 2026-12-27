/**
 * РНП на телефоне: таблица артикула на всю ширину блока, ИТОГ у правого края даже когда дней мало.
 * Запуск: npm run test:e2e. Путь к Chromium можно задать через PW_CHROMIUM.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ARTS = [{ nm: 1001, sa: 'костюм_оверсайз_бежевый', cat: 'К1' }, { nm: 1002, sa: 'b', cat: 'К1' }, { nm: 2001, sa: 'c', cat: 'К2' }];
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
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        await page.setViewportSize({ width: 430, height: 900 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); showTab('rnp'); });
        await page.waitForFunction(() => [...document.querySelectorAll('tr')].some((r) => /ЗАКАЗЫ/.test(r.textContent) && /\d/.test(r.textContent.replace('ЗАКАЗЫ', ''))), null, { timeout: 8000 });
        await page.evaluate(() => RNP.pick(1001));
        await page.waitForTimeout(2000);
        const g = await page.evaluate(() => { const t = [...document.querySelectorAll('#rnp-sheet-body table')].filter((x) => x.getBoundingClientRect().width > 0).pop(); const w = t.closest('.rnp-table-scroll').getBoundingClientRect(); const tot = document.querySelector('th.rnp-th-total'); return { tr: Math.round(t.getBoundingClientRect().right), wr: Math.round(w.right), totR: Math.round(tot.getBoundingClientRect().right), over: document.documentElement.scrollWidth }; });
        assert.ok(g.tr >= g.wr - 1, 'таблица доходит до правого края блока: ' + JSON.stringify(g));
        assert.ok(g.totR >= g.wr - 1, 'ИТОГ у правого края: ' + JSON.stringify(g));
        assert.ok(g.over <= 430, 'без горизонтальной прокрутки страницы: ' + g.over);
        // Открывается на последних днях: вчерашний день вплотную к «ИТОГ»
        const last = await page.evaluate(() => { const t = [...document.querySelectorAll('#rnp-sheet-body table')].filter((x) => x.getBoundingClientRect().width > 0).pop(), d = [...t.querySelectorAll('th.rnp-th-date:not(.rnp-th-future):not(.rnp-period-total-th)')].pop(); return Math.round(d.getBoundingClientRect().right - t.querySelector('th.rnp-period-total-th').getBoundingClientRect().left); });
        assert.ok(Math.abs(last) <= 2, 'последний день у «ИТОГ», сдвиг ' + last);
        // На любом телефоне рядом с названиями строк и «ИТОГ» целиком видно не меньше 7 дат (владелец, 28 декабря 2026)
        for (const w of [390, 375, 360]) {
            await page.setViewportSize({ width: w, height: 800 });
            await page.evaluate(() => { RNP.pick(1002); });
            await page.waitForTimeout(500);
            await page.evaluate(() => { RNP.pick('general'); });
            await page.waitForTimeout(900);
            const n = await page.evaluate(() => { const t = [...document.querySelectorAll('#rnp-sheet-body table')].filter((x) => x.getBoundingClientRect().width > 0).pop(); const L = t.querySelector('td.rnp-metric-col').getBoundingClientRect().right - 1, R = t.querySelector('th.rnp-period-total-th').getBoundingClientRect().left + 1; return [...t.querySelectorAll('th.rnp-th-date')].filter((h) => { const b = h.getBoundingClientRect(); return b.left >= L && b.right <= R && !h.classList.contains('rnp-period-total-th'); }).length; });
            assert.ok(n >= 7, 'ширина ' + w + ': видно дат ' + n);
        }
        console.log('e2e РНП на телефоне: таблица на всю ширину, ИТОГ у правого края');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
