/** «Логистика → Замороженные»: кнопка в меню раздела, карточки 30/60/90+, таблица, фильтр, «?», каркас-скелет, телефон. node e2e/nr-frozen.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }] };
const ROWS = [
  { nm_id: 334548155, name: 'кимоно бежевый длинный', qty: 136, cost: 850, has_cost: true, frozen: 115600, last_sale: '2026-11-06', days_idle: 40, sold30: 0, days_in_stock30: 30, stock_days: null, bucket: '30', sizes: [{ size: '42', qty: 60 }, { size: '44', qty: 76 }], hist_days: 1 },
  { nm_id: 2, name: 'свитер', qty: 20, cost: 900, has_cost: true, frozen: 18000, last_sale: '2026-09-01', days_idle: 106, sold30: 0, days_in_stock30: 30, stock_days: null, bucket: '90+', sizes: [{ size: '—', qty: 20 }], hist_days: 1 },
  { nm_id: 3, name: 'без цены', qty: 5, cost: 0, has_cost: false, frozen: 0, last_sale: null, days_idle: null, sold30: 0, days_in_stock30: 30, stock_days: null, bucket: '90+', sizes: [], hist_days: 1 },
  { nm_id: 4, name: 'ходовой', qty: 500, cost: 1000, has_cost: true, frozen: 500000, last_sale: '2026-12-15', days_idle: 1, sold30: 90, days_in_stock30: 30, stock_days: 166.7, bucket: 'ok', sizes: [], hist_days: 1 },
];
(async () => {
  const srv = await serve(); const br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); const out = process.env.SHOTS || '/tmp';
  for (const [w, h, theme, tag] of [[1500, 900, 'ios', 'pc'], [1500, 900, 'neon', 'pc-dark'], [390, 844, 'ios', 'ph']]) {
    const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true, frozen_money: ROWS }, functions: { 'wb-proxy': async () => ({}) } });
    const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    await page.evaluate(() => showTab('goods-groups')); await page.waitForTimeout(800);
    await page.evaluate(() => setGoodsView('frozen')); await page.waitForTimeout(1200);
    assert.ok(await page.$eval('#gg-view-frozen', (e) => !e.hidden), 'раздел открыт ' + tag);
    assert.ok(await page.$eval('#gg-view-now', (e) => e.hidden), 'остатки скрыты ' + tag);
    const cards = await page.$$eval('#gg-view-frozen .fz-c', (a) => a.map((e) => e.textContent.replace(/\s+/g, ' ')));
    assert.strictEqual(cards.length, 4); assert.ok(/133 600/.test(cards[0]), 'всего 115600+18000: ' + cards[0]); assert.ok(/115 600/.test(cards[1]) && /1 арт/.test(cards[1]), cards[1]); assert.ok(/18 000/.test(cards[3]) && /2 арт/.test(cards[3]), cards[3]);
    assert.strictEqual(await page.$$eval('#gg-view-frozen tbody tr', (a) => a.length), 3, 'ходовой артикул (ok) не показан');
    assert.ok(/укажи/.test(await page.$eval('#gg-view-frozen tbody', (e) => e.textContent)), 'нет себестоимости: «укажи»');
    await page.click('#gg-view-frozen .fz-c[data-f="90+"]'); await page.waitForTimeout(200);
    assert.strictEqual(await page.$$eval('#gg-view-frozen tbody tr', (a) => a.length), 2, 'фильтр 90+');
    await page.click('#gg-view-frozen .fz-c[data-f="all"]');
    await page.screenshot({ path: out + '/frozen-' + tag + '.png' });
    if (tag === 'pc') { await page.click('#gg-view-frozen .fz-q'); assert.ok(/Заморожено = остаток × себестоимость/.test(await page.$eval('.gpl-md', (e) => e.textContent)), '«?»'); await page.click('.gpl-x'); }
    assert.deepStrictEqual(errs, [], 'ошибок нет ' + tag);
    await env.page.context().close();
  }
  await br.close(); srv.close(); console.log('e2e «Замороженные деньги»: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
