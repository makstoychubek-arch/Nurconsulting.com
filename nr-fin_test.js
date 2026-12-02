/* Расчёты блока «Финансы» телефона: лестница сходится (реализация минус расходы равна «К выводу», минус себестоимость равна прибыли), WB и Ozon отдельно. */
const assert = require('assert');
const F = require('./nr-fin.js');
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, (m || '') + ': ' + a + ' vs ' + b);
// WB: два дня итогов кабинета (сом) и раскладка с рекламой WB Продвижение
const tot = [
    { realization: 1000, to_transfer: 700, compensation: 10, additional: 5, delivery: 100, storage: 6, penalty: 4, acceptance: 3, deduction: 60 },
    { realization: 500, to_transfer: 340, compensation: 0, additional: 0, delivery: 50, storage: 2, penalty: 0, acceptance: 1, deduction: 30 },
];
const split = [{ ded_adv: 40 }, { ded_adv: 10 }];
const w = F.calcWb(tot, split, 300, 10);
near(w.real, 1500, 'реализация');
near(w.logi, 158, 'логистика с хранением');
near(w.ad, 50, 'реклама');
near(w.tax, 150, 'налог 10%');
const sumCosts = w.comm + w.logi + w.pen + w.other + w.ad + w.tax;
near(w.real - sumCosts, w.net, 'лестница WB сходится до «К выводу»');
near(w.net - w.cost, w.profit, 'прибыль = К выводу − себестоимость');
// Ozon
const oz = [{ realization: 2000, to_transfer: 1560, delivery_sum: 300, storage_sum: 1, penalty_sum: 0, deduction_sum: 120, ad_charged: 80 }];
const o = F.calcOz(oz, 500, 0);
near(o.comm, 440, 'комиссия Ozon');
near(o.real - (o.comm + o.logi + o.pen + o.other + o.ad + o.tax), o.net, 'лестница Ozon сходится');
near(o.profit, o.net - 500, 'прибыль Ozon');
// себестоимость: (продажи − возвраты) × (себестоимость + прочие)
near(F.calcCost([{ nm_id: 1, sales_count: 10, returns_count: 3 }, { nm_id: 2, sales_count: 2, returns_count: 5 }], [{ nm_id: 1, cost_price: 100, other_costs_unit: 20 }, { nm_id: 2, cost_price: 50 }]), 7 * 120, 'себестоимость');
// порядок строк как в РНП, налог только когда он есть
const keys = F.rows(w, o).map((r) => r[0]).join(',');
assert.strictEqual(keys, 'real,comm,logi,pen,other,ad,tax,net,cost,profit');
assert.strictEqual(F.rows(F.calcWb(tot, split, 0, 0), F.calcOz(oz, 0, 0)).map((r) => r[0]).join(','), 'real,comm,logi,pen,other,ad,net,cost,profit');
assert.strictEqual(F.nf(-1234567), '−1 234 567');
assert.strictEqual(F.pc(0.01, 1000), '<0,1%');
console.log('nr-fin_test: ok');
