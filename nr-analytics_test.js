// Аналитика: реклама, ABC, сезонность (чистые функции).
const assert = require('assert');
const w = { document: { readyState: 'complete', getElementById: () => null, addEventListener() {} } };
w.window = w; global.window = w;
require('./nr-analytics.js');
const A = w.NrAnalytics;
const ads = A.adsCalc([
    { campaign: 'А', spend: 1000, orders: 10, revenue: 10000, clicks: 100 },
    { campaign: 'Б', spend: 500, orders: 0, revenue: 0, clicks: 40 },
    { campaign: 'В', spend: 400, orders: 2, revenue: 1000, clicks: 20 },
    { campaign: 'Г', spend: 0, orders: 0, revenue: 0, clicks: 0 },
]);
assert.strictEqual(ads.list.length, 3);
assert.strictEqual(ads.bad, 2, 'Б без заказов и В с ДРР 40%');
assert.strictEqual(ads.list[0].name, 'Б', 'в минус сверху, по расходу');
assert.strictEqual(ads.spend, 1900);
assert.strictEqual(Math.round(ads.drr * 10) / 10, Math.round(1900 / 11000 * 1000) / 10);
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
console.log('nr-analytics_test: ok');
