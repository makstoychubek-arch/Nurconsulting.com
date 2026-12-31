const assert = require('assert');
const P = require('./nr-promo.js');
// 10 продаж за период: выручка 20 000, комиссия 20%, логистика 100/шт, хранение+штрафы 10/шт, реклама 50/шт, возвратов нет
const e = P.aggregate([{ nm_id: 1, sales_count: 6, sales_sum: 12000, returns_count: 0, commission_pct: 20, delivery_sum: 600, storage_sum: 40, penalty_sum: 20, ad_spend: 300 },
  { nm_id: 1, sales_count: 4, sales_sum: 8000, returns_count: 0, commission_pct: 20, delivery_sum: 400, storage_sum: 30, penalty_sum: 10, ad_spend: 200 }])[1];
assert.strictEqual(e.comm, 20); assert.strictEqual(e.log, 100); assert.strictEqual(e.stoPen, 10); assert.strictEqual(e.ads, 50); assert.strictEqual(e.buy, 1);
const art = { nm_id: 1, name: 'тест', cost_price: 800, other_costs_unit: 0, logistics_unit: 0 };
// цена 2000: 2000×(1−0,2) − 100 − 10 − 50 − 800 = 640 (32%)
const a = P.profit(2000, e, art, 0); assert.strictEqual(a.profit, 640); assert.strictEqual(a.margin, 32);
// цена 1200: 960 − 960 = 0 → маржа 0
assert.strictEqual(P.profit(1200, e, art, 0).profit, 0);
// налог 2% уменьшает прибыль на 2% от суммы к выводу
assert.strictEqual(P.profit(2000, e, art, 2).profit, 640 - (640 + 800) * 0.02);
// выкуп 50%: всё домножается на долю выкупа (цена, себестоимость), расходы на штуку остаются
const e2 = Object.assign({}, e, { buy: 0.5 }); assert.strictEqual(P.profit(2000, e2, art, 0).profit, 2000 * 0.5 * 0.8 - 160 - 400);
// строка акции: цена продавца сейчас = цена × (1 − скидка), по акции = planPrice; красная при марже ниже минимума
const r = P.row({ nm_id: 1, price: 2500, discount: 20, plan_price: 1300, plan_discount: 48 }, art, e, 0, 10);
assert.strictEqual(r.now, 2000); assert.strictEqual(r.promo, 1300);
assert.strictEqual(r.b.profit, 1300 * 0.8 - 160 - 800); assert.strictEqual(r.bad, true, 'прибыль 80 при цене 1300 = 6% < 10%');
assert.strictEqual(P.row({ nm_id: 1, price: 2500, discount: 20, plan_price: 1900, plan_discount: 24 }, art, e, 0, 10).bad, false);
assert.strictEqual(P.row({ nm_id: 1, price: 2500, discount: 20, plan_price: 1000, plan_discount: 60 }, art, e, 0, 10).bad, true, 'убыток');
// без себестоимости: не красим, отмечаем «без расчёта»
const u = P.row({ nm_id: 1, price: 2500, discount: 20, plan_price: 1000, plan_discount: 60 }, { nm_id: 1, cost_price: 0 }, e, 0, 10); assert.strictEqual(u.known, false); assert.strictEqual(u.bad, false);
// нет продаж: расчёта нет
assert.strictEqual(P.row({ nm_id: 9, price: 2000, discount: 0, plan_price: 1500 }, art, undefined, 0, 10).known, false);
// planPrice нет: берём цену × (1 − planDiscount)
assert.strictEqual(P.row({ nm_id: 1, price: 2000, discount: 0, plan_price: 0, plan_discount: 25 }, art, e, 0, 10).promo, 1500);
console.log('nr-promo: все проверки прошли');
