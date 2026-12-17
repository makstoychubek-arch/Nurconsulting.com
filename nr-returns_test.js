// Логистика → Возвраты: % возврата, сортировка по сумме, итоги (чистая функция returnsCalc).
const assert = require('assert');
const w = { document: { readyState: 'complete', getElementById: () => null, addEventListener() {} } };
w.window = w; global.window = w;
require('./nr-returns.js');
const { returnsCalc } = w.NrReturns;
const c = returnsCalc([
    { label: 'А', orders: 50, sales: 90, returns: 10, cancels: 2, refunded: -5000 },
    { label: 'Б', orders: 20, sales: 20, returns: 20, cancels: 0, refunded: -9000 },
    { label: 'В', orders: 5, sales: 5, returns: 0, cancels: 0, refunded: 0 },
]);
assert.strictEqual(c.list.length, 2, 'без возвратов и отказов строки нет');
assert.strictEqual(c.list[0].label, 'Б', 'сначала где больше вернули денег');
assert.strictEqual(c.list[0].pct, 50);
assert.strictEqual(c.returns, 30);
assert.strictEqual(Math.round(c.pct * 10) / 10, Math.round(30 / 145 * 1000) / 10);
assert.strictEqual(c.refunded, 14000);
assert.strictEqual(returnsCalc([]).pct, null);
console.log('nr-returns_test: ok');
