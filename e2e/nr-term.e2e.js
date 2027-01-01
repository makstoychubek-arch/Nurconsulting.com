/** Дашборд-терминал: каркас стоит с первого кадра и не двигается, итог сходится со строками, площадки, период, вид графика, телефон, гости.
 *  Запуск: node e2e/nr-term.e2e.js (SHOT=папка: снимки) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const iso = (n) => new Date(Date.now() + 3 * 3600e3 - n * 86400e3).toISOString().slice(0, 10), N = 70, days = Array.from({ length: N }, (_, i) => iso(N - i));
const wob = (i, a) => 1 + a * Math.sin(i * 1.7) + i / 90;
const fin = days.map((d, i) => { const k = wob(i, 0.25) * 100000; return { cabinet_id: CAB, d, cost_wb: 0.3 * k, cost_oz: 0.35 * k, wb: { adv: i % 7 === 6 ? 0.7 * k : 0, tot: { realization: k, to_transfer: 0.72 * k, delivery: 0.12 * k, storage: 0.01 * k, penalty: 0, deduction: i % 7 === 6 ? 0.7 * k : 0, acceptance: 0, compensation: 0, additional: 0, ad_spend: 0.1 * k } }, oz: { realization: k, to_transfer: 0.78 * k, delivery_sum: 0.13 * k, storage_sum: 0, penalty_sum: 0, deduction_sum: 0.02 * k, ad_charged: 0.08 * k } }; });
const ord = (nm, q) => days.map((d, i) => ({ nm_id: nm, order_date: d, orders_count: Math.round(q * wob(i, 0.2)), sales_count: 1 }));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a0', cabinet_id: CAB, nm_id: 1001, seller_article: 'a', name: 'Кимоно_черный', category: 'К', is_active: true, cost_price: 80, sort_order: 0 }],
    rnp_daily_data: [], rnp_settings: [], dash_fin_daily: fin.slice().reverse(), exchange_rates: [{ pair: 'RUB_KGS', rate: 1.05, date: iso(1) }], fin_expenses: [{ id: 'e1', cabinet_id: CAB, d: iso(1), cat: 'pay', amount: 70000 }],
    wb_balance_daily: [{ cabinet_id: CAB, date: iso(1), current: 600000 }], ozon_balance_daily: [{ cabinet_id: CAB, d: iso(1), closing: 1000000 }], dash_snapshots: [],
    payout_plan: [-3, -10, -20, -40].map((n, i) => ({ cabinet_id: CAB, d: iso(n), mp: i % 2 ? 'oz' : 'wb', amount: 1000000 + i, ad: 100, profit: 300000 })),
};
const dg = (s) => Number(String(s).replace('−', '-').replace(/[^\d-]/g, ''));
async function run(b, base, w, theme, guest) {
    const phone = w < 769, name = w + ' ' + theme + (guest ? ' гость' : '');
    const { ctx, page, errors } = await openApp(b, base, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, latencyMs: 400, tables, rpcs: { is_super_admin: true, rnp_orders_daily: ord(1001, 60), ozon_orders_daily: ord(77, 40), ozon_rnp_articles: [{ nm_id: 77, name: 'Жилет', photo_url: '' }], rnp_cabinet_totals: [], rnp_cabinet_fin_split: [], ozon_finance_daily: [] }, functions: { 'wb-proxy': async () => ({}) } });
    if (!phone) await page.setViewportSize({ width: w, height: 1000 });
    page.setDefaultTimeout(9000);
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    const seen = (s) => page.evaluate((x) => document.querySelector(x).getClientRects().length > 0, s);
    if (guest) {
        await page.evaluate(() => NrViewer.enable([{ cabinet_id: currentCabinetId, sections: ['dashboard'] }])); await page.waitForTimeout(300);
        assert.ok(!(await seen('#nr-term')) && await seen('#nr-ob'), 'гость видит прежний блок заказов, не прибыль'); await ctx.close(); return console.log('ok   ' + name);
    }
    const geo = () => page.evaluate(() => JSON.stringify(['.tm', '.tm-tick', '.tm-head', '#tm-rows', '#tm-mps', '.tm-top', '.tm-cw', '#tm-per', '.tm-goods', '#tm-pay', '#nr-tiles'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [s, r.x, r.y + scrollY, r.width, r.height].map((v) => typeof v === 'number' ? Math.round(v) : v); })));
    const g0 = await geo();
    await page.waitForSelector('#tm-ch.on').catch(async () => { throw new Error('нет графика ' + errors + await page.evaluate(() => JSON.stringify([NrTerm._S.cab, NrTerm._S.at, !!NrTerm._S.data, document.getElementById('tm-hl').textContent]))); });
    await page.waitForFunction(() => document.querySelectorAll('#tm-gl .q').length === 2 && !document.querySelector('#tm-gl .nrs, #tm-rows .nrs, #tm-cash .nrs, #tm-pay .nrs, #tm-mps .nrs'));
    assert.strictEqual(await geo(), g0, name + ': данные не сдвинули каркас');
    { const p = await page.evaluate(() => [...document.querySelectorAll('#tm-pay div')].map((x) => x.textContent)); assert.ok(p.length === 2 && /^WB .*\d$/.test(p[0]) && /^Ozon .*≈ [\d ]+$/.test(p[1]), 'ближайшие выплаты ' + p); }
    { // нажатие на «Ближайшие выплаты» открывает план вывода; на телефоне из «Истории выводов»
        if (phone) await page.evaluate(() => NrPayPlan.open()); else await page.click('#tm-pay');
        await page.waitForSelector('.pp-l li'); const n = await page.evaluate(() => { const w = document.querySelector('.pp-win'), r = w.getBoundingClientRect(); return { tabs: w.querySelectorAll('[data-pp]').length, over: w.scrollWidth - w.clientWidth, li: [...w.querySelectorAll('.pp-l li')].some((e) => e.scrollWidth > e.clientWidth + 1), h: Math.round(r.height), in: r.left >= 0 && r.right <= innerWidth }; });
        assert.ok(n.tabs >= 1 && n.over < 2 && !n.li && n.in, 'план вывода помещается ' + JSON.stringify(n)); if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT + '/pp-' + w + '-' + theme + '.png' }); }
        await page.evaluate(() => [...document.querySelectorAll('[data-pp]')].pop().click()); assert.strictEqual(await page.evaluate(() => Math.round(document.querySelector('.pp-win').getBoundingClientRect().height)), n.h, 'окно не прыгает при смене месяца');
        await page.click('.pp-win .nru-x'); await page.waitForFunction(() => !document.querySelector('.pp-win')); await page.evaluate(() => NrTerm._S && scrollTo(0, 0));
    }
    if (process.env.SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.SHOT + '/tm-' + w + '-' + theme + '.png', fullPage: phone }); }
    const rows = () => page.evaluate(() => [...document.querySelectorAll('#tm-rows button')].map((x) => [x.dataset.k, x.querySelector('b').textContent])), big = () => page.evaluate(() => document.querySelector('#tm-big b').textContent);
    const check = async (n) => { const r = await rows(), s = r.slice(0, -1).reduce((q, x) => q + dg(x[1]), 0); assert.ok(Math.abs(s - dg(r[r.length - 1][1])) < 9, n + ': строки складываются в прибыль ' + JSON.stringify(r)); assert.strictEqual(await big(), r[r.length - 1][1]); return r; };
    const all = await check('вместе'); assert.ok(all.some((x) => x[0] === 'exp' && dg(x[1]) === -70000), 'расходы видны ' + JSON.stringify(all));
    // налог только по настройке РНП: выключен, строки нет; включён, ставка от вывода, прибыль меньше ровно на него
    assert.ok(!all.some((x) => x[0] === 'tax'), 'налог выключен: строки нет ' + JSON.stringify(all));
    const tax = async (n) => { await page.evaluate((v) => document.dispatchEvent(new CustomEvent('nr-tax', { detail: v })), n); await page.waitForTimeout(100); return check('налог ' + n); };
    const tx = await tax(2), tv = tx.find((x) => x[0] === 'tax'); assert.ok(tv && Math.abs(dg(tv[1]) + tx.filter((x) => ['real', 'comm', 'logi', 'ad', 'oth'].includes(x[0])).reduce((s, x) => s + dg(x[1]), 0) * 0.02) < 3, 'налог 2% от вывода ' + tv); assert.strictEqual(await geo(), g0, 'налог: каркас на месте');
    assert.deepStrictEqual(await tax(0), all, 'налог снова выключен');
    assert.strictEqual(await page.evaluate(() => document.querySelector('#tm-gl .n').textContent), 'Кимоно чёрный');
    const wide = await page.evaluate(() => [...document.querySelectorAll('#nr-term, .tm-cw, #tm-rows button, .tm-head')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.id)); assert.deepStrictEqual(wide, [], 'ничего не вылезает');
    const press = async (s, n) => { const t = await page.evaluate((x) => { const e = document.querySelector(x), a = performance.now(); e.click(); return performance.now() - a; }, s); assert.ok(t < 100, n + ': отклик ' + Math.round(t)); };
    await press(phone ? '#tm-mp [data-mp="wb"]' : '#tm-mps [data-mp="wb"]', 'площадка'); await page.waitForTimeout(200);
    const wb = await check('WB'); assert.ok(dg(wb[0][1]) < dg(all[0][1]) && !wb.some((x) => x[0] === 'exp'), 'WB меньше итога и без расходов кабинета'); assert.strictEqual(await geo(), g0, 'WB: каркас на месте');
    await press(phone ? '#tm-mp [data-mp="all"]' : '#tm-mps [data-mp="wb"]', 'вместе'); await page.waitForTimeout(150); assert.strictEqual(await big(), all[all.length - 1][1], 'вернулись к итогу');
    for (const p of ['7', 'm1', 'all', '28']) { await press('#tm-per [data-v="' + p + '"]', 'период'); await check('период ' + p); }
    await press('#tm-mode [data-v="day"]', 'по дням'); await press('#tm-rows [data-k="ad"]', 'метрика'); assert.strictEqual(await page.textContent('#tm-ct'), 'Реклама');
    // курсор: слева на графике первый день, при масштабе страницы 80% тоже
    if (!phone) for (const z of ['1', '0.8']) {
        await page.evaluate((v) => { document.documentElement.style.setProperty('--nr-zoom', v); }, z); await page.waitForTimeout(400);
        const r = await page.evaluate(() => { const q = document.querySelector('#tm-ch').getBoundingClientRect(); return [q.left + (q.width - 74) / 2, q.top + 150]; });
        await page.mouse.move(r[0], r[1]); await page.waitForTimeout(150);
        const t = await page.evaluate(() => document.querySelector('#tm-ro b').textContent), mid = days[N - 28 + 13], ok = [-1, 0, 1, 2].map((i) => days[N - 28 + 13 + i]).some((d) => t.startsWith(+d.slice(8) + ' '));
        assert.ok(ok, 'масштаб ' + z + ': под курсором середина периода ' + mid + ', показано ' + t);
    }
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/tm-' + w + '-' + theme + '-day.png' });
    assert.deepStrictEqual(errors, []); await ctx.close(); console.log('ok   ' + name);
}
(async () => {
    const srv = await serve(), b = await chromium.launch(), base = 'http://127.0.0.1:' + srv.address().port; let bad = 0;
    await Promise.all([[1600, 'ios'], [1366, 'neon'], [390, 'ios'], [390, 'neon', true]].map((a) => run(b, base, ...a).catch((e) => { bad++; console.log('FAIL ' + a + ' ' + String(e.message).slice(0, 700)); })));
    await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
