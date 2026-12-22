/* Расчёт «Финансового отчёта» РНП. Запуск: node nr-finrep_test.js */
const assert = require('assert'), F = require('./nr-finrep.js'), near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, m + ': ' + a + ' ≠ ' + b);
assert.strictEqual(F._weekEnd('2026-08-24'), '2026-08-30'); assert.strictEqual(F._weekEnd('2026-08-31'), '2026-08-31', 'кусок недели до конца месяца'); assert.strictEqual(F._weekEnd('2026-09-01'), '2026-09-06');
const daily = {}, sales = {};
for (let i = 24; i <= 30; i++) { const d = '2026-08-' + i; daily[d] = { c: 100, adv: i === 30 ? 700 : 0, t: { realization: 900, to_transfer: 800, delivery: 50, storage: 10, penalty: 5, deduction: i === 30 ? 750 : 0, ad_spend: i === 24 ? 400 : 50 } }; sales[d] = [1000, 2]; }
daily['2026-08-31'] = { c: 100, adv: 0, t: { to_transfer: 800, ad_spend: 60 } };
const hist = [{ a: '2026-08-17', b: '2026-08-23', paid: true, v: [100, 90, 80, 10, 0, 0, 0, 0, 20, 0] }];
const m = F._build(hist, daily, sales, '2026-09-01');
assert.deepStrictEqual(m.w.map((w) => w.a), ['2026-08-17', '2026-08-24', '2026-08-31', '2026-09-01'], 'прошлые недели готовые, дальше из дней');
assert.strictEqual(m.w[0].paid, true);
near(m.w[1].v[7], 750, 'удержания недели равны финотчёту'); near(m.d[0].v[7], 400, 'реклама дня по расходу кампаний'); near(m.d[6].v[7], 50 + 50, 'в воскресенье нет всей суммы недели');
near(m.w[2].v[7], 60, 'неделя ещё не списана: дневной расход');
const c = F._columns(m, 'm', '2026'), aug = c[0]; assert.strictEqual(c.length, 2); near(aug.v[0], 7100, 'месяц складывается из недель');
// На экране недели целые, пн–вс, как еженедельный отчёт WB: 31 августа и 1–6 сентября в одной колонке
const fw = F._columns(m, 'w', '2026'); assert.deepStrictEqual(fw.map((x) => x.a + ' ' + x.b + ' ' + x.h), ['2026-08-17 2026-08-23 17–23', '2026-08-24 2026-08-30 24–30', '2026-08-31 2026-09-06 31–06']);
near(fw.reduce((s, x) => s + x.v[2], 0), m.w.reduce((s, x) => s + x.v[2], 0), 'склейка не меняет сумму'); assert.strictEqual(fw[0].paid, true);
const half = F._build([{ a: '2026-04-27', b: '2026-04-30', paid: false, v: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0] }, { a: '2026-05-01', b: '2026-05-03', paid: true, v: [2, 2, 2, 0, 0, 0, 0, 0, 0, 0] }], {}, {}, '2026-08-01');
const hw = F._columns(half, 'w', '2026'); assert.strictEqual(hw.length, 1); assert.strictEqual(hw[0].v[0], 3); assert.strictEqual(hw[0].paid, false, 'оплачена, когда оплачены обе части'); assert.strictEqual(F._columns(half, 'm', '2026').length, 2, 'месяцы остаются календарными');
const k = F._calc(m.w[1].v, 100, 42); near(k.out, 7 * (800 - 50 - 10 - 5) - 750, 'к выводу'); near(k.net, k.out - 700 - 42 - 100, 'чистая');
assert.strictEqual(F._columns(m, 'd', '2026-08').length, 8); assert.strictEqual(F._tax('2026-12-31'), 0.02); assert.strictEqual(F._tax('2027-01-01'), 0.0075);
const e = [{ d: '2026-12-01', d_to: '2026-12-31', cat: 'rent', amount: 3100 }, { d: '2026-12-05', cat: 'misc', nm_id: 7, amount: 50 }];
near(F._exp(e, '2026-12-01', '2026-12-07'), 750, 'разложенный на месяц и разовый'); near(F._exp(e, '2026-12-01', '2026-12-31', 'art'), 50, 'расход артикула своей строкой'); near(F._exp(e, '2026-12-01', '2026-12-31', 'misc'), 0, 'и не дважды'); near(F._part(e[0], '2027-01-01', '2027-01-31'), 0, 'мимо месяца');
console.log('nr-finrep: ok');
