const assert = require('assert');
const L = require('./nr-leaks.js');
// calc: доля = сумма / реализация, сдвиг в п.п., красный при росте выше порога
const cur = { real: 1000, comm: 200, logi: 120, pen: 10, other: 30, ad: 50 }, prev = { real: 2000, comm: 400, logi: 180, pen: 40, other: 60, ad: 100 };
const r = L.calc(cur, prev, 2), by = (k) => r.find((x) => x.k === k);
assert.strictEqual(by('comm').dpp, 0); assert.strictEqual(by('comm').lvl, '');
assert.ok(Math.abs(by('logi').dpp - 3) < 1e-9); assert.strictEqual(by('logi').lvl, 'r');
assert.ok(Math.abs(by('pen').dpp - (-1)) < 1e-9); assert.strictEqual(by('pen').lvl, '');
assert.strictEqual(L.calc(cur, prev, 3).find((x) => x.k === 'logi').lvl, '', 'ровно на пороге не красный');
assert.strictEqual(L.calc(cur, { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0 }, 2)[0].lvl, '', 'нет прошлого периода: не красим');
assert.strictEqual(L.calc({ real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0 }, prev, 2)[1].pct, 0, 'нулевая выручка без деления на 0');
// прошлый период: столько же дней перед выбранным
assert.deepStrictEqual(L.prevRange('2026-12-01', '2026-12-14'), ['2026-11-17', '2026-11-30']);
assert.deepStrictEqual(L.prevRange('2026-03-01', '2026-03-01'), ['2026-02-28', '2026-02-28']);
// топ роста: только положительный рост, по убыванию, не больше лимита
const t = L.topGrowth({ 1: 100, 2: 50, 3: 10 }, { 1: 40, 2: 60, 4: 30 }, 10);
assert.deepStrictEqual(t.map((x) => [x.nm, x.grow]), [['1', 60], ['3', 10]]);
assert.strictEqual(L.topGrowth({ 1: 5, 2: 4, 3: 3 }, {}, 2).length, 2);
// pick: Вместе складывает площадки, одна площадка только своя
const d = { wb: { real: 100, comm: 10, logi: 5, pen: 1, other: 2, ad: 3 }, oz: { real: 50, comm: 5, logi: 2, pen: 0, other: 1, ad: 1 } };
assert.strictEqual(L.pick(d, 'all').real, 150); assert.strictEqual(L.pick(d, 'wb').real, 100); assert.strictEqual(L.pick(d, 'ozon').comm, 5);
assert.strictEqual(L.fmtDpp(3), '+3,0 п.п.'); assert.strictEqual(L.fmtDpp(-1.25), '−1,3 п.п.');
console.log('nr-leaks: все проверки прошли');
