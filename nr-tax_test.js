/* Налог по датам, от «К выводу». Запуск: node nr-tax_test.js */
const assert = require('assert'), T = require('./nr-tax.js'), F = require('./nr-fin.js'), R = require('./nr-finrep.js');
const r = T.rule({ taxOn: true, taxPct: 0.25, taxFrom: '2027-01-01', taxTo: '2027-08-31' });
assert.deepStrictEqual(['2026-12-31', '2027-01-01', '2027-08-31', '2027-09-01'].map((d) => T.at(r, d)), [0, 0.25, 0.25, 0]);
assert.strictEqual(T.rule({ taxOn: false, taxPct: 5 }), null); assert.strictEqual(T.at(null, '2027-01-01'), 0); assert.strictEqual(T.at(2, '2020-01-01'), 2);
assert.strictEqual(T.any(r, '2026-12-01', '2026-12-31'), false); assert.strictEqual(T.any(r, '2026-12-05', '2027-01-01'), true); assert.strictEqual(T.any(r, '2027-09-01', '2027-09-30'), false);
assert.strictEqual(T.avg(r, '2026-12-31', '2027-01-01'), 0.125);
// WB: 31 декабря без налога, 1 января 0,25% от вывода; реклама недели в минус уменьшает налог
const tot = [{ d: '2026-12-31', realization: 1000, to_transfer: 900, delivery: 100 }, { d: '2027-01-01', realization: 1000, to_transfer: 900, delivery: 100 }, { d: '2027-01-03', to_transfer: 0, deduction: 400 }];
const w = F.calcWb(tot, [], 0, r); assert.ok(Math.abs(w.tax - (800 - 400) * 0.0025) < 1e-9); assert.ok(Math.abs(w.net - (1600 - 400 - w.tax)) < 1e-9);
const o = F.calcOz([{ date: '2027-01-01', realization: 1000, to_transfer: 800, delivery_sum: 100, ad_charged: 100 }, { date: '2027-09-01', realization: 1000, to_transfer: 800 }], 0, r); assert.ok(Math.abs(o.tax - 1.5) < 1e-9);
// Готовые дни: у строки Ozon своей даты нет, берём дату дня
const dd = F.fromDaily([{ d: '2026-12-31', wb: { tot: tot[0], adv: 0 }, oz: { realization: 100, to_transfer: 100 }, cost_wb: 0, cost_oz: 0 }, { d: '2027-01-01', wb: { tot: tot[1], adv: 0 }, oz: { realization: 100, to_transfer: 100 }, cost_wb: 0, cost_oz: 0 }], '2026-12-31', '2027-01-01', r, {});
assert.ok(Math.abs(dd.wb.tax - 2) < 1e-9 && Math.abs(dd.oz.tax - 0.25) < 1e-9);
// Финансовый отчёт: недели режутся по месяцам, ставка по дате недели
const wk = (a, b) => ({ a, b, v: [1000, 1000, 900, 100, 0, 0, 0, 0, 0, 0, 0] }), c = R._columns({ w: [wk('2026-12-28', '2026-12-31'), wk('2027-01-01', '2027-01-03')], d: [] }, 'w', 'all', r);
assert.deepStrictEqual(c.map((x) => x.tax), [0, 2]);
console.log('nr-tax: ok');
