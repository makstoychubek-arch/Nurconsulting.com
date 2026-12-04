/* Долг ФФ: старт + FBS × 50 после старта + оплаты и услуги вручную. Запуск: node nr-ffd_test.js */
const assert = require('assert');
const F = require('./nr-ffd.js');
const rows = [
    { id: 's', d: '2026-11-26', kind: 'start', amount: 464166, comment: 'Расчёт Амана' },
    { id: 'p', d: '2026-11-30', kind: 'payment', amount: 100000, comment: 'Оплата' },
    { id: 'v', d: '2026-12-01', kind: 'service', amount: 3000, comment: 'Пересчёт' },
    { id: 'old', d: '2026-11-20', kind: 'service', amount: 999, comment: 'до старта' },
];
const fbs = { '2026-11-26': 40, '2026-11-27': 10, '2026-12-02': 25, '2026-12-03': 20, '2026-12-04': 99 };
const m = F.calc(rows, fbs, '2026-12-03');
// 464166 + 10×50 − 100000 + 3000 + 25×50 + 20×50 = 369 916; день старта и сегодня не считаются, запись до старта игнорируется
assert.strictEqual(m.balance, 464166 + 500 - 100000 + 3000 + 1250 + 1000);
assert.strictEqual(m.yest, 1000, 'вчера 20 × 50');
assert.strictEqual(m.list[0].d, '2026-12-03', 'свежее сверху');
assert.strictEqual(m.list[m.list.length - 1].kind, 'start');
assert.strictEqual(F.calc([], fbs, '2026-12-03'), null, 'без старта блок не показываем');
console.log('nr-ffd_test: ok');
