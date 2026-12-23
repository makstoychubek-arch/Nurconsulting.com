/** Сайт открыт в двух вкладках браузера с разными кабинетами: каждая вкладка читает и пишет только свой кабинет, хотя память устройства у них общая. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const C2 = '22222222-2222-4222-8222-222222222222';
const cab = (id, name) => ({ id, name, wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID });
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [cab(CAB, 'Первый'), cab(C2, 'Второй')],
    rnp_articles: [CAB, C2].map((c, i) => ({ id: 'a' + i, cabinet_id: c, nm_id: 1001 + i, name: 'Кимоно', category: 'К', is_active: true, cost_price: 1, sort_order: 0 })),
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(), B = 'http://127.0.0.1:' + srv.address().port;
    let bad = 0;
    try {
        for (const phone of [false, true]) {
            const { page, ctx, errors } = await openApp(browser, B, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
            await page.waitForTimeout(2500);
            const p2 = await ctx.newPage(); await p2.goto(B + '/space'); await p2.waitForFunction(() => window.currentCabinetId && typeof selectCabinet === 'function'); await p2.waitForTimeout(1500);
            await p2.evaluate((c) => selectCabinet(c), C2); await p2.waitForTimeout(800);
            const alien = [];
            page.on('request', (r) => { const x = decodeURIComponent(r.url()) + (r.postData() || ''); if (/supabase|auth\.nurcon/.test(r.url()) && x.includes(C2) && !x.includes(CAB)) alien.push(r.url().split('?')[0].split('/').slice(-2).join('/')); });
            for (const go of ["showTab('dashboard')", "NrMp.set('ozon')", "NrNav.go('advertising','ads')", "NrMp.set('wb')", "NrNav.go('rnp','rnp')", "NrNav.go('rnp','prices')", "NrNav.go('rnp','finrep')", "NrNav.go('goods-groups','tasks')", "showTab('dashboard')"]) {
                await page.evaluate((g) => { try { (0, eval)(g); } catch (e) { /* раздела нет на этом устройстве */ } }, go); await page.waitForTimeout(1300);
            }
            try { assert.strictEqual(await page.evaluate(() => currentCabinetId), CAB); assert.deepStrictEqual([...new Set(alien)], [], 'запросы ушли в кабинет соседней вкладки'); assert.deepStrictEqual(errors, []); console.log('ok   ' + (phone ? 'телефон' : 'ПК') + ': вкладка не берёт кабинет соседней вкладки'); }
            catch (e) { bad++; console.log('FAIL ' + (phone ? 'телефон' : 'ПК') + ': ' + e.message.slice(0, 500)); }
            await ctx.close();
        }
    } finally { await browser.close(); srv.close(); }
    if (bad) process.exit(1);
    console.log('e2e двух вкладок: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
