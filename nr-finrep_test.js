/* Расчёт «Финансового отчёта» РНП. Запуск: node nr-finrep_test.js */
const assert = require('assert'), F = require('./nr-finrep.js'), near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, m + ': ' + a + ' ≠ ' + b);
assert.strictEqual(F._weekEnd('2026-08-24'), '2026-08-30'); assert.strictEqual(F._weekEnd('2026-08-31'), '2026-08-31', 'на стыке месяцев неделя режется'); assert.strictEqual(F._weekEnd('2026-09-01'), '2026-09-06');
const daily = {}, sales = {};
for (let i = 24; i <= 30; i++) { const d = '2026-08-' + i; daily[d] = { c: 100, adv: i === 30 ? 700 : 0, t: { realization: 900, to_transfer: 800, delivery: 50, storage: 10, penalty: 5, deduction: i === 30 ? 750 : 0, ad_spend: i === 24 ? 400 : 50 } }; sales[d] = [1000, 2]; }
daily['2026-08-31'] = { c: 100, adv: 0, t: { to_transfer: 800, ad_spend: 60 } };
const hist = [{ a: '2026-08-17', b: '2026-08-23', paid: true, v: [100, 90, 80, 10, 0, 0, 0, 0, 20, 0] }];
const m = F._build(hist, daily, sales, '2026-09-01');
assert.deepStrictEqual(m.w.map((w) => w.a), ['2026-08-17', '2026-08-24', '2026-08-31', '2026-09-01'], 'прошлые недели готовые, дальше из дней');
assert.strictEqual(m.w[0].paid, true);
near(m.w[1].v[7], 750, 'удержания недели равны финотчёту'); near(m.d[0].v[7], 0, 'дневной расход кампаний из прибыли не вычитается'); near(m.d[6].v[7], 750, 'реклама вся в день списания WB');
near(m.w[1].v[7] - m.w[1].v[10], 700, 'продвижение само из отчёта WB'); near(m.w[1].v[10], 50, '«Джем» и прочее отдельно'); near(F._columns(m, 'm', '2026')[0].v[10], 50, 'перенесённые недели без деления не ломают месяц');
near(m.w[2].v[7], 0, 'неделя ещё не списана: рекламы в ней нет');
const c = F._columns(m, 'm', '2026'), aug = c[0]; assert.strictEqual(c.length, 2); near(aug.v[0], 7100, 'месяц складывается из недель');
assert.deepStrictEqual(F._columns(m, 'w', '2026').map((x) => x.h), ['17.08–23.08', '24.08–30.08', '31.08', '01.09–06.09'], 'периоды как в отчётах WB');
const k = F._calc(m.w[1].v, 100, 42); near(k.out, 7 * (800 - 50 - 10 - 5) - 750, 'к выводу'); near(k.net, k.out - 700 - 42 - 100, 'чистая');
assert.strictEqual(F._columns(m, 'd', '2026-08').length, 8); near(F._columns(m, 'w', '2026')[1].tax, 0, 'налог выключен'); near(F._columns(m, 'w', '2026', 2)[1].tax, 4395 * 0.02, 'налог от «К выводу»'); near(F._columns(m, 'm', '2026', 2)[0].tax, F._columns(m, 'w', '2026', 2).filter((x) => x.a < '2026-09').reduce((s, x) => s + x.tax, 0), 'месяц складывает налог недель');
const e = [{ d: '2026-12-01', d_to: '2026-12-31', cat: 'rent', amount: 3100 }, { d: '2026-12-05', cat: 'misc', nm_id: 7, amount: 50 }];
near(F._exp(e, '2026-12-01', '2026-12-07'), 750, 'разложенный на месяц и разовый'); near(F._exp(e, '2026-12-01', '2026-12-31', 'art'), 50, 'расход артикула своей строкой'); near(F._exp(e, '2026-12-01', '2026-12-31', 'misc'), 0, 'и не дважды'); near(F._part(e[0], '2027-01-01', '2027-01-31'), 0, 'мимо месяца');
const Y = [['2027', '2027'], ['2026', '2026'], ['all', 'Всё']], wk = (a, s) => ({ a, v: [s] });
assert.strictEqual(F.lastYear(Y, [wk('2026-12-21', 5), wk('2027-01-01', 0)]), '2026', 'новый год пуст: открыт прошлый'); assert.strictEqual(F.lastYear(Y, [wk('2026-12-21', 5), wk('2027-01-04', 3)]), '2027'); assert.strictEqual(F.lastYear(Y, []), '2027');
console.log('nr-finrep: ok');
