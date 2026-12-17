/** «Задачи» (доска): колонки по кабинетам и «Выполнено», карточки, добавление, перетаскивание, чек-лист в окне, телефон. node e2e/nr-board.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const CAB2 = 'cccccccc-0000-0000-0000-000000000002';
const row = (id, cab, mp, title, pos, extra) => Object.assign({ id, cabinet_id: cab, mp, title, article: 'Костюм', assignee: 'Муха', items: [], done: false, pos, created_at: '2026-12-15T05:00:00Z', done_at: null }, extra || {});
const TASKS = [
  row('t1', CAB, 'wb', 'Фотоворонка: укороченный костюм', 1, { items: [{ t: 'Референсы', d: true }, { t: 'Сгенерировать', d: false }, { t: 'Загрузить', d: false }] }),
  row('t2', CAB, 'wb', 'Поднять ставки на 15%', 2),
  row('t3', CAB, 'oz', 'Загрузить акцию на Ozon', 3),
  row('t4', CAB2, 'wb', 'Заказать КМ в Tекшер', 1),
  row('t5', CAB2, 'wb', 'Ответить на отзывы', 2, { done: true, done_at: '2026-12-16T05:00:00Z' }),
];
const tables = {
  spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
  cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }, { id: CAB2, name: 'SAAI', wb_token_set: true, user_id: ADMIN_ID }],
  board_tasks: TASKS, rnp_articles: [{ nm_id: 1, name: 'Укороченный костюм' }, { nm_id: 2, name: 'Костюм-рубашка' }],
};
(async () => {
  const srv = await serve(); const br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); const out = process.env.SHOTS || '/tmp';
  for (const [w, h, theme, tag] of [[1500, 900, 'ios', 'pc'], [1500, 900, 'neon', 'pc-dark'], [390, 844, 'ios', 'ph']]) {
    const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
    const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    await page.evaluate(() => showTab('board')); await page.waitForTimeout(900);
    assert.ok(await page.$eval('#tab-board', (e) => getComputedStyle(e).display !== 'none'), 'страница открыта ' + tag);
    // колонки: два кабинета и «Выполнено»
    assert.deepStrictEqual(await page.$$eval('#tab-board .bd-col .bd-ch b', (a) => a.map((e) => e.textContent)), ['Zevina 1', 'SAAI', 'Выполнено'], 'колонки ' + tag);
    // площадка WB: у Zevina 1 две карточки (Ozon скрыта), у SAAI одна, в «Выполнено» одна
    const cnt = await page.$$eval('#tab-board .bd-col', (a) => a.map((c) => c.querySelectorAll('.bd-c').length));
    assert.deepStrictEqual(cnt, [2, 1, 1], 'карточки по колонкам (WB) ' + tag);
    const c1 = await page.$eval('#tab-board .bd-c[data-id="t1"]', (e) => e.textContent.replace(/\s+/g, ' '));
    assert.ok(/1\/3/.test(c1), 'счётчик чек-листа: ' + c1); assert.ok(/создана 15 дек/.test(c1), 'дата создания: ' + c1); assert.ok(/Костюм/.test(c1), 'артикул');
    assert.strictEqual(await page.$$eval('#tab-board .bd-c[data-id="t1"] .bd-lb i.wb', (a) => a.length), 1, 'метка WB');
    // Ozon
    await page.click('#bd-mp [data-m="oz"]'); await page.waitForTimeout(100);
    assert.deepStrictEqual(await page.$$eval('#tab-board .bd-col', (a) => a.map((c) => c.querySelectorAll('.bd-c').length)), [1, 0, 0], 'Ozon ' + tag);
    await page.click('#bd-mp [data-m="all"]'); await page.waitForTimeout(100);
    assert.deepStrictEqual(await page.$$eval('#tab-board .bd-col', (a) => a.map((c) => c.querySelectorAll('.bd-c').length)), [3, 1, 1], 'Вместе ' + tag);
    await page.click('#bd-mp [data-m="wb"]'); await page.waitForTimeout(100);
    // добавить карточку внизу колонки Zevina 1
    const w0 = env.calls.filter((c) => c.kind === 'write').length;
    await page.click('#tab-board .bd-col[data-col="' + CAB + '"] .bd-ab'); await page.waitForTimeout(150);
    await page.fill('#bd-atx', 'Новая тестовая задача'); await page.fill('#bd-aar', 'Костюм-рубашка'); await page.fill('#bd-awh', 'Ольга');
    await page.click('[data-a="addok"]'); await page.waitForTimeout(80);
    assert.ok(/Новая тестовая задача/.test(await page.$eval('#tab-board .bd-col[data-col="' + CAB + '"]', (e) => e.textContent)), 'карточка появилась сразу ' + tag);
    await page.waitForTimeout(200);
    assert.ok(env.calls.filter((c) => c.kind === 'write' && c.table === 'board_tasks' && c.method === 'POST').length >= 1, 'запись в базу ушла');
    // кружок: отметить выполненной
    await page.click('#tab-board .bd-c[data-id="t2"] .bd-ck'); await page.waitForTimeout(100);
    assert.ok(await page.$('#tab-board .bd-col[data-col="done"] .bd-c[data-id="t2"]'), 'кружок переносит в «Выполнено» ' + tag);
    // окно карточки: чек-лист
    await page.click('#tab-board .bd-c[data-id="t1"] .bd-tt'); await page.waitForTimeout(150);
    assert.ok(await page.$('.bd-ov .bd-md'), 'окно открылось ' + tag);
    await page.fill('#bd-ni', 'Проверить слайды'); await page.press('#bd-ni', 'Enter'); await page.waitForTimeout(100);
    assert.strictEqual(await page.$$eval('.bd-ov .bd-ci', (a) => a.length), 4, 'пункт добавлен');
    await page.click('.bd-ov .bd-cb >> nth=1'); await page.waitForTimeout(100);
    assert.ok(/Чек-лист 2\/4/.test(await page.$eval('.bd-ov .bd-md h4', (e) => e.textContent)), 'счётчик в окне');
    await page.screenshot({ path: out + '/board-modal-' + tag + '.png' });
    await page.click('.bd-ov [data-q="cl"]'); await page.waitForTimeout(100);
    assert.ok(!(await page.$('.bd-ov')), 'окно закрылось');
    if (tag !== 'ph') {
      // перетаскивание: t1 в «Выполнено»
      await page.dragAndDrop('#tab-board .bd-c[data-id="t1"]', '#tab-board .bd-col[data-col="done"] .bd-ls'); await page.waitForTimeout(150);
      assert.ok(await page.$('#tab-board .bd-col[data-col="done"] .bd-c[data-id="t1"]'), 'перетащили в «Выполнено»');
      // и обратно в другой кабинет
      await page.dragAndDrop('#tab-board .bd-col[data-col="done"] .bd-c[data-id="t1"]', '#tab-board .bd-col[data-col="' + CAB2 + '"] .bd-ls'); await page.waitForTimeout(150);
      assert.ok(await page.$('#tab-board .bd-col[data-col="' + CAB2 + '"] .bd-c[data-id="t1"]'), 'вернули в работу в другой кабинет');
    }
    await page.screenshot({ path: out + '/board-' + tag + '.png' });
    assert.deepStrictEqual(errs, [], 'ошибок нет ' + tag);
    await env.page.context().close();
  }
  await br.close(); srv.close(); console.log('e2e «Задачи»: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
