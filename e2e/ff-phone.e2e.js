/**
 * Телефон, дашборд: карточка «Долг ФФ» (nr-motion.js, ffCard) берёт цифры из #ff-sum, кнопки с теми же data-ff, что на ПК.
 * Запуск: node e2e/ff-phone.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); const set = (s, t) => { const e = document.querySelector(s); if (e) { e.textContent = t; e.classList.remove('nr-skel'); } }; set('#m-orders-sum', '6 275 018 ₽'); set('#pnl-profit', '317 975 ₽'); });
        await page.waitForFunction(() => document.querySelector('#nr-md .nmd-card'), null, { timeout: 8000 });
        const h0 = await page.evaluate(() => Math.round(document.querySelector('#nr-md .nmd-ffc').getBoundingClientRect().height));
        assert.ok(await page.evaluate(() => document.querySelector('#nr-md .nmd-ffc').classList.contains('nmd-ffsk')), 'пока у ФФ нет цифры, карточка-заглушка на месте');
        await page.evaluate(() => { document.getElementById('ff-sum').innerHTML = '<div class="pnl-title">Долг ФФ</div><div class="pnl-big ff-pay">1 370 037 <small class="ff-un">сом</small></div><div class="ff-som">1 600 000 ₽</div><div class="ff-btns"><button type="button" data-ff="openpay">Оплата</button><button type="button" class="p" data-ff="openextra">Услуги</button></div>'; });
        await page.waitForSelector('#nr-md .nmd-ffc:not(.nmd-ffsk)', { timeout: 4000 });
        const h1 = await page.evaluate(() => Math.round(document.querySelector('#nr-md .nmd-ffc').getBoundingClientRect().height));
        assert.ok(Math.abs(h1 - h0) <= 2, 'высота карточки не меняется после прихода цифр: ' + h0 + ' → ' + h1);
        const t = await page.evaluate(() => { const c = document.querySelector('#nr-md .nmd-ffc'); return { txt: c.textContent.replace(/\s+/g, ' '), open: c.getAttribute('data-ff'), btn: [...c.querySelectorAll('button')].map((b) => b.getAttribute('data-ff')), w: c.getBoundingClientRect().width }; });
        assert.ok(/Долг ФФ/.test(t.txt) && /1 370 037/.test(t.txt) && /сом/.test(t.txt) && /1 600 000 ₽/.test(t.txt), 'цифры карточки: ' + t.txt);
        assert.strictEqual(t.open, 'open');
        assert.deepStrictEqual(t.btn, ['openpay', 'openextra']);
        assert.ok(t.w > 300, 'карточка во всю ширину: ' + t.w);
        if (process.env.SHOT) { await page.evaluate(() => document.querySelector('#nr-md .nmd-ffc').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT }); }
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e телефон: карточка «Долг ФФ» в дашборде, все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
