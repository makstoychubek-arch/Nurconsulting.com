/** Полоса артикулов в «А/Б тестах» и «Акциях». Запуск: node e2e/nr-strip.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
 rnp_articles: [1,2,3,4,5].map((n,i)=>({ cabinet_id: CAB, nm_id: n, name: 'цвет_'+n, subject_name: n<4?'Костюмы':'Свитера', is_active: true, sort_order: i, photo_url: '/img/po/nvk-'+i+'.jpg', cost_price: 900 })),
 ab_tests: [1,4].map((n)=>({ id: 't'+n, cabinet_id: CAB, nm_id: n, product_name: 'Тест '+n, status: 'active', created_at: new Date().toISOString(), settings: {} })), ab_test_variants: [] };
(async () => { const srv = await serve(); const browser = await chromium.launch();
 try { const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true }, functions: { 'wb-promos': async () => ({ auto: [], promos: [{ id: 1, name: 'Акция', start: '2026-12-20', end: '2026-12-30', items: [1,2,4].map((n)=>({ nm_id: n, price: 5000, discount: 20, plan_price: 3000 })) }] }) } });
  const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.setViewportSize({ width: 1600, height: 800 });
  await page.evaluate(() => showTab('ab-testing')); await page.waitForSelector('.nr-bar-strip .rnp-sheet-tab', { timeout: 10000 }); await page.waitForTimeout(1200);
  const n = () => page.$$eval('#abtests-list .abtest-card', (x) => x.length);
  const a = await n(); await page.click('#tab-ab-testing .nr-bar-strip [data-sk="nm"][data-v="4"]'); await page.waitForTimeout(400); assert.deepStrictEqual([a, await n()], [2, 1], 'А/Б: остаётся тест выбранного артикула'); 
  await page.click('.rail-btn[data-tab="advertising"]'); await page.waitForTimeout(800); await page.click('.nrp-b[data-nrp="advertising:promo"]'); await page.waitForSelector('.pm-tb tbody tr', { timeout: 10000 }); await page.waitForTimeout(800);
  const count = () => page.$eval('.pm-c[data-f="all"] b', (e) => e.textContent); const c = await count(); await page.click('#tab-advertising .nr-bar-strip [data-sk="nm"][data-v="1"]'); await page.click('#tab-advertising .nr-bar-strip [data-sk="nm"][data-v="2"]'); await page.waitForTimeout(300); assert.deepStrictEqual([c, await count()], ['3', '2'], 'Акции: только выбранные артикулы');
  await page.click('.nrp-b[data-nrp="advertising:ads"]'); await page.waitForTimeout(800); assert.strictEqual(await page.$eval('#tab-advertising .nr-bar-strip', (e) => e.hidden), true, 'в «Кампаниях» полосы нет');
  assert.deepStrictEqual(errs, []);
  console.log('e2e полоса артикулов: все проверки прошли');
 } finally { await browser.close(); srv.close(); } })().catch((e) => { console.error(e); process.exit(1); });
