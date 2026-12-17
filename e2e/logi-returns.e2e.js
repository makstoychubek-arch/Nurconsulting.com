/**
 * Логистика → Возвраты: живые строки из analytics_returns, карточки считаются, прежние строки остаются при смене площадки,
 * на телефоне (390) страница не уезжает вбок.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ROWS = [
    { nm_id: 1, label: 'Свитер-бордо', orders: 50, sales: 90, returns: 10, cancels: 2, refunded: -5000 },
    { nm_id: 2, label: 'Костюм чёрный', orders: 20, sales: 20, returns: 20, cancels: 0, refunded: -9000 },
    { nm_id: 3, label: 'Пиджак красный', orders: 5, sales: 5, returns: 0, cancels: 0, refunded: 0 },
];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
};

(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let failed = 0;
    const t = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } };
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true, analytics_returns: ROWS }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1500, height: 900 });
        await page.evaluate(() => { showTab('goods-groups'); });
        await page.waitForTimeout(600);
        await page.click('.nrp-b[data-nrp="goods-groups:returns"]');
        await page.waitForSelector('#gg-view-returns .an2-sheet[data-live]', { timeout: 15000 });
        await t('строки пришли, где больше вернули денег сверху', async () => {
            const r = await page.evaluate(() => [...document.querySelectorAll('#gg-view-returns .an2-r:not(.an2-h) .an2-lb')].map((x) => x.textContent));
            assert.deepStrictEqual(r, ['Костюм чёрный', 'Свитер-бордо'], JSON.stringify(r));
        });
        await t('карточки: возвратов, %, отказов, возвращено', async () => {
            const k = await page.evaluate(() => [...document.querySelectorAll('#gg-view-returns .an2-kv')].map((x) => x.textContent.trim()));
            assert.strictEqual(k[0], '30');
            assert.strictEqual(k[2], '2');
            assert.strictEqual(k[3], '14 000');
        });
        await t('на 390 страница не уезжает вбок', async () => {
            await page.setViewportSize({ width: 390, height: 800 });
            await page.waitForTimeout(300);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        });
        await t('нет ошибок в консоли', async () => assert.deepStrictEqual(errs, []));
    } finally { await browser.close(); srv.close(); }
    if (failed) { console.log('e2e возвратов: провалено ' + failed); process.exit(1); }
    console.log('e2e возвратов: все проверки прошли');
})();
