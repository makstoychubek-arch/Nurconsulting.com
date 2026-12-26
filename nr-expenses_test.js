/* «Логистика → Расходы»: запись из формы, статьи отчёта, месяцы, вычет на дашборде. Запуск: node nr-expenses_test.js */
const a = require('assert'), X = require('./nr-expenses.js'), F = require('./nr-fin.js'), C = require('./nr-fincards.js');
const f = (o) => X._make(Object.assign({ d: '2026-12-26', item: 'Карго', who: ' А ', sum: '1 000,50', cur: 'som', rate: '', note: ' б ' }, o));
a.deepStrictEqual(f(), { d: '2026-12-26', d_to: null, cat: 'misc', nm_id: null, amount: 1000.5, note: 'б', item: 'Карго', who: 'А', rub: null, rate: null });
const r = f({ cur: 'rub', sum: '400', rate: '1,16' }); a.deepStrictEqual([r.amount, r.rub, r.rate], [464, 400, 1.16], 'рубли по курсу, как в листе');
a.deepStrictEqual([f({ d: '' }), f({ item: ' ' }), f({ sum: '0' }), f({ cur: 'rub' }), f({ item: 'РК баланс' })], ['Выберите дату', 'Укажите статью', 'Укажите сумму', 'Укажите курс', 'Реклама уже вычтена']);
a.deepStrictEqual(['Самовыкупы', 'Блогеры услуга', 'Зарплата', 'Аренда', 'Маркировка', 'Реклама'].map(X._cat), ['give', 'give', 'pay', 'rent', 'misc', 'ads']);
const l = [{ d: '2026-11-30' }, { d: '2026-12-01', d_to: '2026-12-31' }, { d: '2026-12-26' }];
a.deepStrictEqual(X._rows(l, '2026-12').map((e) => e.d), ['2026-12-26', '2026-12-01']); a.strictEqual(X._rows(l, 'all').length, 3);
a.deepStrictEqual(X._months(l, '2027-01-05'), ['2027-01', '2026-12', '2026-11']); a.strictEqual(X._nf(1234567.5), '1\u00a0234\u00a0567,5'); a.strictEqual(X._nf(5300), '5\u00a0300');
// Дашборд: расходы уменьшают прибыль WB, «Реализация − услуги − затраты» остаётся равной прибыли
const wb = { real: 1000, comm: 200, logi: 100, pen: 10, other: 20, ad: 70, tax: 20, net: 580, cost: 300, profit: 280 }, d = F._addExp({ wb, oz: {}, hasOz: false }, 50), g = C.group(d.wb);
a.strictEqual(g.profit, 230); a.strictEqual(g.real - g.serv - g.exp, g.profit); a.strictEqual(wb.profit, 280, 'цифры в памяти не тронуты');
a.deepStrictEqual(C.view(d, 'wb').cards[2].rows, [['Налог и себестоимость', '320'], ['Расходы', '50']]);
a.deepStrictEqual(F.rows(d.wb, { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0, tax: 0, net: 0, cost: 0, profit: 0 }).slice(-2).map((x) => [x[0], x[2]]), [['opx', -50], ['profit', 230]]);
console.log('nr-expenses: все проверки прошли');
