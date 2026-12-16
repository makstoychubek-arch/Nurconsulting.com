/** «Аналитика → WB vs Ozon»: вкладка, таблица, красная строка, ручная связь, «?», телефон. node e2e/nr-wbvsoz.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const ROWS = [
  { nm_id: 1, name: 'костюм коричневый', wb_orders: 100, wb_sum: 468400, wb_ad: 0, wb_comm: 20, wb_log: 600, cost: 1000, oz_offers: 3, oz_orders: 50, oz_sum: 270000, oz_comm: 21, oz_deliv: 26, oz_list: 5500, oz_ad_total: 120000, rate: 1.05 },
  { nm_id: 2, name: 'свитер', wb_orders: 50, wb_sum: 150000, wb_ad: 4000, wb_comm: 20, wb_log: 300, cost: 0, oz_offers: 2, oz_orders: 0, oz_sum: 0, oz_comm: 21, oz_deliv: 26, oz_list: 2900, oz_ad_total: 120000, rate: 1.05 },
];
const tables = { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }] };
(async () => {
  const srv = await serve(); const br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); const out = process.env.SHOTS || '/tmp';
  for (const [w, h, theme, tag] of [[1500, 900, 'ios', 'pc'], [1500, 900, 'neon', 'pc-dark'], [390, 844, 'ios', 'ph']]) {
    const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true, wb_vs_ozon: ROWS, wbvsoz_link: 1 }, functions: { 'wb-proxy': async () => ({}) } });
    const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    await page.evaluate(() => showTab('analytics')); await page.waitForTimeout(800);
    await page.evaluate(() => NrNav.go('analytics', 'wbvsoz')); await page.waitForTimeout(1200);
    assert.ok(await page.$eval('#an-wbvsoz', (e) => !e.hidden), 'вкладка открыта ' + tag);
    assert.strictEqual(await page.$$eval('#wo-root tbody tr', (a) => a.length), 2);
    assert.strictEqual(await page.$$eval('#wo-root .wo-flag', (a) => a.length), 1, 'одна красная: Ozon дороже и там реклама');
    assert.ok(/4 684/.test(await page.$eval('#wo-root tbody tr', (e) => e.textContent)), 'цена WB 4 684');
    assert.ok(/нет себест/.test(await page.$eval('#wo-root tbody', (e) => e.textContent)), 'без себестоимости');
    await page.click('#wo-root .wo-link-b'); assert.ok(await page.$eval('#wo-root .wo-form', (e) => !e.hidden), 'форма связи');
    await page.screenshot({ path: out + '/wbvsoz-' + tag + '.png' });
    if (tag === 'pc') { await page.click('#wo-root .fz-q'); assert.ok(/Красная строка/.test(await page.$eval('.gpl-md', (e) => e.textContent)), '«?»'); await page.click('.gpl-x'); }
    assert.deepStrictEqual(errs, [], 'ошибок нет ' + tag);
    await env.page.context().close();
  }
  await br.close(); srv.close(); console.log('e2e «WB vs Ozon»: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
