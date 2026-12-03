/**
 * ПК, дашборд, «Вместе»: финансовые карточки с итогом и строками WB и Ozon (nr-fin-pc.js).
 * Проверяет: высота карточек не меняется (первый кадр и после данных), цифры WB и Ozon, итог = сумма, одна площадка возвращает родной вид.
 * Запуск: node e2e/nr-fin-pc.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a0', cabinet_id: CAB, nm_id: 1001, seller_article: 'a', name: 'a', category: 'К', is_active: true, cost_price: 100, other_costs_unit: 0, sort_order: 0 }],
    rnp_daily_data: Array.from({ length: 5 }, (_, d) => ({ cabinet_id: CAB, nm_id: 1001, date: day(d + 1), sales_count: 10, returns_count: 0 })),
    rnp_settings: [],
};
const totals = Array.from({ length: 3 }, (_, d) => ({ d: day(d + 1), realization: 1000, to_transfer: 700, delivery: 100, storage: 5, penalty: 0, deduction: 50, acceptance: 0, ad_spend: 30, acquiring: 0, compensation: 0, additional: 0 }));
const ozfin = Array.from({ length: 3 }, (_, d) => ({ date: day(d + 1), nm_id: 77, realization: 500, to_transfer: 390, delivery_sum: 60, storage_sum: 2, penalty_sum: 0, deduction_sum: 30, ad_charged: 20, sales_count: 4, returns_count: 0 }));
const digits = (s) => Number(String(s).replace(/[^\d−-]/g, '').replace('−', '-'));
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 250, tables, rpcs: { is_super_admin: true, rnp_cabinet_totals: totals, rnp_cabinet_fin_split: [{ d: day(1), ded_adv: 20 }], ozon_finance_daily: ozfin, ozon_rnp_articles: [{ nm_id: 77, cost_price: 50 }] }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1400, height: 1100 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); NrMp.set('all'); });
        const geo = () => page.evaluate(() => [...document.querySelectorAll('#dash-pnl > .pnl-card, #pnl-mini > .pnl-mini')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)]; }));
        await page.waitForSelector('#dash-pnl > .pnl-card[data-nrfp]', { timeout: 8000 });
        const g0 = await geo();
        await page.waitForFunction(() => !document.querySelector('.nrfp .nrfp-sk') && document.querySelectorAll('.nrfp').length >= 6, null, { timeout: 12000 });
        if (process.env.SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.SHOT }); }
        const g1 = await geo();
        assert.deepStrictEqual(g1, g0, 'карточки не двигаются и не меняют высоту после прихода данных: ' + JSON.stringify([g0, g1]));
        const val = await page.evaluate(() => [...document.querySelectorAll('#dash-pnl > .pnl-card')].map((c) => ({ big: c.querySelector('.nrfp .pnl-big')?.textContent, rows: [...c.querySelectorAll('.nrfp .pnl-row b')].map((b) => b.textContent) })));
        assert.strictEqual(digits(val[0].big), 4500, 'реализация вместе 3000 + 1500: ' + JSON.stringify(val[0]));
        assert.deepStrictEqual(val[0].rows.map(digits), [3000, 1500], 'строки WB и Ozon у реализации');
        // прибыль: WB 1635 − 5000, Ozon 834 − 600 (те же формулы, что телефонный блок «Финансы»)
        assert.strictEqual(digits(val[3].rows[0]) + digits(val[3].rows[1]), digits(val[3].big), 'итог прибыли = WB + Ozon: ' + JSON.stringify(val[3]));
        assert.strictEqual(digits(val[3].rows[1]), 234, 'прибыль Ozon: ' + JSON.stringify(val[3]));
        const title2 = await page.evaluate(() => document.querySelectorAll('#dash-pnl > .pnl-card .pnl-title')[1].textContent);
        assert.strictEqual(title2, 'Услуги площадок');
        // одна площадка: родной вид возвращается
        await page.evaluate(() => NrMp.set('wb'));
        await page.waitForFunction(() => !document.querySelector('[data-nrfp]') && !document.querySelector('.nrfp'), null, { timeout: 3000 });
        assert.deepStrictEqual((await geo()).slice(0, 4), g0.slice(0, 4), 'в режиме WB верхние карточки той же высоты');
        // телефон: блок не включается
        await page.evaluate(() => NrMp.set('all'));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(500);
        assert.ok(await page.evaluate(() => !document.querySelector('.nrfp')), 'на телефоне карточек «Вместе» нет');
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e ПК «Вместе»: финансовые карточки с WB и Ozon, все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
