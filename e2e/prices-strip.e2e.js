/**
 * РНП → Товары: плитки с одинаковой ценой склеены в одну с «×N», по нажатию ряд открывается ниже. Запуск: node e2e/price-group.e2e.js (RP_PHONE=1 телефон).
 * (основа: price-auto.e2e.js) РНП → Товары: автоцена. Полка в одну строку, плашка «Авто», окно с вкладками «Цена / ↓ Авто / ↑ Авто», выбор цветов, сохранение правил.
 * Запуск: node e2e/price-auto.e2e.js (RP_PHONE=1 для телефона). Снимки: /tmp/price-auto-*.png.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ARTS = [1, 2, 3, 4, 5, 6, 7].map((nm) => ({ nm, imt: nm <= 4 ? 200 : 300, title: nm <= 4 ? 'Костюм брючный классический деловой' : 'Свитер оверсайз вязаный', subj: nm <= 4 ? 'Костюмы' : 'Свитера' }));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map((a, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: a.nm, name: 'цвет_' + a.nm, imt_id: a.imt, card_title: a.title, subject_name: a.subj, photo_url: null, is_active: true, sort_order: i, cost_price: 1150 })),
    rnp_daily_data: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a.nm, date: new Date(Date.now() + 6 * 3600e3 - 86400e3).toISOString().slice(0, 10), funnel_orders: 3, sales_count: 1 })),
    wb_stocks: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a.nm, quantity: 300 })),
    wb_orders: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a.nm, order_date: new Date().toISOString(), pw: '3000', fp: '2600' })),
    price_auto_rules: [], price_changes: [],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const phone = !!process.env.RP_PHONE;
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            phone, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true },
            functions: { 'wb-proxy': async (b) => { if (b.action === 'prices_get') return { currency: 'сом', items: ARTS.map((a) => ({ nmID: a.nm, price: 5000, discount: 30, discounted: 3000 + a.nm * 10 })) }; return {}; } },
        });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        await page.evaluate(() => showTab('rnp'));
        await page.waitForSelector('#rnp-views', { state: 'attached', timeout: 10000 });
        await page.evaluate(() => document.querySelector('#rnp-views [data-rv="prices"]').click());
        await page.waitForSelector('.rps-tabs .rnp-all-btn', { timeout: 10000 });
        const rows = () => page.evaluate(() => document.querySelectorAll('#rnp-prices-pane > .rp-stage > .rp-row').length);
        assert.strictEqual(await rows(), 2, 'две группы');
        const bh = await page.evaluate(() => Math.round(document.querySelector('.rps-tabs').getBoundingClientRect().height));
        assert.ok(bh >= 54 && bh <= 60, 'высота полосы как в РНП: ' + bh);
        await page.click('.rps-tabs .rnp-cat-sigma');
        assert.strictEqual(await rows(), 1, 'слои выбирают группу');
        await page.click('.rps-tabs .rnp-all-btn');
        assert.strictEqual(await rows(), 2, 'Общее показывает всё');
        await page.click('.rps-tabs .rnp-sheet-tab[data-v="6"]');
        assert.strictEqual(await rows(), 1, 'фото выбирает группу артикула');
        assert.ok(await page.$('#rp-unit-inline'), 'под полосой есть место для юнит-экономики');
        assert.ok(await page.evaluate(() => !!(document.getElementById('rp-unit-inline').compareDocumentPosition(document.querySelector('#rnp-prices-pane > .rp-stage')) & 4)), 'расчёт сразу под полосой, выше строк цен');
        await page.click('.rps-tabs .rnp-sheet-tab[data-v="1"]');
        await page.click('.rps-tabs .rnp-sheet-tab[data-v="2"]');
        assert.strictEqual(await page.$$eval('.rps-tabs .rnp-sheet-tab.active', (x) => x.length), 3, 'можно выбрать несколько артикулов');
        assert.strictEqual(await rows(), 2, 'видны группы всех выбранных');
        await page.waitForSelector('#rp-unit-inline .ru-all', { timeout: 10000 });
        await page.setViewportSize({ width: 1600, height: 800 }); await page.waitForTimeout(500);
        await page.screenshot({ path: '/tmp/prices-multi.png' });
        assert.ok(await page.$('.rail-btn[data-go="goods"].active'), '«Товары» в меню отдельным пунктом');
        const tabs = await page.$$eval('.rp-subtabs button', (b) => b.map((x) => x.textContent));
        assert.deepStrictEqual(tabs, ['Юнит', 'Заказ на производство', 'Маркировка', 'Сезоны'], 'вкладки: ' + tabs);
        const pg = await page.evaluate(() => window.NrRnpPrices._parseGtin('GTIN\tБРЕНД\tФУНКЦИОНАЛЬНОЕ НАЗВАНИЕ\tРАЗНОВИДНОСТЬ\n04707278370014\tAiLIN\tПиджак\tПиджак_серый, р 40\n4707278370021\tAiLIN\tПиджак\tПиджак_серый, р 42\n'));
        assert.strictEqual(pg.length, 2); assert.strictEqual(pg[1].gtin, '04707278370021'); assert.strictEqual(pg[0].variant, 'Пиджак_серый, р 40');
        const km = await page.evaluate(() => window.NrRnpPrices._parseGtin('art,color,size,gtin,wb_barcode\nРубашкаТеплаяКарамель-01,Терракотовый,42,04700269261667,2059213914183\nРубашкаТеплаяКарамель-01,Терракотовый,44,04700269261674,2059213914190'));
        assert.strictEqual(km.length, 2); assert.deepStrictEqual([km[0].name, km[0].variant, km[0].size, km[0].wb_barcode, km[1].size], ['РубашкаТеплаяКарамель-01', 'Терракотовый', '42', '2059213914183', '44'], 'выгрузка КМ читается: ' + JSON.stringify(km[0]));
        await page.click('.rp-subtabs button[data-vw="orders"]');
        await page.waitForSelector('#rnp-orders-pane .rp-subtabs');
        await page.click('#rnp-orders-pane .rp-subtabs button[data-vw="gtin"]');
        await page.waitForSelector('#rnp-gtin-pane .gt-bar');
        assert.ok(await page.$('#rnp-gtin-pane .rp-subtabs button.on[data-vw="gtin"]'), 'GTIN открыт');
        await page.click('#rnp-gtin-pane .rp-subtabs button[data-vw="seasons"]');
        await page.waitForSelector('#rnp-seasons-pane .rp-subtabs button.on[data-vw="seasons"]');
        assert.ok(await page.$('.rail-btn[data-go="goods"].active'), 'в «Сезонах» в меню выбраны «Товары»');
        assert.ok(!(await page.$('.rnp-tab-seasons')), 'в РНП значка «Сезоны» нет');
        await page.waitForTimeout(400);
        await page.screenshot({ path: '/tmp/prices-strip.png' });
        assert.deepStrictEqual(errs, [], 'ошибки: ' + errs.join('; '));
        console.log('e2e Товары: полоса как в РНП, все проверки прошли (высота ' + bh + ')');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
