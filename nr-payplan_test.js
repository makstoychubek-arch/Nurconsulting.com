/* node nr-payplan_test.js */
const a = require('assert'), P = require('./nr-payplan.js'), T = require('./nr-term.js');
const rows = [{ d: '2027-02-01', mp: 'wb', amount: 50, ad: 5, profit: 9 }, { d: '2027-01-15', mp: 'oz', amount: 200, ad: 0, profit: 0 }, { d: '2027-01-04', mp: 'wb', amount: 100, ad: 10, profit: 30 }, { d: '2027-01-11', mp: 'wb', amount: 80, ad: 11, profit: 20 }];
let m = P.build(rows, { 'wb|2027-01-04': { v: 120 }, 'oz|2027-01-15': { v: 190, about: true } }, '2027-01-05');
a.deepStrictEqual(m.map((x) => [x.name, x.sum, x.ad, x.profit, x.rows.length]), [['Январь', 380, 21, 50, 3], ['Февраль', 50, 5, 9, 1]]);
a.deepStrictEqual(m[0].rows.map((r) => [r.d, r.v, r.plan, r.past, r.next]), [['2027-01-04', 120, 100, true, false], ['2027-01-11', null, 80, false, true], ['2027-01-15', 190, 200, false, true]]);
a.strictEqual(P.first(m), '2027-01'); a.strictEqual(P.first(P.build(rows, {}, '2027-01-20')), '2027-02'); a.strictEqual(P.first(P.build(rows, {}, '2028-01-01')), '2027-02'); a.strictEqual(P.first([]), '');
a.strictEqual(P.mln(7430000), '7,43');
// прошедшая выплата знает свою неделю или половину месяца; чужая дата не подставляется
const p = P.pastDates(rows.concat({ d: '2027-01-12', mp: 'oz', amount: 1 }), '2027-01-31', T.payDates);
a.deepStrictEqual(p.map((x) => [x.mp, x.d, x.p.b]).sort(), [['oz', '2027-01-15', '2026-12-31'], ['wb', '2027-01-04', '2026-12-27'], ['wb', '2027-01-11', '2027-01-03']]);
console.log('nr-payplan: все проверки прошли');
