// Юнит-экономика на 1 выкупленную: логистика по габаритам и итог (node nr-unit_test.js)
const assert = require('assert'), U = require('./nr-unit.js');
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, (m || '') + ' ' + a + ' ≠ ' + b);
const art = (o) => Object.assign({ nm_id: 1, cost_price: 700, dim_l_cm: 40, dim_w_cm: 30, dim_h_cm: 3 }, o);
assert.strictEqual(U.litres(art()), 3.6); assert.strictEqual(U.litres({ dim_l_cm: 40 }), null);
near(U.weight(3.6), 1 + 2.6 * 14 / 46); near(U.weight(0.3), 26 / 46); near(U.weight(1), 32 / 46);
// 100 выкупов, 10 возвратов, 140 отказов: 240 доставок по 180 и 150 обратных по 50
const a = art({ agg: { n: 100, r: 10, cc: 140, ss: 280000, real: 250000, tt: 171000, dl: 240 * 180 + 150 * 50, ls: 240 * 180, lc: 240, st: 1800, pn: 0, ad: 18000 } });
const c = U.calib([a]); near(c.base * U.weight(3.6), 180, 'доставка 3,6 л'); near(c.back, 50);
const u = U.unit(a, c, 2), d = U.close(u, 'dims');
near(u.price, 2800); near(u.comm, 2800 - 1900); near(u.stor, 20); near(u.ads, 200); near(u.tax, 0.02 * (171000 - a.agg.dl - 1800 - 18000) / 90); near(u.out, 240 / 90);
near(u.logD, u.logF, 'на одном артикуле расчёт по габаритам равен отчёту'); near(d.profit * 90, 171000 - a.agg.dl - 1800 - 18000 - u.tax * 90 - 700 * 90, 'сумма по штукам равна прибыли РНП');
near(d.price, d.sum + d.profit);
// вдвое больший литраж дороже ровно по тарифу; без выкупов считается прикидка от текущей цены
const big = art({ dim_h_cm: 6, agg: null, price: 3000 }), g = U.unit(big, c, 0); assert.strictEqual(g.guess, true); near(g.one, 180 * U.weight(7.2) / U.weight(3.6)); assert.ok(g.logD > u.logD); near(g.comm, 3000 * 900 / 2800);
assert.strictEqual(U.unit(art({ agg: null, price: 0 }), c, 0), null, 'нет ни цены, ни выкупов: не показываем');
const nod = U.close(U.unit(art({ dim_h_cm: null, agg: a.agg }), c, 0), 'dims'); near(nod.log, u.logF, 'нет габаритов: логистика из отчёта');
const m = U.mean([d, U.close(g, 'dims')]); near(m.price, 2800, 'прикидки в среднее не идут'); assert.strictEqual(m.net, 90);
console.log('nr-unit_test: ok');
