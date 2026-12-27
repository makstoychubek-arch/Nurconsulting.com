/* «Логистика → Расходы»: запись из формы, статьи отчёта, месяцы. Запуск: node nr-expenses_test.js */
const a = require('assert'), X = require('./nr-expenses.js');
const f = (o) => X._make(Object.assign({ d: '2026-12-26', item: 'Карго', who: ' А ', sum: '1 000,50', cur: 'som', rate: '', note: ' б ' }, o));
a.deepStrictEqual(f(), { d: '2026-12-26', d_to: null, cat: 'misc', nm_id: null, amount: 1000.5, note: 'б', item: 'Карго', who: 'А', rub: null, rate: null });
const r = f({ cur: 'rub', sum: '400', rate: '1,16' }); a.deepStrictEqual([r.amount, r.rub, r.rate], [464, 400, 1.16], 'рубли по курсу, как в листе');
a.deepStrictEqual([f({ d: '' }), f({ item: ' ' }), f({ sum: '0' }), f({ cur: 'rub' }), f({ item: 'РК баланс' })], ['Выберите дату', 'Укажите статью', 'Укажите сумму', 'Укажите курс', 'Реклама уже вычтена']);
a.deepStrictEqual(['Самовыкупы', 'Блогеры услуга', 'Зарплата', 'Аренда', 'Маркировка', 'Реклама'].map(X._cat), ['give', 'give', 'pay', 'rent', 'misc', 'ads']);
const l = [{ d: '2026-11-30' }, { d: '2026-12-01', d_to: '2026-12-31' }, { d: '2026-12-26' }];
a.deepStrictEqual(X._rows(l, '2026-12').map((e) => e.d), ['2026-12-26', '2026-12-01']); a.strictEqual(X._rows(l, 'all').length, 3);
a.deepStrictEqual(X._months(l, '2027-01-05'), ['2027-01', '2026-12', '2026-11']); a.strictEqual(X._nf(1234567.5), '1\u00a0234\u00a0567,5'); a.strictEqual(X._nf(5300), '5\u00a0300');
console.log('nr-expenses: все проверки прошли');
