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
const mc = A.monthsCalc([{ ym: '2025-03', sales: 5 }, { ym: '2026-03', sales: 9 }, { ym: '2024-03', sales: 99 }], 2026); assert.deepStrictEqual([mc.prev[2], mc.cur[2], mc.max, mc.ok], [5, 9, 9, true]); assert.ok(!A.monthsCalc([]).ok);
assert.deepStrictEqual(['2027-01-01', '2027-02-01', '2026-12-31'].map((d) => A.seasonYear(Date.parse(d))), [2026, 2027, 2026], 'в январе два прошлых года');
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
// ABC: сбор по артикулам, прошлый период, деньги по формулам РНП, итог из сумм
{
    const from = '2026-11-24', prev = '2026-11-01';
    const day = (nm, date, o) => Object.assign({ nm_id: nm, date }, o);
    const rows = A.abcAgg({
        arts: [{ nm_id: 1, name: 'Свитер', cost_price: 100, other_costs: 5 }, { nm_id: 2, card_title: 'Костюм', cost_price: 900, other_costs_unit: 0, other_costs: 50 }],
        daily: [day(1, prev, { orders_count: 5, sales_sum: 500 }), day(1, from, { orders_count: 28, orders_sum: 5000, sales_count: 10, returns_count: 2, cancels_count: 3, sales_sum: 1000, clicks: 100, basket_count: 20, to_transfer: 2000, realization: 2500, delivery_sum: 200, storage_sum: 50, penalty_sum: 10 }),
            day(2, from, { orders_count: 2, orders_sum: 1000, sales_count: 1, sales_sum: 500, to_transfer: 400, realization: 500 })],
        stocks: [{ nm_id: 1, quantity: 7 }, { nm_id: 1, quantity: 3 }],
        ads: [{ data: { apps: [{ nms: [{ nmId: 1, sum: 100, views: 1000, clicks: 50, orders: 4 }] }] } }], taxPct: 4,
    }, from);
    const c = A.abcCalc(rows), s = c.list[0], k = c.list[1];
    assert.strictEqual(s.label, 'Свитер'); assert.strictEqual(k.label, 'Костюм'); assert.strictEqual(k.other, 0, 'ноль на единицу важнее старого поля');
    assert.strictEqual(s.prevRev, 500); assert.strictEqual(s.revenue, 1000, 'прошлый период в выручку не попал');
    // 2000 − 200 − 50 − 10 − 100 реклама = 1640, налог 4% от вывода = 1574,4; себестоимость 8 × 100, прочие 8 × 5
    assert.strictEqual(s.payout, 1574.4); assert.ok(Math.abs(s.profit - 734.4) < 1e-9);
    assert.strictEqual(k.profit, 400 - 16 - 900); assert.strictEqual(k.actS, 'Убыток'); assert.strictEqual(k.cls, 'C'); assert.strictEqual(s.cls, 'A'); assert.strictEqual(c.by, 'profit');
    assert.strictEqual(s.stock, 10); assert.strictEqual(Math.round(s.days), 10); assert.strictEqual(s.actS, 'Пополнить'); assert.strictEqual(s.frozen, 1000);
    const t = A.total(c.list); assert.strictEqual(t.revenue, 1500); assert.strictEqual(t.profit, s.profit + k.profit);
    assert.strictEqual(A.xyz([10, 10, 11, 9, 10, 10, 10, 10]).cls, 'X'); assert.strictEqual(A.xyz([0, 0, 0, 0, 0, 0, 5, 0]), null); assert.strictEqual(A.xyz([1, 30, 2, 0, 25, 1, 0, 3]).cls, 'Z');
    console.log('nr-analytics_test abc: ok');
}
