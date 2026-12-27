/**
 * РНП → Товары: каждый артикул своей плиткой, 4 в ряд, остальные листаются вбок, ниже ничего не выпадает. Запуск: node e2e/price-group.e2e.js (RP_PHONE=1 телефон).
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
        await page.waitForSelector('.rp-shelf > .rp-it[data-nm]', { timeout: 10000 });
        const g = () => page.evaluate(() => { const s = document.querySelector('.rp-shelf'), r = s.getBoundingClientRect(), t = [...s.children].map((x) => x.getBoundingClientRect()); return { n: t.length, seen: t.filter((x) => x.left >= r.left - 1 && x.right <= r.right + 1).length, line: t.every((x) => Math.abs(x.bottom - t[0].bottom) < 1), over: s.scrollWidth > s.clientWidth + 10, h: Math.round(document.querySelector('.rp-row').getBoundingClientRect().height), x: Math.round(s.scrollLeft) }; });
        const a = await g(); assert.deepStrictEqual([a.n, a.seen, a.line, a.over], [5, 4, true, true], '5 артикулов, видно 4 в один ряд: ' + JSON.stringify(a));
        await page.evaluate(() => { document.querySelector('.rp-shelf').scrollLeft = 999; }); await page.waitForTimeout(300);
        const b = await g(); await page.click('.rp-it[data-nm="4"] .rp-ph'); await page.evaluate(() => document.querySelector('.rp-ck[data-ck="4"]').click()); await page.waitForTimeout(300);
        const c = await g(); assert.ok(b.x > 20 && Math.abs(c.x - b.x) < 2, 'после отметки ряд остаётся пролистанным: ' + b.x + ' → ' + c.x); assert.strictEqual(c.h, a.h, 'ниже ничего не выпадает');
        assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.rp-it.sel').length), 1, 'отмечен один артикул');
        await page.evaluate(() => document.querySelector('.rp-ck[data-ck="4"]').click()); await page.screenshot({ path: '/tmp/price-group.png' });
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
        console.log('e2e полка артикулов: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
