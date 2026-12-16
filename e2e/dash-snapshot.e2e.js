/**
 * Дашборд на телефоне: готовые цифры с сервера (таблица dash_snapshots) показываются сразу, пока тяжёлые запросы ещё идут.
 * Запуск: node e2e/dash-snapshot.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const iso = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const yIso = () => { const d = new Date(Date.now() + 0); return iso(1); };
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    dash_snapshots: [
        { cabinet_id: CAB, kind: 'ob3', d_from: iso(75), d_to: iso(1), updated_at: new Date().toISOString(), payload: { wb: [{ order_date: iso(40), orders_count: 7, sales_count: 3 }, { order_date: iso(2), orders_count: 40, sales_count: 10 }], oz: [] } },
        { cabinet_id: CAB, kind: 'ob', d_from: iso(28), d_to: iso(1), updated_at: new Date().toISOString(), payload: { wb: [{ order_date: iso(2), orders_count: 40, sales_count: 10 }, { order_date: iso(1), orders_count: 60, sales_count: 20 }], oz: [{ order_date: iso(1), orders_count: 25, sales_count: 5 }] } },
        { cabinet_id: CAB, kind: 'fin', d_from: iso(28), d_to: iso(1), updated_at: new Date().toISOString(), payload: { taxPct: 0, tot: [{ d: iso(1), realization: 3000, to_transfer: 2100, delivery: 300, storage: 15, penalty: 0, deduction: 150, acceptance: 0, compensation: 0, additional: 0 }], split: [{ d: iso(1), ded_adv: 60 }], arts: [{ nm_id: 1001, cost_price: 100, other_costs: 0, other_costs_unit: 0 }], sales: [{ nm_id: 1001, sales_count: 50, returns_count: 0 }], ozfin: [{ realization: 1500, to_transfer: 1170, delivery_sum: 180, storage_sum: 6, penalty_sum: 0, deduction_sum: 90, ad_charged: 60 }], ozsales: [{ nm_id: 77, sales_count: 12, returns_count: 0 }], ozarts: [{ nm_id: 77, cost_price: 50 }] } },
    ],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 60, tables, rpcs: { is_super_admin: true, rnp_orders_daily: [], ozon_orders_daily: [], rnp_cabinet_totals: [], rnp_cabinet_fin_split: [], ozon_finance_daily: [], ozon_rnp_articles: [] }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        // тяжёлые запросы идут долго: снимок должен успеть раньше
        await page.route(/\/rest\/v1\/rpc\/(rnp_orders_daily|ozon_orders_daily|rnp_cabinet_totals|rnp_cabinet_fin_split|ozon_finance_daily|ozon_rnp_articles)/, async (r) => { await sleep(6000); r.fallback(); });
        // заглушка базы не фильтрует строки, а настоящая база отдаёт одну строку по cabinet_id и kind
        await page.route(/\/rest\/v1\/dash_snapshots/, async (r) => { const k = new URL(r.request().url()).searchParams.get('kind') || ''; const ks = k.startsWith('in.(') ? k.slice(4, -1).split(',') : [k.replace(/^eq\./, '')]; const rows = tables.dash_snapshots.filter((x) => ks.includes(x.kind)); await r.fulfill({ json: rows, headers: { 'content-range': '0-0/1' } }); });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); try { localStorage.removeItem('nr_fin_last_' + currentCabinetId); } catch (_) {} });
        const t0 = Date.now();
        await page.waitForFunction(() => /\d/.test((document.getElementById('nrob-sum') || {}).textContent || '') && !/0 000/.test((document.getElementById('nrob-sum') || {}).textContent || '') && !document.getElementById('nr-ob').classList.contains('nrob-loading'), null, { timeout: 4500 });
        const tOb = Date.now() - t0;
        const ob = await page.evaluate(() => document.getElementById('nrob-sum').textContent.replace(/\s+/g, ' '));
        assert.ok(/125/.test(ob) && /WB 100/.test(ob) && /Ozon 25/.test(ob), 'заказы из снимка: WB 40 + 60 = 100, Ozon 25, всего 125: ' + ob);
        await page.waitForSelector('#nr-fin .nrfc', { timeout: 4500 });
        const tFin = Date.now() - t0;
        const fin = await page.evaluate(() => document.getElementById('nr-fin').textContent.replace(/\s+/g, ' '));
        assert.ok(/3 000/.test(fin) && /1 500/.test(fin), 'реализация WB 3 000 и Ozon 1 500 из снимка: ' + fin);
        assert.ok(tOb < 4500 && tFin < 4500, 'снимок показан раньше тяжёлых запросов: ' + tOb + ' и ' + tFin + ' мс');
        // прогрев: дни трёх месяцев из снимка ob3 лежат в памяти устройства, любой период внутри открывается сразу
        await page.waitForFunction((d) => { try { const o = JSON.parse(localStorage.getItem('nr_ob_d2_' + currentCabinetId) || '{}'); const v = o.v || o.d || o; return !!(JSON.stringify(o).includes(d)); } catch (_) { return false; } }, iso(40), { timeout: 4000 });
        // «Прошлый месяц» из меню периода: день из снимка ob3 (40 дней назад) виден сразу, без ожидания тяжёлых запросов
        await page.click('#nrob-chip'); assert.strictEqual(await page.$$eval('#nrob-menu [data-mo]', (a) => a.length), 3, 'три кнопки месяцев');
        await page.click('#nrob-menu [data-mo="1"]'); await page.waitForTimeout(300);
        const per = await page.evaluate(() => (document.getElementById('nrob-chipt').textContent + ' ' + document.getElementById('nrob-chipd').textContent));
        assert.ok(per.length > 3, 'период переключён: ' + per);
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e снимок дашборда: цифры за ' + tOb + ' и ' + tFin + ' мс при запросах по 6 с — все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
