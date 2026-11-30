// Раздачи карточками: формулы калькулятора как в листе, строки по графику (занятые не удаляются), даты.
const assert = require('assert');
const G = require('./giveaway-sets.js');

// Калькулятор: «Пижама 3в1 шоколадный» из листа (E 3500, F 12%, H 25%, J 130, L 100%, Q 290)
const r = G.calcRow({ price: 3500, spp: 0.12, comm: 0.25, logi: 130, tax: 0, cb: 1, qty: 290 });
assert.strictEqual(r.G, 3080); assert.strictEqual(r.I, 875); assert.strictEqual(r.M, 3080); assert.strictEqual(r.N, 2495);
assert.strictEqual(r.O, 723550); assert.strictEqual(r.P, -585); assert.strictEqual(r.R, -169650); assert.strictEqual(r.S, 3080); assert.strictEqual(r.T, 893200);
const r2 = G.calcRow({ price: 1700, spp: 0.12, comm: 0.25, logi: 100, tax: 0, cb: 1, qty: 460 });
assert.strictEqual(r2.N, 1175); assert.strictEqual(r2.O, 540500); assert.strictEqual(r2.R, -147660); assert.strictEqual(r2.T, 688160);
const line = G.calcLineFor({ nm_id: 1, name: 'X', price: 1700, cost: 380, logi: 100 });
assert.strictEqual(line.comm, 0.25); assert.strictEqual(line.spp, 0.12); assert.strictEqual(line.cb, 1);

// Даты
assert.strictEqual(G.addDays('30.11.2026', 2), '02.12.2026'); assert.strictEqual(G.addDays('31.12.2026', 1), '01.01.2027');
assert.strictEqual(G.parseRu('1.2.2026').getUTCMonth(), 1); assert.strictEqual(G.parseRu('мусор'), null);

// Строки по графику
const set = { schedule: { blocks: [{ name: 'Пижама 2в1 шоколадный', key: 'пижама женская с шортами', counts: { '30.11.2026': 3, '01.12.2026': 2 } }] } };
let rows = [];
let d = G.rowsDiff(set, rows);
assert.strictEqual(d.addTotal, 5); assert.strictEqual(d.removeTotal, 0);
assert.strictEqual(d.add.find((x) => x.date === '30.11.2026').n, 3); assert.strictEqual(d.add[0].keyword, 'пижама женская с шортами');
// строки появились, одну заняли
rows = [1, 2, 3].map((i) => ({ id: 'a' + i, pos: i, data: { model: 'Пижама 2в1 шоколадный', order_date: '30.11.2026', tg_link: i === 1 ? '@busy' : '' } }));
d = G.rowsDiff(set, rows); assert.strictEqual(d.addTotal, 2); // осталась только 01.12
// график уменьшили до 1: убираем свободные (2), занятая остаётся
set.schedule.blocks[0].counts['30.11.2026'] = 1;
d = G.rowsDiff(set, rows); assert.strictEqual(d.removeTotal, 2); assert.strictEqual(d.remove[0].ids.indexOf('a1'), -1, 'занятая строка не удаляется');
// до нуля: занятая не удаляется, остаётся в blocked
set.schedule.blocks[0].counts['30.11.2026'] = 0;
d = G.rowsDiff(set, rows); assert.strictEqual(d.removeTotal, 2); assert.strictEqual(d.blockedTotal, 1);
// ручные строки вне графика не трогаем
d = G.rowsDiff(set, rows.concat([{ id: 'z', pos: 9, data: { model: 'Другое', order_date: '05.12.2026', tg_link: '' } }])); assert.strictEqual(d.removeTotal, 2);
// итоги дня
assert.deepStrictEqual(G.dayTotals({ schedule: { blocks: [{ counts: { 'a': 2 } }, { counts: { 'a': 3, 'b': 1 } }] } }, ['a', 'b', 'c']), [5, 1, 0]);
assert.strictEqual(G.COLS.length, 26); assert.strictEqual(G.COLS[24].k, 'status');
console.log('giveaway_sets_test: ok');
