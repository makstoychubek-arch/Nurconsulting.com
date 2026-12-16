/** «Логистика → Задачи»: список задач-утечек, карточки, смена статуса, ответственный, «?», телефон. node e2e/nr-tasks.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const TASKS = [
  { id: 't1', cabinet_id: CAB, kind: 'buyout', nm_id: 1, title: 'Упал выкуп: кимоно', detail: 'Выкуп 61% за 14 дней против 72%', loss: 16500, assignee: '', due: '2026-12-10', status: 'new', created_at: '2026-12-09T00:00:00Z' },
  { id: 't2', cabinet_id: CAB, kind: 'drr', nm_id: 2, title: 'ДРР выше лимита: свитер', detail: 'ДРР 40%', loss: 5000, assignee: 'Акылай', due: '2026-12-30', status: 'work', created_at: '2026-12-10T00:00:00Z' },
  { id: 't3', cabinet_id: CAB, kind: 'stock', nm_id: 3, title: 'Остатка мало: топ', detail: 'хватит на 3 дн.', loss: 9000, assignee: '', due: '2026-12-01', status: 'done', metric: 3, metric_after: 12, created_at: '2026-12-01T00:00:00Z' },
];
const tables = { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], leak_tasks: TASKS };
(async () => {
  const srv = await serve(); const br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); const out = process.env.SHOTS || '/tmp';
  for (const [w, h, theme, tag] of [[1500, 900, 'ios', 'pc'], [1500, 900, 'neon', 'pc-dark'], [390, 844, 'ios', 'ph']]) {
    const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true, leak_scan: 0 }, functions: { 'wb-proxy': async () => ({}) } });
    const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    await page.evaluate(() => showTab('goods-groups')); await page.waitForTimeout(800);
    await page.evaluate(() => setGoodsView('tasks')); await page.waitForTimeout(1200);
    assert.ok(await page.$eval('#gg-view-tasks', (e) => !e.hidden), 'раздел открыт ' + tag);
    assert.ok(await page.$eval('#gg-view-frozen', (e) => e.hidden), 'замороженные скрыты ' + tag);
    const cards = await page.$$eval('#gg-view-tasks .fz-c', (a) => a.map((e) => e.textContent.replace(/\s+/g, ' ')));
    assert.strictEqual(cards.length, 4); assert.ok(/Открытые задачи\s*2/.test(cards[0]), cards[0]); assert.ok(/21 500/.test(cards[1]), 'потери 16500+5000: ' + cards[1]); assert.ok(/Готово\s*1/.test(cards[3]), cards[3]);
    assert.strictEqual(await page.$$eval('#gg-view-tasks tbody tr', (a) => a.length), 2, 'готовая скрыта');
    assert.ok(/16 500/.test(await page.$eval('#gg-view-tasks tbody tr', (e) => e.textContent)), 'дорогая сверху');
    assert.strictEqual(await page.$$eval('#gg-view-tasks .tk-late', (a) => a.length), 1, 'одна просрочена');
    await page.click('#gg-view-tasks tr[data-id="t1"] .tk-st'); await page.waitForTimeout(150);
    assert.strictEqual(await page.$eval('#gg-view-tasks tr[data-id="t1"] .tk-st', (e) => e.getAttribute('data-s')), 'work', 'мгновенно «В работе»');
    await page.click('#gg-view-tasks .fz-c[data-f="done"]'); await page.waitForTimeout(150);
    assert.ok(/Стало лучше: 3 → 12/.test(await page.$eval('#gg-view-tasks tbody', (e) => e.textContent)), 'проверка через 7 дней');
    await page.click('#gg-view-tasks .fz-c[data-f="open"]');
    await page.screenshot({ path: out + '/tasks-' + tag + '.png' });
    if (tag === 'pc') { await page.click('#gg-view-tasks .fz-q'); assert.ok(/Одна проблема|одна проблема|второй такой же/.test(await page.$eval('.gpl-md', (e) => e.textContent)), '«?»'); await page.click('.gpl-x'); }
    assert.deepStrictEqual(errs, [], 'ошибок нет ' + tag);
    await env.page.context().close();
  }
  await br.close(); srv.close(); console.log('e2e «Задачи по утечкам»: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
