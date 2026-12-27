/** Шапка на ПК: переключатель WB / Ozon / Вместе и выбор кабинета стоят справа и на одном месте на всех страницах (на дашборде переключатель прилипал к заголовку слева). */
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'a@b.c', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'Кабинет', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let bad = 0;
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'a@b.c', tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        await page.evaluate(() => document.getElementById('nr-splash')?.remove());
        const at = async (code) => { await page.evaluate(code); await page.waitForTimeout(900); return page.evaluate(() => ['#nr-mp', '#cabinet-picker-btn'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().right))); };
        for (const w of [1800, 1280]) {
            await page.setViewportSize({ width: w, height: 900 });
            const d = await at("showTab('dashboard')"), r = await at("nrOpenRnp('rnp')");
            const ok = d.join() === r.join() && d[0] > w / 2 && d[1] > w / 2;
            if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + w + ': дашборд ' + d + ', РНП ' + r);
        }
    } catch (e) { bad++; console.log('FAIL', e.message); } finally { await browser.close(); srv.close(); }
    process.exit(bad ? 1 : 0);
})();
