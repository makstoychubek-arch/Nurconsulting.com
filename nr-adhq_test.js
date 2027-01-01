'use strict';
const assert = require('node:assert/strict'); const A = require('./nr-adhq.js');
const day = (n) => new Date(Date.UTC(2026, 11, 31) - n * 864e5).toISOString().slice(0, 10), L = day(0);
const rows = (id, n, o) => Array.from({ length: n }, (_, i) => ({ campaign_id: id, stat_date: day(i), spend: 1000, views: 5000, clicks: 200, atbs: 20, orders: 10, sum_price: 20000, data: { apps: [{ nms: [{ nmId: 1, orders: 6 }, { nmId: 2, orders: 4 }] }, { nms: [{ nmId: 1, orders: 0 }] }] }, ...(typeof o === 'function' ? o(i) : o) }));
const rec = A.reduce(rows(5, 14));
assert.deepEqual(rec['5'].d[L], [1000, 5000, 200, 20, 10, 20000]); assert.deepEqual(rec['5'].n, { 1: 84, 2: 56 }, 'заказы по артикулам складываются по всем приложениям');
// прибыль с заказа: (1000 − 200 − 50 − 10) × 96% − 8 × 55 = 270,4 на 10 заказов
const U = A.units([{ nm_id: 1, cost: 50, other: 5, orders: 10, sc: 10, rc: 2, tt: 1000, dl: 200, st: 50, pn: 10, taxPct: 4, stock: 30 }, { nm_id: 2, cost: 0, orders: 50, sc: 40, tt: 1, stock: 5 }, { nm_id: 3, cost: 9, orders: 2, sc: 1, tt: 1 }]);
assert.equal(U[1].k, 27); assert.equal(U[2].k, null); assert.equal(U[2].why, 'нет себест.'); assert.equal(U[3].why, 'мало продаж');
assert.equal(A.campK({ n: { 1: 9, 2: 1 } }, U).k, 27, 'себестоимость известна у 90% заказов: считаем'); assert.equal(A.campK({ n: { 1: 6, 2: 4 } }, U).k, null); assert.equal(A.campK(null, U, 1).k, 27, 'заказов ещё нет: берём главный товар');
assert.equal(A.profit(10, 100, 27, 4), 270 - 96); assert.equal(A.profit(1, 1, null, 4), null);
assert.ok(Math.abs(A.edge(200, 10, 20000, 0) - 10) < 1e-9, 'чек 2 000, с заказа 200: в плюсе до ДРР 10%');
// сигналы
const u = { k: 300, stock: 500, day: 10 }, base = { live: true, kind: 'cpm', bal: 50000 }, ids = (c, x) => A.flags({ ...base, ...c }, { rec: rec['5'], unit: u, k: 300, tax: 0, last: L, ...x }).map((f) => f.id);
assert.deepEqual(ids({}, {}), [], 'кампания в норме');
assert.deepEqual(ids({}, { k: 50 }), ['loss']); assert.deepEqual(ids({ bal: 400 }, {}), ['low']); assert.deepEqual(ids({ bal: 0 }, {}), ['empty']); assert.deepEqual(ids({ bal: undefined }, {}), [], 'баланс неизвестен: молчим');
assert.deepEqual(ids({}, { unit: { stock: 20, day: 10 } }), ['stock']); assert.deepEqual(ids({}, { unit: { stock: 0, day: 10 } }), ['nostock']);
assert.deepEqual(ids({}, { rec: A.reduce(rows(5, 14, { orders: 0, sum_price: 0 }))['5'] }), ['zero']);
assert.deepEqual(ids({}, { rec: A.reduce(rows(5, 14, (i) => (i < 3 ? { spend: 2500 } : {})))['5'] }), ['drr']);
assert.deepEqual(ids({}, { rec: A.reduce(rows(5, 14, (i) => (i < 2 ? { spend: 0, views: 0, orders: 0, sum_price: 0 } : {})))['5'] }), ['noshow']);
assert.deepEqual(ids({ live: false }, {}), ['up'], 'на паузе, а была в плюс'); assert.deepEqual(ids({ live: false }, { unit: { stock: 3, day: 1 } }), [], 'остатка нет: не предлагаем вернуть');
// у CPC ключами управлять нельзя: про ключи и «Полки» не пишем никогда
const hint = (c) => A.flags({ ...base, ...c }, { rec: rec['5'], unit: u, k: 1, tax: 0, last: L })[0].hint;
assert.ok(!/ключ|Полки/i.test(hint({ kind: 'cpc' }))); assert.match(hint({}), /ключи/); assert.match(hint({ unified: true }), /Полки/); assert.ok(!/Полки/.test(hint({ unified: true, shelves: true })));
// день, записанный до полуночи, не закрыт
assert.equal(A.closed([{ stat_date: '2026-12-31', updated_at: '2026-12-31T22:50:00Z' }, { stat_date: '2027-01-01', updated_at: '2027-01-01T01:08:00Z' }, { stat_date: '2027-01-02' }], '2027-01-02'), '2026-12-31');
// график
const g = A.chart([[day(1), [10, 0, 0, 0, 1, 100, -5]], [L, [30, 0, 0, 0, 2, 100, 15]]], 'p', day(1));
assert.match(g, /class="neg"/); assert.match(g, /aq-d now/); assert.match(g, /расход <i>40</); assert.ok(!/data-aqm="p"/.test(A.chart([[L, [1, 0, 0, 0, 0, 0, null]]], 'p', L)), 'прибыль неизвестна: вкладки нет');
assert.equal((A.spark(rec['5'], L).match(/<rect/g) || []).length, 14);
console.log('nr-adhq_test: ok');
