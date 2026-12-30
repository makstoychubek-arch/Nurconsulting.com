/** ПК, дашборд: крупные карточки «Реализация, Услуги, Налоги и затраты, Прибыль» и расклад услуг; каркас не двигается, на телефоне их нет.
 *  Запуск: node e2e/nr-fincards.e2e.js (SHOT=папка: снимки) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
const K = 400;
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a0', cabinet_id: CAB, nm_id: 1001, seller_article: 'a', name: 'a', category: 'К', is_active: true, cost_price: 80 * K, other_costs_unit: 0, sort_order: 0 }],
    rnp_daily_data: Array.from({ length: 3 }, (_, d) => ({ cabinet_id: CAB, nm_id: 1001, date: day(d + 1), sales_count: 4, returns_count: 0 })), rnp_settings: [], dash_fin_daily: [],
};
const totals = Array.from({ length: 3 }, (_, d) => ({ d: day(d + 1), realization: 1000 * K, to_transfer: 700 * K, delivery: 100 * K, storage: 5 * K, penalty: 0, deduction: 50 * K, acceptance: 0, ad_spend: 30 * K, acquiring: 0, compensation: 0, additional: 0 }));
const ozfin = Array.from({ length: 3 }, (_, d) => ({ date: day(d + 1), nm_id: 77, realization: 500 * K, to_transfer: 390 * K, delivery_sum: 60 * K, storage_sum: 2 * K, penalty_sum: 0, deduction_sum: 30 * K, ad_charged: 20 * K, sales_count: 4, returns_count: 0 }));
const dg = (s) => Number(String(s).replace('−', '-').replace(/[^\d-]/g, '')) / K;
async function run(b, base, w, theme) {
    const phone = w < 769, name = w + ' ' + theme;
    const { ctx, page, errors } = await openApp(b, base, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, latencyMs: 500, tables, rpcs: { is_super_admin: true, rnp_cabinet_totals: totals, rnp_cabinet_fin_split: [{ d: day(1), ded_adv: 20 * K }], ozon_finance_daily: ozfin, ozon_rnp_articles: [{ nm_id: 77, cost_price: 50 * K }] }, functions: { 'wb-proxy': async () => ({}) } });
    if (!phone) await page.setViewportSize({ width: w, height: 1000 });
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    if (phone) { await page.waitForTimeout(1500); assert.strictEqual(await page.evaluate(() => document.getElementById('nr-fc').getClientRects().length), 0, 'на телефоне карточек нет'); assert.deepStrictEqual(errors, []); await ctx.close(); return console.log('ok   ' + name); }
    const geo = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('#nr-fc .fc-c, #nr-ob, #nr-qb')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })));
    const vals = () => page.evaluate(() => [...document.querySelectorAll('#nr-fc .fc-c')].map((c) => ({ t: c.querySelector('.fc-t').textContent, v: c.querySelector('.fc-v b').textContent, r: [...c.querySelectorAll('.fc-r b')].map((x) => x.textContent), cut: c.querySelector('.fc-v').scrollWidth > c.querySelector('.fc-v').clientWidth + 1 || c.scrollHeight > c.clientHeight + 1 })));
    await page.evaluate(() => NrMp.set('all'));
    // меню после смены ширины окна сворачивается плавно: ждём, пока каркас встанет
    for (let i = 0, p = ''; i < 20; i++) { const g = await geo(); if (g === p) break; p = g; await page.waitForTimeout(150); }
    const g0 = await geo();
    await page.waitForFunction(() => !document.querySelector('#nr-fc .nr-skel') && !document.querySelector('#nr-fc.fc-stale'), null, { timeout: 8000 }).catch(async () => { throw new Error(await page.evaluate(() => JSON.stringify({ S: { ...NrFinCards._S }, r: [activeDateFrom, activeDateTo], stale: document.getElementById('nr-fc').className, d: getComputedStyle(document.getElementById('nr-fc')).display, sk: document.querySelectorAll('#nr-fc .nr-skel').length }))); });
    assert.strictEqual(await geo(), g0, name + ': данные не сдвинули каркас');
    const v = await vals(); if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: process.env.SHOT + '/fc-' + w + '-' + theme + '.png' }); }
    assert.strictEqual(dg(v[0].v), 4500, 'реализация WB 3000 + Ozon 1500'); assert.deepStrictEqual(v[0].r.map(dg), [3000, 1500]);
    assert.ok(Math.abs(dg(v[0].v) - dg(v[1].v) - dg(v[2].v) - dg(v[3].v)) < 0.01, 'реализация − услуги − затраты = прибыль ' + JSON.stringify(v));
    assert.ok(Math.abs(v.slice(4).reduce((s, x) => s + dg(x.v), 0) - dg(v[1].v)) < 0.01, 'нижний ряд складывается в услуги');
    assert.ok(!v.some((x) => x.cut), name + ': ничего не обрезано ' + JSON.stringify(v.filter((x) => x.cut)));
    await page.evaluate(() => NrMp.set('wb')); await page.waitForTimeout(150);
    const o = await vals(); assert.strictEqual(dg(o[0].v), 3000, 'одна площадка: только WB, сразу'); assert.strictEqual(await geo(), g0, 'WB: та же высота'); assert.ok(!o.some((x) => x.cut));
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/fc-' + w + '-' + theme + '-wb.png' });
    assert.deepStrictEqual(errors, []); await ctx.close(); console.log('ok   ' + name);
}
(async () => {
    const srv = await serve(), b = await chromium.launch(), base = 'http://127.0.0.1:' + srv.address().port; let bad = 0;
    await Promise.all([[2000, 'ios'], [1366, 'neon'], [820, 'ios'], [390, 'ios']].map((a) => run(b, base, ...a).catch((e) => { bad++; console.log('FAIL ' + a + ' ' + String(e.message).slice(0, 600)); })));
    await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
