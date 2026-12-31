/**
 * Товары → Юнит-экономика: расходы на 1 выкупленную штуку, логистика по габаритам, раскрытие и своя цена.
 * Запуск: node e2e/rnp-unit.e2e.js (после npm run build). SHOT=папка: снимки экрана.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const day = new Date(Date.now() + 6 * 3600e3 - 86400e3).toISOString().slice(0, 10);
const A = (n, name, imt, o) => Object.assign({ id: 'a' + n, cabinet_id: CAB, nm_id: n, name, imt_id: imt, card_title: name, subject_name: 'Одежда', photo_url: null, cost_price: 700, is_active: true, dim_l_cm: 40, dim_w_cm: 30, dim_h_cm: 3, manual_data: {} }, o);
const D = (n, o) => Object.assign({ id: 'd' + n, cabinet_id: CAB, nm_id: n, date: day, orders_count: 250, sales_count: 100, returns_count: 10, cancels_count: 140, sales_sum: 280000, realization: 250000, to_transfer: 171000, delivery_sum: 50700, log_to_client_sum: 43200, log_to_client_cnt: 240, storage_sum: 1800, penalty_sum: 0, deduction_sum: 0 }, o);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'admin@example.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [A(1, 'Свитер-шоко', 10), A(2, 'Свитер-айвори', 10), A(3, 'Костюм-бордо', 20, { cost_price: 3000, dim_h_cm: 5 }), A(4, 'Жилетка', 30)],
    rnp_daily_data: [D(1), D(2, { sales_count: 50, sales_sum: 140000, to_transfer: 85000 }), D(3, { sales_sum: 460000, to_transfer: 280000 })],
    rnp_settings: [{ id: 'r', cabinet_id: CAB, options: { taxOn: true, taxPct: 2 } }], advertising_daily_stats: [], wb_orders: [], wb_stocks: [],
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), errors = [];
    try {
        await Promise.all([false, true].map(async (phone) => {
            const { page, ctx } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: 'admin@example.com', tables, rpcs: { is_super_admin: true, is_staff: true, ozon_rnp_articles: [{ nm_id: 9, name: 'Ozon-свитер', card_title: 'Свитер', cost_price: 700 }], ozon_finance_daily: [{ nm_id: 9, date: day, sales_count: 10, returns_count: 0, cancels_count: 5, sales_sum: 30000, realization: 30000, to_transfer: 24000, delivery_sum: 4000, storage_sum: 0, penalty_sum: 0, deduction_sum: 1000, ad_charged: 2000 }] }, functions: { 'wb-proxy': async () => ({}) } });
            const at = phone ? 'телефон: ' : 'ПК: '; page.on('pageerror', (e) => errors.push(at + e.message)); await page.setViewportSize(phone ? { width: 390, height: 800 } : { width: 1500, height: 900 });
            const js = (f, a) => page.evaluate(f, a), shot = async (n) => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/un-' + (phone ? 390 : 1500) + '-' + n + '.png' }); };
            await js(() => { document.getElementById('nr-splash')?.remove(); NrNav.go('rnp', 'unit'); });
            await page.waitForSelector('#rnp-unit-pane .un-all', { timeout: 15000 }); await page.waitForTimeout(1500); await js(() => NrMp.set('wb')); await page.waitForTimeout(300); await page.waitForSelector('.un-g', { timeout: 8000 }); await shot('all');
            assert.strictEqual(await js(() => document.querySelector('#rnp-unit-pane .rp-subtabs .on').title), 'Юнит-экономика');
            const open = async (q) => { if (await js((x) => { const b = document.querySelector(x); return b && b.getAttribute('aria-expanded') !== 'true'; }, q)) await js((x) => document.querySelector(x).click(), q); };
            // названия связок приходят чуть позже строк: открываем, пока не видны все три артикула
            for (let k = 0; k < 20 && await js(() => document.querySelectorAll('.un-a').length) < 3; k++) { for (const g of await js(() => [...document.querySelectorAll('.un-g')].map((b) => b.dataset.g))) await open(`.un-g[data-g="${g}"]`); await page.waitForTimeout(200); }
            const p1 = () => js(() => Number(document.querySelector('.un-a[data-a="1"] .un-p').textContent.replace(/[^\d−-]/g, '').replace('−', '-')));
            assert.strictEqual(await js(() => document.querySelectorAll('.un-a').length), 3, at + 'без цены и выкупов не показываем');
            assert.match(await js(() => document.querySelector('.un-foot').textContent), /: 1$/);
            await open('.un-a[data-a="1"]'); assert.match(await js(() => document.querySelector('.un-how').textContent), /3,6 л.*доставки/); await shot('open');
            // (171000 − 50700 − 1800 − 2% от 118500) / 90 − 700 = 590, по отчёту
            await js(() => document.querySelector('[data-m="fact"]').click()); assert.strictEqual(await p1(), 590, at + 'по отчёту');
            await js(() => { const i = document.querySelector('[data-try="1"]'); i.value = '4000'; i.dispatchEvent(new Event('input', { bubbles: true })); });
            assert.deepStrictEqual(await js(() => [...document.querySelectorAll('.un-h span')].map((e) => e.textContent).filter((t) => /Налог|Прочее/.test(t))), ['Налог'], at + 'пустых колонок нет');
            assert.ok(await js(() => Number(document.querySelector('[data-res="1"]').textContent.replace(/\D/g, '')) > 1000), at + 'своя цена пересчитывает остаток');
            assert.deepStrictEqual(await js(() => [...document.querySelectorAll('.un-r, .un-d, .un-bar')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length), 0, at + 'не шире экрана');
            // Ozon: 24 000 − 4 000 − 1 000 − 2 000 рекламы = 17 000, минус налог 2%, на 10 штук, минус себестоимость 700
            await js(() => { NrMp.avail = () => ({ wb: true, ozon: true, all: true }); NrMp.set('ozon'); }); await page.waitForTimeout(700);
            for (let k = 0; k < 20 && !await js(() => document.querySelector('.un-a[data-a="9"]')); k++) { await js(() => { const g = document.querySelector('.un-g'); if (g && g.getAttribute('aria-expanded') !== 'true') g.click(); }); await page.waitForTimeout(200); }
            assert.strictEqual(await js(() => Number(document.querySelector('.un-a[data-a="9"] .un-p').textContent.replace(/\D/g, ''))), 966, at + 'Ozon с рекламой и налогом');
            // «Цены» на устройстве не открывали: цену товара без продаж страница берёт у WB сама
            await js(() => { Object.keys(localStorage).filter((k) => /^nr_(rp|un_v2)_/.test(k)).forEach((k) => localStorage.removeItem(k)); window.callWbProxy = async (a, b) => ({ items: a === 'prices_get' ? b.nmIds.map((n) => ({ nmID: n, discounted: 2500 })) : [] }); NrMp.set('wb'); });
            await page.waitForFunction(() => [...document.querySelectorAll('.un-g small')].reduce((n, x) => n + parseInt(x.textContent, 10), 0) === 4, null, { timeout: 8000 });
            if (!phone) { await js(() => document.querySelector('#rnp-unit-pane [data-vw="prices"]').click()); await page.waitForFunction(() => document.getElementById('tab-rnp').classList.contains('rp-on')); }
            console.log('ok   ' + at + 'связки, артикулы, логистика по габаритам и по отчёту, своя цена'); await ctx.close();
        }));
        assert.deepStrictEqual(errors, []); console.log('e2e «Юнит-экономика»: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
