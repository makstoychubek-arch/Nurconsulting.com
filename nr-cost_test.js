/* node nr-cost_test.js */
const a = require('assert'), C = require('./nr-cost.js');
const it = [{ nm_id: 1, cost_price: 1300 }, { nm_id: 2, cost_price: 1300 }, { nm_id: 3, cost_price: null }];
a.deepStrictEqual(C.diff(it, {}), {}); a.deepStrictEqual(C.diff(it, { 1: '1 350,5', 2: '1300', 3: '' }), { 1350.5: [1] }, 'пишем только изменённое'); a.deepStrictEqual(C.diff(it, { 1: '900', 3: '900' }), { 900: [1, 3] }); a.deepStrictEqual(C.diff(it, { 1: '' }), { 0: [1] });
a.strictEqual(C.ring(it.slice(0, 2)), '1300'); a.strictEqual(C.ring(it), '?–1300'); a.strictEqual(C.ring([it[2]]), ''); a.strictEqual(C.ring([it[0], { cost_price: 900 }]), '900–1300'); a.strictEqual(C.val('-5'), 0); a.strictEqual(C.val('абв'), 0);
console.log('nr-cost: все проверки прошли');
