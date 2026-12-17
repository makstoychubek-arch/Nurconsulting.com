/**
 * Логистика → Запас: живые строки из analytics_stock, карточки считаются, прежние строки остаются при смене площадки,
 * на телефоне (390) страница не уезжает вбок.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ROWS = [
    { mp: 'wb', nm_id: 1, label: 'Свитер-бордо', size: '50-56', qty: 0, in_way: 75, per_day: 11.2, cost: 635 },
    { mp: 'wb', nm_id: 2, label: 'Костюм чёрный', size: '44', qty: 20, in_way: 3, per_day: 4, cost: 1150 },
    { mp: 'ozon', nm_id: 3, label: 'свитер_айвори', size: '40-48', qty: 30, in_way: 10, per_day: 12, cost: null },
    { mp: 'wb', nm_id: 4, label: 'Пиджак красный', size: 'M', qty: 400, in_way: 0, per_day: 1, cost: 500 },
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
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true, analytics_stock: ROWS }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1500, height: 900 });
        await page.evaluate(() => { showTab('goods-groups'); });
        await page.waitForTimeout(600);
        await page.click('.nrp-b[data-nrp="goods-groups:stock"]');
        await page.waitForSelector('#gg-view-stock .an2-sheet[data-live]', { timeout: 15000 });
        await t('строки пришли, самое срочное сверху', async () => {
            const r = await page.evaluate(() => [...document.querySelectorAll('#gg-view-stock .an2-r:not(.an2-h) .an2-lb')].map((x) => x.textContent));
            assert.deepStrictEqual(r.slice(0, 2), ['Свитер-бордо', 'свитер_айвори'], JSON.stringify(r));
            assert.strictEqual(r.length, 4);
        });
        await t('карточки: в ноль, среднее, за 14 дней, заморожено', async () => {
            const k = await page.evaluate(() => [...document.querySelectorAll('#gg-view-stock .an2-kv')].map((x) => x.textContent.trim()));
            assert.strictEqual(k[0], '1');
            assert.strictEqual(k[2], '2', 'закончится за 14 дней (костюм 5 дн. и айвори 2,5 дн.): ' + k[2]);
            assert.strictEqual(k[3], '200 000', 'заморожено 400×500: ' + k[3]);
        });
        await t('площадка Ozon оставляет одну строку без перезагрузки', async () => {
            await page.evaluate(() => NrMp.set('ozon'));
            await page.waitForFunction(() => document.querySelectorAll('#gg-view-stock .an2-r:not(.an2-h)').length === 1, null, { timeout: 5000 });
        });
        await t('на 390 страница не уезжает вбок', async () => {
            await page.evaluate(() => NrMp.set('all'));
            await page.setViewportSize({ width: 390, height: 800 });
            await page.waitForTimeout(300);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        });
        await t('нет ошибок в консоли', async () => assert.deepStrictEqual(errs, []));
    } finally { await browser.close(); srv.close(); }
    if (failed) { console.log('e2e запаса: провалено ' + failed); process.exit(1); }
    console.log('e2e запаса: все проверки прошли');
})();
