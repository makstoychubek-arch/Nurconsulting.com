/** «Задачи»: доска как в Trello: колонки, карточки, перенос, быстрое добавление, модалка, фильтры, откат при ошибке. node e2e/nr-tasks.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const COLS = [{ id: 'c1', cabinet_id: CAB, title: 'Новые', pos: 1024, is_done: false }, { id: 'c2', cabinet_id: CAB, title: 'В работе', pos: 2048, is_done: false }, { id: 'c3', cabinet_id: CAB, title: 'На проверке', pos: 3072, is_done: false }, { id: 'c4', cabinet_id: CAB, title: 'Готово', pos: 4096, is_done: true }];
const mk = (id, col, pos, o) => Object.assign({ id, cabinet_id: CAB, column_id: col, title: id, description: '', pos, due: null, label_ids: [], member_ids: [], checklists: [], platform: 'wb', source: 'manual', auto_type: null, art: '', detail: '', loss_amount: 0, resolved_at: null }, o || {});
const CARDS = [
  mk('k1', 'c1', 1024, { title: 'Упал выкуп: кимоно', source: 'auto', auto_type: 'buyout', art: 'KIM-1', detail: 'Выкуп 61% против 72%', loss_amount: 16500, due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) }),
  mk('k2', 'c1', 2048, { title: 'ДРР выше лимита: свитер', source: 'auto', auto_type: 'drr', loss_amount: 5000, due: '2020-01-01' }),
  mk('k3', 'c2', 1024, { title: 'Заказать бирки', label_ids: [2], member_ids: ['m@x.kg'], platform: null, description: 'до пятницы', checklists: [{ id: 'l1', title: 'Шаги', items: [{ id: 'i1', t: 'Позвонить', d: true }, { id: 'i2', t: 'Оплатить', d: false }] }] }),
  mk('k4', 'c3', 1024, { title: 'Ozon карточка', platform: 'ozon' }),
];
const tables = { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], task_columns: COLS, task_cards: CARDS, task_comments: [] };
(async () => {
  const srv = await serve(); const br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); const out = process.env.SHOTS || '/tmp';
  const html = await (await fetch('http://127.0.0.1:' + srv.address().port + '/dashboard.html')).text();
  assert.ok(/id="gg-view-tasks"[^>]*>\s*<div class="tkb"><div class="tkb-bar st">/.test(html), 'каркас в статичной разметке'); assert.strictEqual((html.match(/<section class="tkb-col"><header class="tkb-ch"><i class="nrs"/g) || []).length, 4, 'четыре колонки-каркаса');
  for (const [w, h, theme, tag] of [[1500, 900, 'ios', 'pc'], [1500, 900, 'neon', 'pc-dark'], [390, 844, 'ios', 'ph']]) {
    const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true, task_board_sync: 0, leak_scan: 0, task_members: [{ email: 'm@x.kg', name: 'Марат' }] }, functions: { 'wb-proxy': async () => ({}) } });
    const { page, calls } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
    await page.evaluate(() => showTab('goods-groups')); await page.waitForTimeout(800);
    await page.evaluate(() => setGoodsView('tasks')); await page.waitForTimeout(1300);
    const q = (s) => page.$$eval(s, (a) => a.length);
    assert.strictEqual(await q('#gg-view-tasks .tkb-col[data-col]'), 4, 'четыре колонки ' + tag);
    assert.strictEqual(await q('#gg-view-tasks .tkb-card'), 4, 'четыре карточки');
    assert.strictEqual(await q('#gg-view-tasks table'), 0, 'таблицы нет'); assert.strictEqual(await q('#gg-view-tasks .fz-c'), 0, 'плашек-счётчиков нет');
    assert.ok(/21 500 сом/.test(await page.$eval('.tkb-col[data-col="c1"] .tkb-ch', (e) => e.textContent)), 'сумма потерь в «Новые»');
    assert.ok(/Потери: 16 500 сом/.test(await page.$eval('.tkb-card[data-id="k1"]', (e) => e.textContent)), 'потери на авто-карточке');
    assert.strictEqual(await q('.tkb-card[data-id="k2"] .tkb-due.late'), 1, 'просроченный срок красный');
    assert.strictEqual(await q('.tkb-card[data-id="k3"] .tkb-av'), 1, 'аватар участника');
    assert.ok(/1\/2/.test(await page.$eval('.tkb-card[data-id="k3"]', (e) => e.textContent)), 'счётчик чек-листа');
    assert.strictEqual(await q('#gg-view-tasks .gg-view-btn'), 0, 'вкладки «Задачи» нет');
    const frame = await page.$eval('.tkb-board', (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; });
    // быстрое добавление: Enter
    await page.click('[data-add="c2"]'); await page.keyboard.type('Новая карточка'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    assert.strictEqual(await page.$$eval('.tkb-col[data-col="c2"] .tkb-card', (a) => a.length), 2, 'карточка сразу в списке');
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    assert.ok(calls.some((c) => c.kind === 'write' && c.table === 'task_cards' && c.method === 'POST'), 'запись в базу ушла');
    await page.evaluate(() => { document.querySelector('.tkb-board').scrollLeft = 0; }); await page.waitForTimeout(100);
    // перенос мышью k1 → «Готово»
    const b1 = await (await page.$('.tkb-card[data-id="k1"]')).boundingBox(); const dst = await (await page.$(w > 800 ? '.tkb-col[data-col="c4"] .tkb-list' : '.tkb-col[data-col="c1"] .tkb-list')).boundingBox(); if (w <= 800) dst.y += 160;
    await page.mouse.move(b1.x + 20, b1.y + 20); await page.mouse.down(); await page.mouse.move(b1.x + 60, b1.y + 40, { steps: 3 }); await page.mouse.move(dst.x + 40, w > 800 ? h - 90 : dst.y + 20, { steps: 8 }); // на пустом месте далеко под короткой колонкой
    assert.strictEqual(await q('.tkb-ghost'), 1, 'призрак при перетаскивании ' + tag); assert.strictEqual(await q('.tkb-ph'), 1, 'заглушка места');
    await page.mouse.up(); await page.waitForTimeout(150);
    if (w > 800) { assert.strictEqual(await page.$$eval('.tkb-col[data-col="c4"] .tkb-card', (a) => a.length), 1, 'k1 в «Готово»'); assert.ok(calls.some((c) => c.kind === 'write' && c.method === 'PATCH'), 'сохранение переноса');
      const cache = JSON.parse(await page.evaluate((c) => localStorage.getItem('nr_tkb_v1_' + c), CAB)); assert.strictEqual(cache.cards.find((x) => x.id === 'k1').column_id, 'c4', 'порядок в кэше (F5)'); }
    // доска двигается за пустое место
    if (tag === 'pc') {
      await page.setViewportSize({ width: 1100, height: h }); await page.waitForTimeout(200); const bd = await (await page.$('.tkb-board')).boundingBox();
      await page.mouse.move(bd.x + 500, h - 90); await page.mouse.down(); await page.mouse.move(bd.x + 300, h - 90, { steps: 6 }); await page.mouse.up();
      assert.ok(await page.$eval('.tkb-board', (e) => e.scrollLeft) > 100, 'доска едет за мышью'); assert.strictEqual(await q('.tkb-ghost'), 0, 'карточка не прилипла');
      await page.setViewportSize({ width: w, height: h }); await page.$eval('.tkb-board', (e) => { e.scrollLeft = 0; }); await page.waitForTimeout(200);
    }
    // перетаскивание колонки
    if (w > 800) {
      const h3 = await (await page.$('.tkb-col[data-col="c3"] .tkb-cn')).boundingBox(); const h1 = await (await page.$('.tkb-col[data-col="c1"] .tkb-ch')).boundingBox();
      await page.mouse.move(h3.x + 5, h3.y + 5); await page.mouse.down(); await page.mouse.move(h3.x - 40, h3.y + 6, { steps: 4 }); await page.mouse.move(h1.x + 10, h3.y + 6, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(150);
      assert.deepStrictEqual(await page.$$eval('.tkb-col[data-col] .tkb-cn', (a) => a.map((e) => e.textContent)), ['На проверке', 'Новые', 'В работе', 'Готово'], 'колонка перенесена');
    }
    // «Готово» удалить нельзя, остальные колонки можно и удалить, и переименовать
    const menu = async (c) => { await page.$eval('.tkb-col[data-col="' + c + '"]', (e) => { e.parentNode.scrollLeft = e.offsetLeft - e.parentNode.offsetLeft - 20; }); await page.click('[data-cmenu="' + c + '"]'); await page.waitForTimeout(80); const t = await page.$$eval('.tkb-pop button', (a) => a.map((e) => e.textContent)); await page.mouse.click(w - 5, h - 5); await page.waitForTimeout(80); return t; };
    assert.deepStrictEqual(await menu('c4'), ['Переименовать'], '«Готово» без удаления'); assert.deepStrictEqual(await menu('c2'), ['Переименовать', 'Удалить колонку'], '«В работе» удаляется'); assert.deepStrictEqual(await menu('c3'), ['Переименовать', 'Удалить колонку'], '«На проверке» удаляется');
    await page.evaluate(() => { document.querySelector('.tkb-board').scrollLeft = 0; });
    // модалка: источник, метки, чек-лист, комментарий, Esc/× закрывают
    await page.click('.tkb-card[data-id="k3"]'); await page.waitForTimeout(250);
    assert.ok(await page.$('#tkb-ov'), 'модалка открыта');
    const blur = await page.$eval('#tkb-ov', (e) => getComputedStyle(e).backdropFilter || getComputedStyle(e).webkitBackdropFilter); assert.ok(/blur\(8px\)/.test(blur), 'фон размыт: ' + blur);
    const glass = await page.$eval('#tkb-ov .tkb-md', (e) => getComputedStyle(e).backdropFilter); assert.ok(/blur/.test(glass), 'окно стеклянное');
    await page.click('#tkb-ov [data-lb="1"]'); assert.strictEqual(await q('.tkb-card[data-id="k3"] .tkb-lb'), 2, 'метка добавлена сразу');
    await page.fill('#tkb-ov [data-ci="l1"]', 'Проверить'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
    assert.strictEqual(await q('#tkb-ov .tkb-it'), 3, 'пункт чек-листа'); await page.click('#tkb-ov [data-it="i2"]'); await page.waitForTimeout(80);
    assert.ok(/2\/3/.test(await page.$eval('#tkb-ov .tkb-clh', (e) => e.textContent)), 'прогресс 2/3');
    await page.fill('#tkb-ov [data-cm]', 'Готово, жду'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
    assert.ok(/Готово, жду/.test(await page.$eval('#tkb-ov .tkb-cms', (e) => e.textContent)), 'комментарий');
    await page.fill('#tkb-ov [data-title]', 'Заказать бирки срочно'); await page.click('#tkb-ov .tkb-mb'); await page.waitForTimeout(100);
    assert.ok(/срочно/.test(await page.$eval('.tkb-card[data-id="k3"] .tkb-ct', (e) => e.textContent)), 'название сохранено');
    await page.screenshot({ path: out + '/tasks-modal-' + tag + '.png' });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); assert.ok(!(await page.$('#tkb-ov')), 'модалка закрыта');
    // авто-карточка: блок «Источник»
    await page.click('.tkb-card[data-id="k2"]'); await page.waitForTimeout(150); assert.ok(/ДРР/.test(await page.$eval('#tkb-ov .tkb-src', (e) => e.textContent)), 'источник'); await page.click('#tkb-ov .tkb-close');
    // фильтры
    await page.fill('.tkb-q', 'бирки'); await page.waitForTimeout(100); assert.strictEqual(await q('.tkb-card'), 1, 'поиск'); await page.fill('.tkb-q', '');

    await page.selectOption('.tkb-fs[data-f="d"]', 'late'); assert.strictEqual(await q('.tkb-card'), 1, 'просрочено'); await page.selectOption('.tkb-fs[data-f="d"]', '');
    // площадка: Ozon прячет WB-карточки, ручные остаются
    await page.evaluate(() => window.NrMp && window.NrMp.set && window.NrMp.set('ozon')); await page.waitForTimeout(150);
    const oz = await q('.tkb-card'); await page.evaluate(() => window.NrMp && window.NrMp.set && window.NrMp.set('all')); await page.waitForTimeout(100);
    // откат при ошибке записи
    await page.route(/task_cards/, (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 500, json: { message: 'boom' } }) : r.fallback()));
    await page.click('.tkb-card[data-id="k4"]'); await page.waitForTimeout(150); await page.fill('#tkb-ov [data-desc]', 'x'); await page.click('#tkb-ov .tkb-mh'); await page.waitForTimeout(500);
    const dsc = await page.$eval('#tkb-ov [data-desc]', (e) => e.value); assert.strictEqual(dsc, '', 'описание откатилось');
    await page.click('#tkb-ov .tkb-close'); await page.unroute(/task_cards/);
    assert.ok(Math.abs((await page.$eval('.tkb-board', (e) => e.getBoundingClientRect().top)) - frame[0]) < 2, 'каркас не прыгает');
    await page.screenshot({ path: out + '/tasks-' + tag + '.png' });
    if (tag === 'pc') { await page.click('#gg-view-tasks .fz-q'); assert.ok(/Доска/.test(await page.$eval('.gpl-md', (e) => e.textContent)), '«?»'); await page.click('.gpl-x'); }
    assert.deepStrictEqual(errs, [], 'ошибок нет ' + tag + ' ' + errs.join('|'));
    await env.page.context().close();
  }
  await br.close(); srv.close(); console.log('e2e «Задачи (доска)»: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
