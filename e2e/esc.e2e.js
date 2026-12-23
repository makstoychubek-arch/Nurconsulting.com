/**
 * Правило сайта: любое окно закрывается по Esc, верхнее первым, текст в карточке задачи при этом сохраняется.
 * Запуск: node e2e/esc.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }],
    task_columns: [{ id: 'k1', cabinet_id: CAB, title: 'Новые', pos: 1024, is_done: false }],
    task_cards: [{ id: 'c1', cabinet_id: CAB, column_id: 'k1', title: 'Позвонить', pos: 1024 }],
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        await page.evaluate(() => document.getElementById('nr-splash')?.remove());
        const vis = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && e.offsetWidth && c.pointerEvents !== 'none'; }).length, sel);
        const esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(350); };

        await page.evaluate(() => document.documentElement.classList.add('nr-dash-full')); // «Куда уходит выручка» на ПК скрыта по умолчанию
        await page.waitForSelector('#gpl-det', { timeout: 15000 });
        await page.evaluate(() => document.getElementById('gpl-det').click());
        assert.strictEqual(await vis('.gpl-ov'), 1); await esc();
        assert.strictEqual(await vis('.gpl-ov'), 0, '«Детализация» закрывается по Esc');

        await page.evaluate(() => { showTab('ab-testing'); showNewTestForm(); }); await page.waitForTimeout(400);
        assert.strictEqual(await vis('#new-test-form'), 1); await esc();
        assert.strictEqual(await vis('#new-test-form'), 0, '«Новый А/Б тест» закрывается по Esc');

        await page.evaluate(() => { showTab('goods-groups'); setTimeout(() => setGoodsView('tasks'), 600); });
        // запись ложится в «базу», а чтение доски, начатое до правки, приходит уже после неё
        const row = tables.task_cards[0];
        await page.route(/\/rest\/v1\/task_cards/, async (r) => {
            if (r.request().method() === 'PATCH') { Object.assign(row, JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, body: '' }); }
            const old = JSON.stringify([row]); await new Promise((x) => setTimeout(x, 2500));
            return r.fulfill({ body: old, contentType: 'application/json' }).catch(() => {});
        });
        await page.waitForSelector('.tkb-card[data-id="c1"]', { timeout: 15000 });
        await page.waitForRequest((q) => /task_cards/.test(q.url()) && q.method() === 'GET', { timeout: 9000 });
        await page.click('.tkb-card[data-id="c1"]'); await page.waitForSelector('#tkb-ov');
        const field = page.locator('#tkb-ov textarea').first();
        await field.fill('Новый текст'); await esc();
        assert.strictEqual(await vis('#tkb-ov'), 0, 'карточка задачи закрывается по Esc');
        await page.waitForTimeout(2800);
        await page.click('.tkb-card[data-id="c1"]'); await page.waitForSelector('#tkb-ov');
        assert.strictEqual(await page.locator('#tkb-ov textarea').first().inputValue(), 'Новый текст', 'текст не потерялся');

        // два окна: Esc закрывает только верхнее
        await page.evaluate(() => { const o = document.createElement('div'); o.id = 'two'; o.setAttribute('data-nr-blur', ''); o.style.cssText = 'position:fixed;inset:0;z-index:99999'; o.onclick = () => o.remove(); document.body.appendChild(o); });
        await esc(); assert.deepStrictEqual([await vis('#two'), await vis('#tkb-ov')], [0, 1], 'закрылось только верхнее');
        await esc(); assert.strictEqual(await vis('#tkb-ov'), 0);
        assert.deepStrictEqual(errors.filter((e) => !/ipapi/.test(String(e))), []);
        console.log('ok   Esc закрывает окна по одному, правка в карточке сохраняется');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
