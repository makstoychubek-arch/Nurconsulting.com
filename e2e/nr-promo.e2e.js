/** «Продвижение → Акции»: красные строки по марже, фильтры, автоакции, ошибки доступа, «?». node e2e/nr-promo.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const tables = {
  spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
  cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
  rnp_articles: [{ id: 'a1', cabinet_id: CAB, nm_id: 1, name: 'кимоно', cost_price: 800 }, { id: 'a2', cabinet_id: CAB, nm_id: 2, name: 'свитер', cost_price: 900 }, { id: 'a3', cabinet_id: CAB, nm_id: 3, name: 'без цены', cost_price: 0 }],
  rnp_daily_data: [1, 2, 3].map((nm) => ({ cabinet_id: CAB, nm_id: nm, date: day(3), sales_count: 10, sales_sum: 20000, returns_count: 0, commission_pct: 20, delivery_sum: 1000, storage_sum: 100, penalty_sum: 0, ad_spend: 500 })),
};
const OK = { promos: [{ id: 7, name: 'Распродажа', start: day(2) + 'T00:00:00Z', end: day(-5) + 'T00:00:00Z', items: [
  { nm_id: 1, price: 2500, plan_price: 1300, discount: 20, plan_discount: 48 }, { nm_id: 2, price: 2500, plan_price: 1900, discount: 20, plan_discount: 24 }, { nm_id: 3, price: 2000, plan_price: 1500, discount: 0, plan_discount: 25 }] }],
  auto: [{ id: 9, name: 'Авто', start: '', end: '' }] };
(async () => {
  const srv = await serve(); const br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); const out = process.env.SHOTS || '/tmp';
  for (const [w, h, theme, tag, fn] of [[1500, 900, 'ios', 'pc', async () => OK], [1500, 900, 'neon', 'dark', async () => OK], [1500, 900, 'ios', 'noaccess', async () => ({ error: 'no_access' })]]) {
    const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}), 'wb-promos': fn } });
    const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    await page.evaluate(() => showTab('advertising')); await page.waitForTimeout(800);
    await page.evaluate(() => NrGoodsUi.openAdsView('promo')); await page.waitForTimeout(1500);
    assert.ok(await page.$eval('#nr-ads-promo', (e) => !e.hidden), 'раздел открыт ' + tag);
    assert.ok(await page.$eval('#adv-view-ads', (e) => getComputedStyle(e).display === 'none'), 'реклама скрыта ' + tag);
    if (tag === 'noaccess') { assert.ok(/нет доступа к календарю акций/.test(await page.$eval('#nr-ads-promo', (e) => e.textContent)), 'понятная ошибка доступа'); }
    else {
      const cards = await page.$$eval('#nr-ads-promo .pm-c', (a) => a.map((e) => e.textContent.replace(/\s+/g, ' ')));
      assert.ok(/Ниже минимума\s*1/.test(cards[0]), 'одна красная (кимоно): ' + cards[0]); assert.ok(/Товаров в акциях\s*3/.test(cards[1]), cards[1]); assert.ok(/Без расчёта\s*1/.test(cards[2]), cards[2]); assert.ok(/Автоакции\s*1/.test(cards[3]), cards[3]);
      let rows = await page.$$eval('#nr-ads-promo tbody tr', (a) => a.map((e) => ({ c: e.className, t: e.textContent.replace(/\s+/g, ' ') })));
      assert.strictEqual(rows.length, 1); assert.ok(rows[0].c === 'bad' && /кимоно/.test(rows[0].t) && /Выйти в кабинете WB/.test(rows[0].t), JSON.stringify(rows[0]));
      await page.click('#nr-ads-promo .pm-c[data-f="all"]'); assert.strictEqual(await page.$$eval('#nr-ads-promo tbody tr', (a) => a.length), 3);
      if (await page.evaluate(() => innerWidth < 769)) assert.deepStrictEqual(await page.$$eval('#nr-ads-promo tbody tr:first-child td', (a) => a.slice(2, 6).map((e) => getComputedStyle(e, '::before').content.replace(/"/g, ''))), ['Цена сейчас', 'Цена в акции', 'Прибыль сейчас', 'Прибыль в акции'], 'подписи в карточке');
      await page.click('#nr-ads-promo .pm-c[data-f="unk"]'); assert.ok(/укажи себестоимость/.test(await page.$eval('#nr-ads-promo tbody', (e) => e.textContent)));
      await page.click('#nr-ads-promo .pm-c[data-f="all"]');
      await page.screenshot({ path: out + '/promo-' + tag + '.png' });
      if (tag === 'pc') { await page.click('#nr-ads-promo .pm-q'); assert.ok(/Автовыхода нет/.test(await page.$eval('.gpl-md', (e) => e.textContent)), '«?»'); await page.fill('.nlk-th input', '1'); await page.dispatchEvent('.nlk-th input', 'change'); await page.click('.gpl-x'); await page.waitForTimeout(200); await page.click('#nr-ads-promo .pm-c[data-f="bad"]'); assert.strictEqual(await page.$$eval('#nr-ads-promo tbody tr.bad', (a) => a.length), 0, 'порог 1%: маржа кимоно 6% выше порога, красных нет'); }
    }
    assert.deepStrictEqual(errs, [], 'ошибок нет ' + tag);
    await env.page.context().close();
  }
  await br.close(); srv.close(); console.log('e2e «Акции WB: сторож»: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
