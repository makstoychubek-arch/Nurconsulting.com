const assert = require('assert');
const F = require('./nr-frozen.js');
const rows = [
  { nm_id: 1, qty: 136, frozen: 115600, has_cost: true, bucket: '30', days_idle: 40 },
  { nm_id: 2, qty: 10, frozen: 20000, has_cost: true, bucket: '90+', days_idle: 120 },
  { nm_id: 3, qty: 5, frozen: 0, has_cost: false, bucket: '60', days_idle: 70 },
  { nm_id: 4, qty: 999, frozen: 9e6, has_cost: true, bucket: 'ok', days_idle: 3 },
  { nm_id: 5, qty: 7, frozen: 7000, has_cost: true, bucket: '90+', days_idle: null },
];
const b = F.buckets(rows);
assert.strictEqual(b.total, 142600, 'ok-артикулы не считаются замороженными');
assert.strictEqual(b.by['90+'].n, 2); assert.strictEqual(b.by['30'].sum, 115600); assert.strictEqual(b.nocost, 1); assert.strictEqual(b.qty, 158);
assert.deepStrictEqual(F.visible(rows, 'all', 'frozen').map((r) => r.nm_id), [1, 2, 5, 3]);
assert.deepStrictEqual(F.visible(rows, 'all', 'idle').map((r) => r.nm_id), [5, 2, 3, 1], 'без продаж вообще сверху');
assert.deepStrictEqual(F.visible(rows, '90+', 'frozen').map((r) => r.nm_id), [2, 5]);
assert.strictEqual(F.reco(rows[2]), 'Укажите себестоимость'); assert.strictEqual(F.reco(rows[1]), 'Скидка или вывоз'); assert.strictEqual(F.reco(rows[3]), '');
console.log('nr-frozen: все проверки прошли');
