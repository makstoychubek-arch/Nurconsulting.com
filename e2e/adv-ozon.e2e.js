/** «Продвижение» при выбранном Ozon: значки на месте, «Акции» и «Раздачи» (только WB) видны, переключатель площадки там скрыт. Запуск: node e2e/adv-ozon.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        await Promise.all([false, true].map(async (phone) => {
            const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: 'admin@example.com', latencyMs: 30, tables: { spaces: [{ id: 's', user_id: ADMIN_ID, email: 'admin@example.com', status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }] }, rpcs: { is_super_admin: true, is_staff: true } });
            const h = (q) => page.evaluate((x) => { const e = document.querySelector(x); return e ? e.getBoundingClientRect().height : 0; }, q), at = phone ? 'телефон: ' : 'ПК: ';
            await page.evaluate(() => { NrMp.avail = () => ({ wb: true, ozon: true, all: true }); NrNav.go('advertising', 'ads'); }); await page.waitForTimeout(600); await page.evaluate(() => NrMp.set('ozon'));
            for (const [v, q] of [['ads', '#adv-view-ozon'], ['promo', '#nr-ads-promo'], ['give', '#nr-ads-give']]) {
                await page.evaluate((x) => NrNav.go('advertising', x), v);
                await page.waitForFunction((x) => { const e = document.querySelector(x); return e && e.getBoundingClientRect().height > 5 && !document.getElementById('nr-frame'); }, q, { timeout: 8000 });
                assert.ok(await h('#tab-advertising .nrp-bar') > 20, at + v + ': значки видны');
                await page.waitForFunction((on) => (document.getElementById('nr-mp').getBoundingClientRect().height > 0) === on, v === 'ads', { timeout: 4000 });
            }
            console.log('ok   ' + at + 'Продвижение при Ozon');
        }));
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
