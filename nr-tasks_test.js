const assert = require('assert');
const T = require('./nr-tasks.js');
const rows = [
  { id: 'a', kind: 'buyout', status: 'new', loss: 16500, due: '2026-12-10' },
  { id: 'b', kind: 'drr', status: 'work', loss: 5000, due: '2026-12-30' },
  { id: 'c', kind: 'stock', status: 'done', loss: 9000, metric: 3, metric_after: 12 },
  { id: 'd', kind: 'penalty', status: 'new', loss: 300, due: '2026-12-20' },
];
const s = T.summary(rows, '2026-12-16');
assert.strictEqual(s.open, 3); assert.strictEqual(s.loss, 21800); assert.strictEqual(s.late, 1); assert.strictEqual(s.done, 1); assert.strictEqual(s.byKind.buyout, 1);
assert.deepStrictEqual(T.visible(rows, 'open').map((r) => r.id), ['a', 'b', 'd'], 'дорогие сверху, без готовых');
assert.deepStrictEqual(T.visible(rows, 'done').map((r) => r.id), ['c']);
assert.deepStrictEqual(['new', 'work', 'done'].map(T.nextStatus), ['work', 'done', 'new']);
assert.ok(/Стало лучше: 3 → 12/.test(T.followUp(rows[2])), 'остаток вырос = лучше');
assert.strictEqual(T.followUp(rows[0]), '');
assert.ok(/Не изменилось/.test(T.followUp({ status: 'done', kind: 'drr', metric: 20, metric_after: 30 })), 'ДРР вырос = хуже');
console.log('nr-tasks: все проверки прошли');
