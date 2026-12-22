/**
 * Каркас загрузки не возвращается поверх страницы, если человек уже нажимает (почти пустая вкладка в первые 40 секунд).
 * Запуск: node e2e/frame-touch.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            phone: true, userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true },
            tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }], cabinets: [{ id: CAB, name: 'К', wb_token_set: true, user_id: ADMIN_ID }] },
        });
        await page.waitForFunction(() => !document.getElementById('nr-frame'), null, { timeout: 20000 });
        const empty = () => page.evaluate(() => { document.querySelector('.tab-content.active').innerHTML = ''; });
        const back = () => page.waitForSelector('#nr-frame', { state: 'attached', timeout: 3500 }).then(() => true, () => false);
        await page.mouse.click(195, 300); await empty();
        assert.strictEqual(await back(), false, 'после нажатия каркас не закрывает страницу');
        console.log('ok   после нажатия каркас загрузки поверх страницы не возвращается');
        // до нажатия страховка от пустого экрана работает как прежде
        await page.reload(); await page.waitForFunction(() => typeof showTab === 'function' && !document.getElementById('nr-frame'), null, { timeout: 20000 });
        await empty(); assert.strictEqual(await back(), true, 'без нажатий пустой экран по-прежнему закрывает каркас');
        console.log('ok   без нажатий пустой экран закрывает каркас');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
