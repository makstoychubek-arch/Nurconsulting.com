/**
 * Телефонный дашборд (владелец, 3 декабря 2026): порядок блоков, карточка «Баланс» WB+Ozon, окна баланса, выводов и остатков.
 * Запуск: node e2e/dash-balance.e2e.js (после npm run build); SHOT=путь.png для снимка.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID, adv_token_valid: true }],
    rnp_articles: [], rnp_daily_data: [], wb_stocks: [], advertising_campaigns: [], advertising_daily_stats: [],
    wb_balance_daily: [{ cabinet_id: CAB, date: day(0), current: 644110, for_withdraw: 200000 }, { cabinet_id: CAB, date: day(1), current: 636500, for_withdraw: 190000 }],
    ozon_balance_log: [{ cabinet_id: CAB, at: hoursAgo(0.1), closing: 1028575, delta: -1592, diff: [{ key: 'cashflows.services.logistics.amount', delta: -460 }] }, { cabinet_id: CAB, at: hoursAgo(1.2), closing: 1030167, delta: 800, diff: [] }],
    ozon_cashflow: [{ cabinet_id: CAB, period_begin: day(20), period_end: day(6), eb: '937393.04' }],
    wb_balance_log: [11, 12, 13].map((h, i) => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(h, 5, 0, 0); return { cabinet_id: CAB, at: d.toISOString(), current: 640000 + i * 1000, delta: i ? 1000 : -2500 }; }),
    exchange_rates: [{ pair: 'RUB_KGS', date: day(0), rate: 1.0562 }],
};
(async () => {
    const srv = await serve(); const br = await chromium.launch();
    const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true, rnp_cabinet_payouts: [{ week_start: day(10), week_end: day(4), pay_date: '2099-12-07', to_withdraw: 139516, closed: true }] }, functions: { 'wb-proxy': async () => ({}) } });
    const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.evaluate(() => { const s = document.getElementById('nr-splash'); if (s) s.remove(); });
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
        const set = (s, t) => { const e = document.querySelector(s); if (e) { e.textContent = t; e.classList.remove('nr-skel'); } };
        set('#m-orders-sum', '6 275 018 ₽'); set('#pnl-profit', '317 975 ₽');
        _dashStockTotals = { total: 29267, fbo: 22498, fbs: 6769 };
        _dashStockByWarehouse = [{ warehouse_name: 'Склад WB ФО', qty: 14105, scheme: 'fbo' }, { warehouse_name: 'Ozon FBO', qty: 4053, scheme: 'fbo' }, { warehouse_name: 'АМАН ФФ', qty: 6769, scheme: 'fbs' }, { warehouse_name: 'Другие WB', qty: 4340, scheme: 'fbo' }];
    });
    await page.evaluate(() => { document.querySelector('#tab-dashboard').dispatchEvent(new Event('click')); document.body.appendChild(document.createElement('i')); });
    await page.waitForFunction(() => document.querySelector('#nr-md .nmd-bal2 .nmd-bcol + .nmd-bcol'), null, { timeout: 8000 });
    // порядок: график, кнопки, финансы, потом карточки
    const order = await page.evaluate(() => ['#nr-ob', '#nr-tiles', '#nr-fin', '#nr-md'].map((s) => document.querySelector(s).getBoundingClientRect().top));
    assert.ok(order.every((v, i) => i === 0 || v > order[i - 1]), 'порядок блоков: ' + order);
    const tiles = await page.evaluate(() => [...document.querySelectorAll('#nr-tiles .nmd-tile span')].map((e) => e.textContent));
    assert.deepStrictEqual(tiles, ['Штрафы', 'А/Б', 'Отзывы', 'Цены'], 'кнопки');
    const t = await page.evaluate(() => ({ bal: document.querySelector('.nmd-bal2').textContent.replace(/\s+/g, ' '), k4: !!document.querySelector('.nmd-k4'), stockGrid: document.querySelectorAll('.nmd-stock .nmd-st-grid > div').length }));
    assert.ok(/644\s?110/.test(t.bal) && /1\s?028\s?575/.test(t.bal), 'баланс WB и Ozon: ' + t.bal);
    assert.ok(/971\s?9\d\d/.test(t.bal), 'к выводу Ozon: ' + t.bal);
    assert.ok(/139\s?516/.test(t.bal), 'к выводу WB: ' + t.bal);
    assert.ok(!t.k4, 'строки «Выкуп / ДРР / ROI / Возвраты» нет');
    assert.strictEqual(t.stockGrid, 2, 'остатки: только WB и Ozon, без FBO/FBS');
    const ft = await page.evaluate(() => { const f = document.getElementById('nr-foot'); if (!f) return null; const r = f.getBoundingClientRect(), md = document.querySelector('#nr-md').getBoundingClientRect(); return { d: getComputedStyle(f).display, below: r.top >= md.bottom - 1, h: Math.round(r.height) }; });
    assert.ok(ft && ft.d !== 'none' && ft.below, 'подвал внизу дашборда: ' + JSON.stringify(ft));
    // окна
    await page.click('.nmd-bal2 .nmd-bcol .nmd-lbl');
    await page.waitForSelector('#nrx-ov .nrx-sh', { timeout: 2000 });
    if (process.env.SHOTM) { await page.waitForTimeout(1500); await page.screenshot({ path: process.env.SHOTM + '-bal.png' }); }
    const blur = await page.evaluate(() => getComputedStyle(document.querySelector('#nrx-ov .nrx-sh')).backdropFilter);
    assert.ok(/blur\(\d+px\)/.test(blur), 'окно модалки стеклянное: ' + blur);
    await page.waitForSelector('#nrx-ov .nrx-r[data-nrx^="day:"]', { timeout: 4000 });
    await page.click('#nrx-ov .nrx-r[data-nrx="day:' + new Date(Date.now() - 86400e3).toISOString().slice(0, 10) + '"]');
    const hrs = await page.evaluate(() => [...document.querySelectorAll('#nrx-ov .nrx-r2')].map((e) => e.textContent.replace(/\s+/g, ' ')));
    assert.strictEqual(hrs.length, 3, 'WB по часам: три снимка журнала ' + JSON.stringify(hrs));
    assert.ok(/19:00.*642\s?000/.test(hrs[0]) && /17:00.*640\s?000.*2\s?500/.test(hrs[2]), 'WB по часам: баланс и изменение ' + JSON.stringify(hrs));
    await page.click('#nrx-ov .nrx-x'); assert.ok(!(await page.$('#nrx-ov')), 'окно закрылось');
    await page.click('.nmd-bpay'); await page.waitForSelector('#nrx-ov .nrx-r3', { timeout: 2000 });
    if (process.env.SHOTM) await page.screenshot({ path: process.env.SHOTM + '-pay.png' });
    await page.click('#nrx-ov .nrx-x');
    await page.click('.nmd-stock'); await page.waitForSelector('#nrx-ov .nrx-wh', { timeout: 2000 });
    if (process.env.SHOTM) await page.screenshot({ path: process.env.SHOTM + '-stock.png' });
    const wh = await page.evaluate(() => document.querySelectorAll('#nrx-ov .nrx-wh').length); assert.strictEqual(wh, 4, 'склады в окне');
    // РНП и Продвижение на телефоне только раздельно, Остатки вместе; на дашборде снова вместе
    for (const [tab, want] of [['rnp', 'wb'], ['advertising', 'wb'], ['goods-groups', 'all'], ['dashboard', 'all']]) {
        await page.evaluate((x) => showTab(x), tab); await page.waitForTimeout(500);
        assert.strictEqual(await page.evaluate(() => NrMp.get()), want, 'площадка на «' + tab + '»');
    }
    await page.evaluate(() => showTab('rnp')); await page.waitForTimeout(500);
    assert.ok(await page.evaluate(() => { return getComputedStyle(document.querySelector('#nr-mp [data-mp="all"]')).display === 'none'; }), 'на РНП кнопки «Вместе» нет');
    await page.evaluate(() => showTab('dashboard')); await page.waitForTimeout(500);
    if (process.env.SHOT) { await page.click('#nrx-ov .nrx-x'); await page.setViewportSize({ width: 390, height: 2300 }); await page.waitForTimeout(500); await page.screenshot({ path: process.env.SHOT }); }
    assert.deepStrictEqual(errs, [], 'нет ошибок страницы');
    console.log('e2e дашборд телефона (баланс, окна, остатки): все проверки прошли');
    await br.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
