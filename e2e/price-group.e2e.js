/**
 * РНП → Товары: плитки с одинаковой ценой склеены в одну с «×N», по нажатию ряд открывается ниже. Запуск: node e2e/price-group.e2e.js (RP_PHONE=1 телефон).
 * (основа: price-auto.e2e.js) РНП → Товары: автоцена. Полка в одну строку, плашка «Авто», окно с вкладками «Цена / ↓ Авто / ↑ Авто», выбор цветов, сохранение правил.
 * Запуск: node e2e/price-auto.e2e.js (RP_PHONE=1 для телефона). Снимки: /tmp/price-auto-*.png.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ARTS = [1, 2, 3, 4, 5].map((nm) => ({ nm, imt: 200, title: 'Костюм брючный классический деловой', subj: 'Костюмы' }));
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
        const calls = [], phone = !!process.env.RP_PHONE;
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            phone, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true },
            functions: { 'wb-proxy': async (b) => { calls.push(b); if (b.action === 'prices_get') return { currency: 'сом', items: ARTS.map((a) => ({ nmID: a.nm, price: 5000, discount: 30, discounted: (a.nm <= 3 ? 3000 : 3000 + a.nm * 10) })) }; if (b.action === 'prices_set') return { uploadId: 77, count: b.params.items.length }; if (b.action === 'prices_status') return { status: 3, errors: [] }; return {}; } },
        });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        await page.evaluate(() => showTab('rnp'));
        await page.waitForSelector('#rnp-views', { state: 'attached', timeout: 10000 });
        await page.evaluate(() => document.querySelector('#rnp-views [data-rv="prices"]').click());
        await page.waitForSelector('.rp-gt', { timeout: 10000 });
        const g = await page.evaluate(() => ({ gt: document.querySelectorAll('.rp-gt').length, n: document.querySelector('.rp-gn').textContent, tiles: document.querySelectorAll('.rp-shelf > .rp-it').length, sub: document.querySelectorAll('.rp-sub').length }));
        assert.strictEqual(g.gt, 1, 'одна склеенная плитка: ' + JSON.stringify(g));
        assert.strictEqual(g.n, '×3'); assert.strictEqual(g.tiles, 3, 'склейка + 2 одиночных: ' + JSON.stringify(g)); assert.strictEqual(g.sub, 0, 'ряд закрыт');
        await page.click('.rp-gt');
        await page.waitForSelector('.rp-sub .rp-it');
        const o = await page.evaluate(() => ({ sub: document.querySelectorAll('.rp-sub .rp-it').length, below: document.querySelector('.rp-sub').getBoundingClientRect().top > document.querySelector('.rp-shelf').getBoundingClientRect().bottom - 1 }));
        assert.strictEqual(o.sub, 3, 'три артикула ниже'); assert.ok(o.below, 'ряд ниже полки');
        await page.screenshot({ path: '/tmp/price-group.png' });
        await page.click('.rp-gt .rp-ck');
        assert.ok(await page.evaluate(() => document.querySelectorAll('.rp-sub .rp-it.sel').length === 3), 'кружок склейки выбирает все три');
        await page.click('.rp-gt');
        assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.rp-sub').length), 0, 'повторное нажатие закрывает ряд');
        // Окно «Цена»: ввели 1 в «−%», под фото сразу видна новая цена
        await page.evaluate(() => document.querySelector('[data-act="price"][data-g]:not([data-g="sel"])').click());
        await page.waitForSelector('#rp-modal .rp-pk');
        await page.evaluate(() => document.querySelector('#rp-modal [data-mt="p"]').click());
        await page.evaluate(() => document.querySelector('#rp-modal [data-pm="down"]').click());
        await page.fill('#rp-val', '1');
        const pv = await page.evaluate(() => [...document.querySelectorAll('#rp-modal .rp-pk i.new')].map((i) => ({ was: i.querySelector('s').textContent.replace(/\s/g, ''), now: i.textContent.replace(i.querySelector('s').textContent, '').replace(/\s/g, '') })));
        assert.ok(pv.length >= 1, 'под фото показана новая цена: ' + JSON.stringify(pv));
        pv.forEach((x) => assert.strictEqual(Number(x.now), Math.round(Number(x.was) * 0.99), 'цена −1%: ' + JSON.stringify(x)));
        assert.strictEqual(errs.length, 0, 'ошибки: ' + errs.join('; '));
        console.log('e2e склейки плиток по цене: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
