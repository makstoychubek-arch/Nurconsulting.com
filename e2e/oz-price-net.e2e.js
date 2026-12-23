/** Цены Ozon: связь оборвалась на второй пачке. Первая пачка остаётся с новой ценой, вторая возвращается к прежней, отказ виден, крутилка не висит. Настоящих цен тест не касается. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const N = 250;
(async () => {
    const srv = await serve(), browser = await chromium.launch();
    try {
        let n = 0;
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) },
            tables: {
                spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
                cabinets: [{ id: CAB, name: 'Z', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
                ozon_products: Array.from({ length: N }, (_, i) => ({ cabinet_id: CAB, product_id: i + 1, offer_id: 'пижама_' + (i % 5) + '_' + i, name: 'Пижама', price: 1000, old_price: 2000, min_price: 0, archived: false })), ozon_stocks: [],
            },
        });
        await page.route(/functions\/v1\/ozon-prices/, (r) => { n++; if (n > 1) return r.abort(); const b = r.request().postDataJSON(); return r.fulfill({ json: { results: b.items.map((x) => ({ offer_id: x.offer_id, ok: true })) } }); });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); NrMp.set('ozon'); NrNav.go('rnp', 'prices'); });
        await page.waitForSelector('[data-oact="price"]', { timeout: 15000 });
        await page.waitForTimeout(800); await page.click('[data-oact="price"]');
        await page.waitForSelector('#rp-ozv'); await page.click('[data-pm="one"]'); await page.fill('#rp-ozv', '900');
        await page.click('.nru-b.p');
        await page.waitForTimeout(2500);
        const r = await page.evaluate(() => ({ t: [...document.querySelectorAll('.nru-toast')].map((x) => x.innerText.replace(/\s+/g, ' ')), ring: document.querySelectorAll('.nru-toast .ring').length }));
        console.log(n, JSON.stringify(r));
        assert.ok(n >= 2, 'ушло две пачки'); assert.ok(r.t.some((x) => /Цены не изменились у 50 из 250/.test(x)), 'сказано, сколько не изменилось: ' + r.t); assert.strictEqual(r.ring, 0, 'крутилка не висит');
        console.log('e2e цен Ozon при обрыве связи: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
