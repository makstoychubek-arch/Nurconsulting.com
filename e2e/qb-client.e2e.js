/** «Быстрые разделы»: у клиента нет кнопок, которые никуда не ведут; «Остатки» показывают блок остатков на дашборде. Запуск: node e2e/qb-client.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const U = '33333333-3333-4333-8333-333333333333';
(async () => {
    const srv = await serve(), br = await chromium.launch();
    try {
        for (const team of [false, true]) {
            const id = team ? ADMIN_ID : U, email = team ? ADMIN_EMAIL : 'new@example.test';
            const { page, ctx, errors } = await openApp(br, 'http://127.0.0.1:' + srv.address().port, {
                userId: id, email, rpcs: { is_super_admin: team, is_staff: team, has_paid_access: true }, functions: { 'wb-proxy': async () => ({}) },
                tables: { spaces: [{ id: 's0', user_id: id, email, status: 'active', tariff_plan: 'premium', is_super_admin: team }], cabinets: [{ id: CAB, name: 'Клиент', wb_token_set: true, user_id: id }] },
            });
            await page.setViewportSize({ width: 1400, height: 500 }); await page.evaluate(() => document.documentElement.classList.add('nr-dash-full')); await page.waitForTimeout(4500);
            const keys = await page.$$eval('#nr-qb [data-go]', (a) => a.filter((x) => x.offsetParent).map((x) => x.dataset.go));
            console.log(team ? 'команда' : 'клиент', keys.join());
            for (const k of ['analytics', 'give']) assert.strictEqual(keys.includes(k), team, k + (team ? ' видна команде' : ' скрыта у клиента'));
            await page.evaluate(() => document.querySelector('#nr-qb [data-go="now"]').click()); await page.waitForTimeout(1200);
            const st = await page.evaluate(() => { const r = document.getElementById('dash-stock-tabs').getBoundingClientRect(); return { tab: document.querySelector('.tab-content.active').id, ok: r.height > 0 && r.top >= 0 && r.bottom <= innerHeight }; });
            assert.deepStrictEqual(st, { tab: 'tab-dashboard', ok: true }, 'остатки на экране');
            for (const k of keys.filter((x) => x !== 'now')) {
                await page.evaluate(() => showTab('dashboard')); await page.waitForTimeout(200);
                await page.evaluate((x) => document.querySelector('#nr-qb [data-go="' + x + '"]').click(), k); await page.waitForTimeout(900);
                assert.notStrictEqual(await page.evaluate(() => document.querySelector('.tab-content.active').id), 'tab-dashboard', 'кнопка ' + k + ' открывает раздел');
            }
            assert.deepStrictEqual(errors, []); await ctx.close();
        }
        console.log('e2e быстрых разделов у клиента: все проверки прошли');
    } finally { await br.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
