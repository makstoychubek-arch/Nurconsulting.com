/** «Задачи» (доска): счётчик чек-листа, фильтр площадки, колонки, порядок и перенос карточек. node nr-board_test.js */
const assert = require('assert');
const B = require('./nr-board.js');

assert.deepStrictEqual(B.progress([{ t: 'a', d: true }, { t: 'b', d: false }, { t: 'c', d: true }]), { d: 2, n: 3 });
assert.deepStrictEqual(B.progress(null), { d: 0, n: 0 });

const cabs = [{ id: 'c1', name: 'Zevina 1' }, { id: 'c2', name: 'SAAI' }];
const T = (id, cab, mp, pos, done, extra) => Object.assign({ id, cabinet_id: cab, mp, title: id, article: '', assignee: '', items: [], done: !!done, pos, created_at: '2026-12-1' + pos + 'T00:00:00Z', done_at: done ? '2026-12-1' + pos + 'T10:00:00Z' : null }, extra || {});
const tasks = [T('a', 'c1', 'wb', 1), T('b', 'c1', 'wb', 2), T('c', 'c1', 'oz', 3), T('d', 'c2', 'wb', 1), T('e', 'c2', 'wb', 2, true), T('f', 'c1', 'oz', 4, true)];

assert.strictEqual(B.visible(tasks, 'all').length, 6);
assert.strictEqual(B.visible(tasks, 'oz').length, 2);

let cols = B.columns(cabs, tasks, 'wb');
assert.deepStrictEqual(cols.map((c) => c.id), ['c1', 'c2', 'done'], 'колонки: кабинеты и «Выполнено» последней');
assert.deepStrictEqual(cols[0].list.map((t) => t.id), ['a', 'b'], 'только WB и невыполненные, по порядку');
assert.deepStrictEqual(cols[2].list.map((t) => t.id), ['e'], 'выполненные в своей колонке');
cols = B.columns(cabs, tasks, 'all');
assert.deepStrictEqual(cols[2].list.map((t) => t.id), ['f', 'e'], 'выполненные: свежие сверху');

// перенос в «Выполнено»
let p = B.dropPatch(tasks, tasks[0], 'done', null, '2026-12-17T00:00:00Z');
assert.deepStrictEqual(p, { done: true, done_at: '2026-12-17T00:00:00Z' });
// в конец другого кабинета
p = B.dropPatch(tasks, tasks[0], 'c2', null);
assert.strictEqual(p.cabinet_id, 'c2'); assert.strictEqual(p.done, false); assert.strictEqual(p.pos, 2, 'после последней открытой (d=1, выполненная e не считается)');
// перед карточкой: между соседями
p = B.dropPatch(tasks, tasks[2], 'c1', 'b'); assert.strictEqual(p.pos, 1.5, 'между a (1) и b (2)');
// в начало
p = B.dropPatch(tasks, tasks[2], 'c1', 'a'); assert.strictEqual(p.pos, 0, 'перед первой');
// из «Выполнено» обратно в кабинет
p = B.dropPatch(tasks, tasks[4], 'c1', null); assert.strictEqual(p.done, false); assert.strictEqual(p.done_at, null); assert.strictEqual(p.cabinet_id, 'c1');
// в пустой кабинет
p = B.dropPatch(tasks, tasks[0], 'cX', null); assert.strictEqual(p.pos, 1);
assert.strictEqual(B.nextPos(tasks, 'c1'), 4);
assert.strictEqual(B.nextPos(tasks, 'cZ'), 1);
console.log('nr-board_test: ok');
