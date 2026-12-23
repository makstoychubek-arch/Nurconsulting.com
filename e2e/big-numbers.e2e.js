/**
 * Большие и отрицательные суммы не обрезаются и не вылезают из своей клетки: РНП (Общий, артикул, По артикулам), финансовый отчёт, реклама, ABC, товары, дашборд; ПК и телефон, обычный и самый крупный шрифт РНП.
 * Меряем сами цифры (Range), а не их коробку. Запуск: node e2e/big-numbers.e2e.js (после npm run build). Скриншоты: SHOT=папка
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const A = [1001, 1002, 1003, 1004], ONLY = process.env.ONLY;
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Т', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID, adv_token_valid: true }],
    rnp_articles: A.map((nm, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, name: 'пижама-' + i, seller_article: 'пижама-' + i, category: 'К' + (i >> 1), is_active: true, cost_price: 4000, sort_order: i })),
    rnp_daily_data: A.flatMap((nm, i) => Array.from({ length: 30 }, (_, d) => ({ id: i * 100 + d + 1, cabinet_id: CAB, nm_id: nm, date: day(d), orders_count: 188 + d, funnel_orders: 188 + d, orders_sum: 1388888 - d * 9000 - i * 90000, sales_count: 160, sales_sum: 988888 - d * 7000, to_transfer: 288888, ad_spend: 128888 + d * 100, impressions: 288888, clicks: 12888, add_to_cart: 2888, open_card: 28888, buyout_pct: 88.8 }))),
    dash_fin_daily: Array.from({ length: 70 }, (_, i) => ({ cabinet_id: CAB, d: day(70 - i), cost_wb: 988888, cost_oz: 0, wb: { adv: 288888, tot: { realization: 2888888, to_transfer: 1088888, delivery: 988888, storage: 88888, penalty: 188888, deduction: 488888, acceptance: 28888, compensation: 0, additional: 0 } }, oz: {} })),
    fin_sales_daily: Array.from({ length: 70 }, (_, i) => ({ cabinet_id: CAB, d: day(70 - i), base: 2888888, qty: 1288 })), fin_weeks: [],
    fin_expenses: [{ id: 'e1', cabinet_id: CAB, d: day(3), d_to: null, cat: 'give', nm_id: null, amount: 12888888, note: 'т' }],
    advertising_campaigns: A.map((nm, i) => ({ cabinet_id: CAB, campaign_id: 39497221 + i, campaign_name: 'СРС Пиджаки', status: 9, type: 9, budget_total: 1288888, created_at: '2026-09-01T00:00:00Z' })),
    advertising_daily_stats: A.flatMap((nm, i) => Array.from({ length: 30 }, (_, d) => ({ cabinet_id: CAB, campaign_id: 39497221 + i, stat_date: day(d), spend: 22888, sum_price: 1888888, clicks: 28888, atbs: 2000, orders: 888, views: 1288888, shks: 600, data: {} }))),
    adv_campaigns: [], wb_stocks: [],
};
const OZ = A.map((nm, i) => ({ id: 'oz' + i, name: 'пижама_' + i, nm_id: 9993927500 + i, category: 'К', is_active: true, cost_price: 4000, sort_order: i, manual_data: {}, other_costs_unit: 0, logistics_unit: 0, cabinet_id: CAB }));
const OZF = OZ.flatMap((a) => Array.from({ length: 28 }, (_, d) => ({ cabinet_id: CAB, nm_id: a.nm_id, date: day(d + 1), orders_count: 288, orders_sum: 1388888, sales_count: 188, sales_sum: 1088888, realization: 1088888, commission_pct: 20, to_transfer: 878888, delivery_sum: 288888, storage_sum: 18888, penalty_sum: 28888, deduction_sum: 88888, ad_spend: 128888, ad_charged: 128888, transit_count: 7, ded_prem: 0, ded_bonus: 0, ded_move: 0, ded_rest: 0 })));
const SCREENS = [
    ['rnp', "NrNav.go('rnp','rnp')"], ['art', 'RNP.pick(1001)'], ['byart', "RNP.pick('byart')"], ['logi', "RNP.pick('logi')"], ['prices', "NrNav.go('rnp','prices')"], ['planfact', "NrNav.go('rnp','planfact')"], ['finrep', "NrNav.go('rnp','finrep')"],
    ['ads', "NrNav.go('advertising','ads')"], ['abc', "NrNav.go('analytics','abc')"], ['fines', "showTab('phone-fines')"], ['dash', "showTab('dashboard')"], ['ozon', "NrNav.go('rnp','rnp'); setTimeout(function () { NrMp.set('ozon'); }, 300)"],
];
const scan = () => {
    const root = document.querySelector('.tab-content.active'), out = {}, w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
        const n = w.currentNode, t = n.textContent.trim(), p = n.parentElement;
        if (!/^[-−+]?\d[\d\s.,]*(\s?[%₽смкK]|\sсом|\sшт)?$/.test(t) || !p.offsetParent || p.closest('svg,[aria-hidden=true],.gpl-tile') || (/^\d$/.test(t) && p.closest('.ads-hq-kpi-value'))) continue; // барабан цифр рекламы: видна одна из десяти
        const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (!r.width) continue;
        for (let e = p; e && e !== root; e = e.parentElement) {
            const c = getComputedStyle(e), b = e.getBoundingClientRect(), cell = e.tagName === 'TD' || e.tagName === 'TH', clip = /hidden|clip/.test(c.overflowX);
            if (/auto|scroll/.test(c.overflowX)) break;
            if ((cell || clip) && (r.right > b.right + 1.5 || r.left < b.left - 1.5)) { const k = (e.className || e.tagName).toString().slice(0, 50); (out[k] = out[k] || []).push(t); break; }
            if (cell) break;
        }
    }
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length + ': ' + [...new Set(v)].slice(0, 4).join(' | ')]));
};
(async () => {
    const srv = await serve(), br = await chromium.launch(); let bad = 0;
    try {
        for (const [phone, fs, tab] of [[false, 0], [false, 2], [true, 0], [false, 0, 820]]) {
            const { page, ctx, errors } = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true, is_staff: true, ozon_rnp_articles: OZ, ozon_finance_daily: OZF, ozon_stock_rows: [], ozon_orders_daily: [] }, functions: { 'wb-proxy': async () => ({}) }, tables });
            if (fs) { await page.evaluate((v) => { const k = 'nr_rnp_heat_v1', o = JSON.parse(localStorage.getItem(k) || '{}'); o.fs = v; localStorage.setItem(k, JSON.stringify(o)); }, fs); await page.reload(); }
            // планшет: меню само тонкое, пока человек не выбрал другое
            if (tab) { await page.setViewportSize({ width: tab, height: 1100 }); await page.reload(); }
            await page.waitForTimeout(2500); await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); NrMp.set('wb'); });
            if (tab) assert.ok(await page.evaluate(() => document.querySelector('.sidebar-rail').getBoundingClientRect().width === 64 && localStorage.getItem('nr_rail_min') === null), 'на планшете тонкое меню');
            for (const [n, go] of SCREENS) {
                if (tab && !/^(rnp|art|ads|prices)$/.test(n)) continue;
                if ((ONLY && !ONLY.split(',').includes(n)) || (fs && !/^(rnp|art|byart)$/.test(n)) || (phone && /byart|logi/.test(n))) continue;
                if (/art|logi/.test(n)) await page.evaluate(() => NrNav.go('rnp', 'rnp'));
                await page.evaluate((g) => { try { (0, eval)(g); } catch (e) { console.warn(e); } }, go); await page.waitForTimeout(n === 'ozon' ? 3000 : 1800);
                const r = await page.evaluate(scan), k = Object.keys(r).length; bad += k;
                console.log(phone ? 'телефон' : tab ? 'планшет' : 'ПК' + (fs ? ' крупно' : ''), n, k ? JSON.stringify(r) : 'ок');
                if (n === 'ads' && phone) assert.ok(await page.$eval('#ads-hq-kpi-spend', (e) => e.scrollWidth <= e.closest('.ads-hq-kpi-value').clientWidth + 1 && e.offsetWidth <= e.closest('.ads-hq-kpi').clientWidth), 'затраты помещаются');
                if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/bn-' + n + (phone ? 'p' : tab || fs) + '.png' });
            }
            if (tab) { // «Скопировано» только когда буфер принял текст
                await page.evaluate(() => { NrNav.go('advertising', 'ads'); window.__cp = []; window.__no = false; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => window.__no ? Promise.reject(new Error('x')) : (window.__cp.push(t), Promise.resolve()) } }); const t = NrUi.toast; window.__t = []; NrUi.toast = function (k, x) { window.__t.push(x); return t.apply(this, arguments); }; });
                await page.waitForSelector('.adm-cp', { timeout: 8000 });
                const tap = (no) => page.evaluate(async (v) => { window.__no = v; const e = document.querySelector('.adm-cp'); e.click(); await new Promise((r) => setTimeout(r, 60)); return [e.dataset.cp, window.__cp.length, window.__t.pop()]; }, no);
                const ok = await tap(false), no = await tap(true);
                assert.ok(ok[1] === 1 && ok[2] === 'Скопировано ' + ok[0], 'копирование: ' + ok); assert.ok(no[1] === 1 && /^Не удалось скопировать/.test(no[2]), 'отказ буфера виден: ' + no);
            }
            assert.deepStrictEqual(errors, []); await ctx.close();
        }
        assert.strictEqual(bad, 0, 'обрезанных чисел нет'); console.log('e2e больших чисел: все проверки прошли');
    } finally { await br.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
