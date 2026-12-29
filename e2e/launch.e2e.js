/** Товары → План запусков и Топ-50: сезон меняется нажатием и сохраняется, сроки двигают дату запуска, топ за выбранные даты. Запуск: node e2e/launch.e2e.js (RP_PHONE=1 телефон). */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const y = new Date().getFullYear(), ph = !!process.env.RP_PHONE, calls = [];
const sale = (nm, name, t, n) => ({ nm_id: nm, name, card_title: t, photo_url: null, m: { [y + '-06']: n, [y - 1 + '-06']: 3, [y - 1 + '-07']: 4 } });
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], rnp_articles: [], rnp_daily_data: [], wb_stocks: [], launch_plans: [],
};
const rpcs = {
    is_super_admin: true, launch_sales: { home: CAB, rows: [sale(1, 'кимоно принт', 'Костюм', 1200), sale(2, 'свитер', 'Свитер', 50)] },
    top_sales: (b) => { calls.push(b); return Array.from({ length: 55 }, (_, i) => ({ nm_id: 100 + i, name: 'товар ' + i, photo_url: null, n: 200 - i, r: i, s: 1000 + i, p: 100 })); },
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: ph, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs });
        const { page } = env, errs = []; page.on('pageerror', (e) => errs.push(e.message));
        await page.evaluate(() => { showTab('rnp'); });
        await page.waitForSelector('#rnp-views [data-rv="launch"]', { state: 'attached', timeout: 10000 });
        await page.evaluate(() => document.querySelector('#rnp-views [data-rv="launch"]').click());
        await page.waitForFunction(() => /1\s?200/.test((document.querySelector('.ln-c[data-c="summer,5"]') || {}).textContent || ''));
        assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.ln-g > .ln-n').length), 5);
        await page.click('.ln-c[data-c="summer,2"]');
        assert.ok(await page.evaluate(() => document.querySelector('.ln-c[data-c="summer,2"]').classList.contains('l1')), 'март стал частичным сразу');
        await page.click('.ln-n[data-k="summer"]'); assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.ln-n.sub').length), 5);
        await page.screenshot({ path: '/tmp/launch-s' + (ph ? 'p' : '') + '.png' });
        await page.click('.ln-sw [data-v="p"]');
        assert.ok(await page.evaluate(() => document.querySelectorAll('.ln-b').length > 3));
        const dt = () => page.evaluate(() => [...document.querySelectorAll('.ln-dt')].map((e) => e.textContent).join());
        const was = await dt(); await page.click('.ln-lead [data-l="0,5"]'); assert.notStrictEqual(await dt(), was, 'срок ткани двигает запуск');
        await page.screenshot({ path: '/tmp/launch-p' + (ph ? 'p' : '') + '.png' });
        await page.waitForTimeout(1000); await page.reload();
        await page.waitForSelector('.ln-lead', { timeout: 15000 });
        assert.ok(/35/.test(await page.textContent('.ln-lead')), 'после обновления та же вкладка и сроки');
        // Топ-50
        await page.click('#rnp-launch-pane [data-vw="top"]'); await page.waitForSelector('.tp-r .tp-nm button');
        assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.tp-r:not(.tp-h)').length), 50);
        await page.click('.tp-ps [data-p="y2025"]'); await page.waitForTimeout(300);
        assert.deepStrictEqual([calls.at(-1).p_from, calls.at(-1).p_to], ['2025-01-01', '2025-12-31']);
        await page.fill('.tp-dates [data-d="to"]', '2025-02-10'); await page.waitForTimeout(300);
        assert.strictEqual(calls.at(-1).p_to, '2025-02-10'); assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.tp-ps [aria-pressed="true"]').length), 0);
        await page.click('.tp-h [data-by="s"]'); assert.ok(/товар 54/.test(await page.textContent('.tp-r:not(.tp-h)')), 'по сумме первый другой');
        assert.ok(await page.evaluate(() => { const p = document.querySelector('#rnp-top-pane'); return p.scrollWidth <= p.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth; }), 'вбок не едет');
        await page.screenshot({ path: '/tmp/top50' + (ph ? 'p' : '') + '.png' });
        assert.strictEqual(errs.length, 0, 'ошибки страницы: ' + errs.join('; '));
        console.log('launch e2e: ok');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
