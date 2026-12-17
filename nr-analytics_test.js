// Аналитика: реклама, ABC, сезонность (чистые функции).
const assert = require('assert');
const w = { document: { readyState: 'complete', getElementById: () => null, addEventListener() {} } };
w.window = w; global.window = w;
require('./nr-analytics.js');
const A = w.NrAnalytics;
const abc = A.abcCalc([{ label: 'a', revenue: 700, orders: 1 }, { label: 'b', revenue: 200, orders: 1 }, { label: 'c', revenue: 90, orders: 1 }, { label: 'd', revenue: 10, orders: 1 }, { label: 'e', revenue: 0, orders: 0 }]);
assert.deepStrictEqual(abc.list.map((x) => x.cls), ['A', 'A', 'B', 'C'], 'a:0-70 → A, b:70-90 → A (начало ниже 80), c → B, d → C');
assert.strictEqual(abc.A, 2); assert.strictEqual(abc.B, 1); assert.strictEqual(abc.C, 1);
assert.strictEqual(Math.round(abc.shareA), 90);
const days = [];
for (let i = 0; i < 14; i++) { const d = new Date(Date.UTC(2026, 10, 2 + i)); days.push({ day: d.toISOString().slice(0, 10), orders: (d.getUTCDay() + 6) % 7 === 4 ? 100 : 10, revenue: 1000 }); }
const se = A.seasonCalc(days);
assert.strictEqual(se.best, 'Пт'); assert.strictEqual(se.worst, 'Пн');
assert.strictEqual(Math.round(se.spread), 90);
assert.strictEqual(A.seasonCalc([]).best, null);
const pr = A.pricesCalc([
    { label: 'А', old_price: 1000, new_price: 900, before_per_day: 10, after_per_day: 13, after_days: 7, changed_at: '2026-12-01T10:00:00Z' },
    { label: 'Б', old_price: 1000, new_price: 1100, before_per_day: 10, after_per_day: 9, after_days: 7, changed_at: '2026-12-02T10:00:00Z' },
    { label: 'В', old_price: 1000, new_price: 900, before_per_day: 10, after_per_day: 20, after_days: 1, changed_at: '2026-12-16T10:00:00Z' },
]);
assert.strictEqual(pr.count, 3);
assert.strictEqual(Math.round(pr.list[0].eff), 30);
assert.strictEqual(pr.list[2].eff, null, 'меньше двух дней после: эффекта нет');
assert.strictEqual(Math.round(pr.elasticity * 10) / 10, -2, 'медиана −3 и −1 = −2');
assert.strictEqual(pr.best.label, 'А');
console.log('nr-analytics_test: ok');
