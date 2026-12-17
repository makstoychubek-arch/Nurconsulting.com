// Аналитика → Запас: дни запаса, подсказки и карточки (чистая функция stockCalc).
const assert = require('assert');
const w = { document: { readyState: 'complete', getElementById: () => null, addEventListener() {} } };
w.window = w; global.window = w;
require('./nr-analytics.js');
const { stockCalc } = w.NrAnalytics;
const rows = [
    { mp: 'wb', label: 'А', size: 'S', qty: 0, in_way: 5, per_day: 2, cost: 100 },      // ноль при продажах
    { mp: 'wb', label: 'Б', size: 'M', qty: 10, in_way: 0, per_day: 2, cost: 100 },     // 5 дней
    { mp: 'wb', label: 'В', size: 'L', qty: 24, in_way: 0, per_day: 2, cost: 100 },     // 12 дней
    { mp: 'wb', label: 'Г', size: 'XL', qty: 300, in_way: 0, per_day: 2, cost: 10 },    // 150 дней, заморожено 3000
    { mp: 'ozon', label: 'Д', size: '44', qty: 8, in_way: 0, per_day: 0, cost: null },  // нет продаж
    { mp: 'wb', label: 'Е', size: 'S', qty: 0, in_way: 0, per_day: 0, cost: 5 },        // пусто, выпадает
];
const all = stockCalc(rows, 'all');
assert.strictEqual(all.list.length, 5, 'пустая строка убрана');
assert.strictEqual(all.list[0].label, 'А', 'сначала самое срочное');
assert.strictEqual(all.list[all.list.length - 1].label, 'Д', 'без продаж в конец');
assert.strictEqual(all.zero, 1);
assert.strictEqual(all.soon, 2, 'закончатся за 14 дней: Б и В');
assert.strictEqual(all.frozen, 300 * 10, 'заморожено: избыток 300×10 (без себестоимости Ozon)');
assert.strictEqual(Math.round(all.avgDays), Math.round((10 + 24 + 300) / 8), 'среднее: остаток / продаж в день');
const act = (l) => all.list.find((x) => x.label === l).act;
assert.strictEqual(act('А'), 'Нет в наличии: срочно в поставку');
assert.strictEqual(act('Б'), 'Срочно допоставить');
assert.strictEqual(act('В'), 'Запланировать поставку');
assert.strictEqual(act('Г'), 'Избыток: снизить цену или рекламу');
assert.strictEqual(act('Д'), 'Нет продаж');
assert.strictEqual(stockCalc(rows, 'ozon').list.length, 1, 'фильтр по площадке');
assert.strictEqual(stockCalc([], 'all').avgDays, null);
console.log('nr-analytics_test: ok');
