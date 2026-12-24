/** ПК, дашборд: только финансовые карточки, «Заказы и выкупы», «Быстрые разделы» и «Остатки по складам»; ничего не прыгает; на телефоне прежние блоки. Запуск: node e2e/dash-three.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const EMAIL = 'makstoychubek@gmail.com';
async function run(br, base, phone) {
    const { page } = await openApp(br, base, { phone, userId: ADMIN_ID, email: EMAIL, latencyMs: 60, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) }, tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, ozon_api_key_set: true, user_id: ADMIN_ID }], rnp_articles: [], rnp_daily_data: [], wb_stocks: [{ cabinet_id: CAB, nm_id: 1, quantity: 50, warehouse_name: 'Коледино', stock_scheme: 'fbo' }, { cabinet_id: CAB, nm_id: 2, quantity: 30, warehouse_name: 'Казань', stock_scheme: 'fbo' }] } });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const rpc = {}; page.on('request', (r) => { const m = /rest\/v1\/rpc\/(\w+)/.exec(r.url()); if (m) rpc[m[1]] = (rpc[m[1]] || 0) + 1; });
    if (!phone) await page.setViewportSize({ width: 1500, height: 900 });
    const vis = () => page.evaluate(() => [...document.querySelectorAll('#tab-dashboard > *, .nr-obrow > *, .dash-charts > *')].filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== 'none').map((e) => (e.id || String(e.className).split(' ').pop()) + ' ' + ['x', 'y', 'width', 'height'].map((k) => Math.round(e.getBoundingClientRect()[k])).join()));
    await page.waitForTimeout(400); const a = await vis(); await page.waitForTimeout(3000); const b = await vis();
    const names = b.map((x) => x.split(' ')[0]);
    // Скрытые блоки базу не нагружают: план не просим нигде (виджет не добавлен), выплаты для «Баланса» на ПК тоже
    await page.evaluate(() => loadFromDB()); await page.waitForTimeout(600);
    assert.ok(!rpc.dashboard_plan_skus && !rpc.dashboard_plan_cabinets, 'скрытый план не должен слать запросы ' + JSON.stringify(rpc));
    if (!phone) { await page.evaluate(() => { document.documentElement.classList.add('nr-dash-full'); window.NrPins.set('plan', true); }); await page.waitForTimeout(800); assert.ok(rpc.dashboard_plan_skus, 'виджет плана добавили: данные запрошены'); await page.evaluate(() => { document.documentElement.classList.remove('nr-dash-full'); window.NrPins.set('plan', false); }); }
    if (phone) assert.ok(names.includes('nr-fin'), 'телефон: блоки на месте ' + names);
    else {
        assert.deepStrictEqual(names, ['nr-fc', 'nr-obrow', 'nr-ob', 'nr-qb', 'dash-charts', 'chart-box'], 'ПК: карточки, график, разделы, остатки');
        assert.deepStrictEqual(a, b, 'ПК: каркас не прыгает');
    }
    await page.screenshot({ path: '/tmp/dash-three-' + (phone ? 'phone' : 'pc') + '.png' });
    assert.deepStrictEqual(errs, []); console.log('ok   дашборд ' + (phone ? 'телефон' : 'ПК'));
}
(async () => { const srv = await serve(), br = await chromium.launch(); try { const b = 'http://127.0.0.1:' + srv.address().port; await Promise.all([run(br, b, false), run(br, b, true)]); } finally { await br.close(); srv.close(); } })().catch((e) => { console.error(e); process.exit(1); });
