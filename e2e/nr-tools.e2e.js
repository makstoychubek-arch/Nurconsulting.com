/** Инструменты: одна вкладка с двумя разделами, переключатель сверху. Запуск: node e2e/nr-tools.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], ab_tests: [], ab_test_variants: [], ab_test_rotation_log: [],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        await page.click('.rail-btn[data-flyout="fly-tools"]');
        await page.waitForSelector('#tab-ab-testing.active');
        assert.ok(await page.evaluate(() => getComputedStyle(document.getElementById('fly-tools')).display === 'none'), 'выезжающего меню нет');
        assert.strictEqual(await page.$$eval('.tab-content.active .nrp-bar[data-nrp-bar="tools"]', (b) => b.length), 1, 'ровно один переключатель сверху');
        await page.click('.tab-content.active .nrp-bar[data-nrp-bar="tools"] .nrp-b:nth-child(2)');
        await page.waitForSelector('#tab-phone-reviews.active');
        await page.click('.tab-content.active .nrp-bar[data-nrp-bar="tools"] .nrp-b:nth-child(3)');
        await page.waitForSelector('#tab-agents.active');
        assert.strictEqual(await page.$$eval('.tab-content.active .nrp-bar, .tab-content.active .an2-pill', (b) => b.length), 1, 'на «Агентах» один переключатель');
        await page.screenshot({ path: '/tmp/nr-tools.png' });
        assert.deepStrictEqual(errs, [], 'ошибки: ' + errs.join('; '));
        console.log('e2e Инструменты: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
