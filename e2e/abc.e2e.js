/** «Аналитика → ABC → Обзор»: классы, матрица, «что делать», список, раскрытие, каркас без прыжков, телефон. Цифры выдуманные. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const iso = (n) => new Date(Date.now() + 216e5 - n * 864e5).toISOString().slice(0, 10);
const NAMES = ['Свитер', 'Костюм', 'Пиджак', 'Рубашка', 'Брюки', 'Жилет'];
const arts = NAMES.map((n, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: 101 + i, name: n + '_' + i, photo_url: '', cost_price: i === 2 ? 0 : 100, is_active: true }));
const perDay = [10000, 1300, 600, 300, 100, 0], daily = [];
arts.forEach((a, i) => { for (let d = 1; d <= 56; d++) {
    if (i === 4 && d > 28) continue; // новинка
    const s = i === 1 && d > 28 ? perDay[i] * 12 : perDay[i];
    daily.push({ id: a.nm_id + '-' + d, cabinet_id: CAB, nm_id: a.nm_id, date: iso(d), orders_count: s ? 10 : 0, orders_sum: s * 2, sales_count: s ? 4 : 0, sales_sum: s, to_transfer: i === 3 ? 50 : s * 0.8, realization: s, clicks: 100, basket_count: 20 });
} });
const stocks = arts.map((a, i) => ({ id: 's' + i, cabinet_id: CAB, nm_id: a.nm_id, quantity: i === 0 ? 20 : 400 }));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], rnp_daily_data: daily, rnp_articles: arts, wb_stocks: stocks, advertising_daily_stats: [], rnp_settings: [],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let failed = 0;
    const t = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } };
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true, analytics_prices: [], analytics_season: [] }, functions: { 'wb-proxy': async () => ({}) } });
        const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1800, height: 1000 });
        const box = () => page.evaluate(() => ['.ab-sum', '.ab-cur', '.ab-mat', '.ab-acts', '.ab-h'].map((s) => { const r = document.querySelector('#an-abc ' + s).getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round).join(); }));
        const names = () => page.evaluate(() => [...document.querySelectorAll('.ab-r[data-nm] .nm b')].map((x) => x.textContent));
        let first;
        await t('каркас стоит сразу и не двигается, когда пришли цифры', async () => {
            await page.evaluate(() => { showTab('analytics'); }); await page.waitForTimeout(350); first = await box();
            await page.waitForSelector('#an-abc .ab-r[data-nm]', { timeout: 15000 });
            const now = await box(); assert.deepStrictEqual(now.slice(0, 4), first.slice(0, 4));
        });
        await t('классы, список и «Нет себеса» вместо прибыли', async () => {
            assert.deepStrictEqual(await names(), ['Свитер_0', 'Костюм_1', 'Пиджак_2', 'Рубашка_3', 'Брюки_4']);
            const r = await page.evaluate(() => ({ leg: [...document.querySelectorAll('.ab-leg button')].map((b) => b.innerText.replace(/\s/g, '')), pr: document.querySelector('.ab-r[data-nm="103"] .pr').textContent, up: document.querySelector('.ab-r[data-nm="101"] .cl em') && document.querySelector('.ab-r[data-nm="101"] .cl em').textContent }));
            assert.deepStrictEqual(r.leg, ['A1', 'B2', 'C2']); assert.strictEqual(r.pr, 'нет себеса');
        });
        await t('«Что делать»: убыток, пополнить, без продаж; нажатие оставляет только их', async () => {
            const k = await page.evaluate(() => [...document.querySelectorAll('.ab-acts button')].map((b) => b.dataset.act + b.querySelector('i').textContent));
            for (const x of ['Убыток2', 'Пополнить1', 'Нет себеса1', 'dead1', 'down1']) assert.ok(k.includes(x), x + ' в ' + k);
            await page.click('.ab-acts [data-act="dead"]'); assert.deepStrictEqual(await names(), ['Жилет_5']);
            await page.click('.ab-acts [data-act="dead"]'); assert.strictEqual((await names()).length, 5, 'второе нажатие возвращает всё');
        });
        await t('класс и клетка матрицы фильтруют список, «Показать все» сбрасывает', async () => {
            await page.click('.ab-leg [data-cls="A"]'); assert.deepStrictEqual(await names(), ['Свитер_0']);
            await page.click('.ab-m button[data-xy="AX"]'); assert.deepStrictEqual(await names(), ['Свитер_0']);
            assert.strictEqual(await page.getAttribute('.ab-leg [data-cls="A"]', 'aria-pressed'), 'false');
            await page.click('[data-clear]'); assert.strictEqual((await names()).length, 5);
        });
        await t('сортировка по столбцу, повторное нажатие переворачивает', async () => {
            await page.click('[data-sort="revenue"]'); assert.strictEqual((await names())[0], 'Брюки_4');
            await page.click('[data-sort="revenue"]'); assert.strictEqual((await names())[0], 'Свитер_0');
        });
        await t('строка раскрывается со всеми метриками и закрывается', async () => {
            await page.click('.ab-r[data-nm="101"]');
            const d = await page.evaluate(() => ({ dl: document.querySelectorAll('.ab-det dl').length, dd: document.querySelectorAll('.ab-det dd').length }));
            assert.strictEqual(d.dl, 7); assert.ok(d.dd > 40, String(d.dd));
            await page.click('.ab-r[data-nm="101"]'); assert.strictEqual(await page.locator('.ab-det').count(), 0);
        });
        await t('подсказка на графике называет артикул', async () => {
            await page.hover('.ab-plot', { position: { x: 20, y: 60 } });
            assert.match(await page.innerText('.ab-tip'), /Свитер_0/); await page.mouse.move(5, 5);
        });
        await t('выбор фото сверху считает обзор только по ним', async () => {
            await page.click('#an2-strip .an2-sa[data-i="1"]'); assert.deepStrictEqual(await names(), ['Костюм_1']);
            await page.click('#an2-strip .an2-all'); assert.strictEqual((await names()).length, 5);
        });
        await t('таблица рисуется по нажатию, выбор вида помнится', async () => {
            assert.strictEqual(await page.locator('#an-abc .an2-sheet[data-live]').count(), 0);
            await page.click('#an2-mode [data-abv="table"]'); await page.waitForSelector('#an-abc .an2-sheet[data-live]'); assert.strictEqual(await page.isVisible('#an-abc .ab'), false);
            assert.strictEqual(await page.evaluate(() => localStorage.getItem('nr_abc_view')), 'table');
            await page.click('#an2-mode [data-abv="map"]'); assert.strictEqual(await page.isVisible('#an-abc .an2-sheet'), false);
            await page.click('#an2-tabs [data-an="price"]'); assert.strictEqual(await page.isVisible('#an2-mode'), false, 'у «Цен» переключателя вида нет');
            await page.click('#an2-tabs [data-an="abc"]');
        });
        await t('телефон: не уезжает вбок, строка нажимается', async () => {
            await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            const cut = await page.evaluate(() => [...document.querySelectorAll('.ab-c')].filter((c) => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1).length); assert.strictEqual(cut, 0);
            await page.evaluate(() => document.querySelector('.ab-r[data-nm="102"]').scrollIntoView({ block: 'center' })); await page.click('.ab-r[data-nm="102"]'); assert.strictEqual(await page.locator('.ab-det').count(), 1);
        });
        await t('нет ошибок в консоли', async () => assert.deepStrictEqual(errs, []));
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    } finally { await browser.close(); srv.close(); }
    if (failed) { console.log('e2e обзора ABC: провалено ' + failed); process.exit(1); }
    console.log('e2e обзора ABC: все проверки прошли');
})();
