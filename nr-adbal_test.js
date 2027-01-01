/* node nr-adbal_test.js */
const a = require('assert'), B = require('./nr-adbal.js');
a.strictEqual(B.nextCharge('2027-01-01'), '2027-01-03'); a.strictEqual(B.nextCharge('2026-12-28'), '2026-12-31'); a.strictEqual(B.nextCharge('2026-12-27'), '2026-12-27'); a.strictEqual(B.nextCharge('2027-01-31'), '2027-01-31');
const x = (d, n, s, p) => ({ updTime: d + 'T12:00:00+03:00', updNum: n, updSum: s, paymentType: p || 'Баланс' });
const r = B.docs([x('2027-01-01', 0, 30), x('2026-12-31', 3, 11), x('2026-12-27', 3, 50), x('2026-12-27', 2, 15), x('2026-12-21', 2, 40), x('2026-12-20', 2, 5), x('2026-12-20', 1, 9), x('2026-12-02', 1, 9), { updTime: null, updSum: 7 }], '2026-12-02');
a.deepStrictEqual(r.docs.map((d) => [d.n, d.sum, d.a, d.b, d.month]), [[3, 61, '2026-12-27', '2026-12-31', true], [2, 60, '2026-12-20', '2026-12-27', false]], 'самый старый документ обрезан и не показан'); a.strictEqual(r.open.sum, 30); a.strictEqual(r.src['Баланс'], 169);
a.deepStrictEqual(B.pair(r.docs).map((d) => d.n), [2, 3]); a.strictEqual(B.pair([{ b: '2026-12-27' }, { b: '2026-12-20' }]), null);
a.strictEqual(B.wallet({ balance: 0, net: 700, currency: 'KGS' }).all, 700); a.strictEqual(B.wallet({ balance: 5, net: 7, bonus: 1, currency: 'RUB' }).cur, '₽'); a.strictEqual(B.wallet(null), null);
a.strictEqual(B.span('2026-12-27', '2027-01-02'), '27 дек – 2 янв'); a.strictEqual(B.span('2026-12-20', '2026-12-27'), '20–27 дек'); a.ok(B.weekHtml().includes('Вместе'));
console.log('nr-adbal: все проверки прошли');
