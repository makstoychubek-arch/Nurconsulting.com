/* Дашборд-терминал: дни → модель → период; строки складываются в прибыль, реклама WB раскладывается без потерь. Запуск: node nr-term_test.js */
const a = require('assert'), T = require('./nr-term.js'), F = require('./nr-fin.js');
const near = (x, y, m) => a.ok(Math.abs(x - y) < 0.02, m + ': ' + x + ' и ' + y);
const iso = (n) => new Date(Date.UTC(2026, 9, 1 + n)).toISOString().slice(0, 10), rows = Array.from({ length: 87 }, (_, i) => ({ d: iso(i), cost_wb: 200, cost_oz: 100, wb: { adv: 0, tot: { realization: 1000, to_transfer: 700, delivery: 100, storage: 5, penalty: 1, deduction: 20, acceptance: 0, ad_spend: 10 + i % 7 } }, oz: { realization: 500, to_transfer: 390, delivery_sum: 60, storage_sum: 2, penalty_sum: 0, deduction_sum: 30, ad_charged: 20 } }));
rows.filter((r) => new Date(r.d).getUTCDay() === 0).forEach((r) => { r.wb.adv = 140; r.wb.tot.deduction = 160; });
const till = '2026-12-26', days = T.compact(rows.concat({ d: '2026-12-27', wb: {}, oz: {} }).reverse(), F, till), D = days.map((x) => x.d);
a.strictEqual(D[0], '2026-10-01'); a.strictEqual(D[D.length - 1], till, 'сегодняшний неполный день не берём');
// неделя 5–11 октября: списание 140 стоит по дням, сумма та же; неделя без списания (21–26 декабря): расход кампаний
const wk = days.filter((x) => x.d >= '2026-10-05' && x.d <= '2026-10-11'); near(wk.reduce((s, x) => s + x.w[3], 0), 140, 'неделя'); a.ok(wk.every((x) => x.w[3] > 0));
const lastWk = days.filter((x) => x.d >= '2026-12-21'); near(lastWk.reduce((s, x) => s + x.w[3], 0), lastWk.reduce((s, x) => s + x.sp, 0), 'списания ещё нет');
// неделя на стыке месяцев делится: 30 ноября отдельно от 1–6 декабря
near(days.find((x) => x.d === '2026-11-30').w[3], days.find((x) => x.d === '2026-11-30').sp, '30 ноября своя часть'); near(days.filter((x) => x.d >= '2026-12-01' && x.d <= '2026-12-06').reduce((s, x) => s + x.w[3], 0), 140, '1–6 декабря');
near(T.spreadAds([{ d: '2026-12-07', sp: 0, w: [0, 0, 0, 0] }, { d: '2026-12-08', sp: 0, w: [0, 0, 0, 50] }])[0].w[3], 25, 'расхода нет: поровну');
const M = T.model(days, { [till]: [7, 3] }, (d, net) => Math.max(0, net) * 0.02, (d) => (d === till ? 55 : 0)), R = T.range(D, 'm0');
a.deepStrictEqual([D[R.a], D[R.b], D[R.pa], D[R.pb]], ['2026-12-01', till, '2026-11-01', '2026-11-26']);
const S = (k, A) => T.sum(A || M.all, R.a, R.b, k);
near(S('real') - ['comm', 'logi', 'ad', 'oth', 'cost', 'tax', 'exp'].reduce((s, k) => s + S(k), 0), S('np'), 'лестница сходится'); near(S('np', M.wb) + S('np', M.ozon) - 55, S('np'), 'площадки минус расходы'); a.strictEqual(M.all[M.all.length - 1].ord, 10);
a.deepStrictEqual([T.range(D, '7'), T.range(D, 'all').pa, T.range(D, 'm2').pa, T.range(D, 'm3').b], [{ a: 80, b: 86, pa: 73, pb: 79 }, -1, -1, -1]);
a.deepStrictEqual(['m0', 'm1', 'm2'].map((p) => T.perName(p, '2027-01-15')), ['Январь', 'Декабрь', 'Ноябрь']);
const f = T.forecast(M.all, D, 'np'); a.strictEqual(f.length, 5); a.strictEqual(f[4][0], '2026-12-31'); near(f[4][1], 5 * M.all.slice(-7).reduce((s, x) => s + x.np + x.exp, 0) / 7, 'прогноз без разовых расходов');
{ // отчёт WB за последний день ещё не пришёл: реклама не делает день убытком и не занижает прогноз
    const late = T.compact(rows.filter((x) => x.d !== '2026-12-26').concat({ d: '2026-12-26', wb: { adv: 0, tot: { ad_spend: 60000 } }, oz: rows[rows.length - 1].oz, cost_wb: 0, cost_oz: 0 }), F, till), L = T.model(late, {}, () => 0, () => 0);
    a.strictEqual(late[late.length - 1].wt, 'w'); a.strictEqual(L.wb[L.wb.length - 1].np, 0, 'день WB без отчёта это ноль, а не минус');
    near(T.forecast(L.all, L.D, 'np')[0][1], L.all.slice(-8, -1).reduce((s, x) => s + x.np, 0) / 7, 'прогноз по полным дням');
}
{ // 1 января без отчёта WB: месяц ещё пустой, дашборд сам показывает декабрь; пришёл полный день, показывает январь
    const mk = (wt) => ({ all: [{}, {}, { wt }] }), R1 = { a: 2, b: 2, pa: 0, pb: 0 };
    a.strictEqual(T.model.early(mk('w'), R1), true); a.strictEqual(T.model.early(mk(''), R1), false); a.strictEqual(T.model.early(mk('w'), { a: 2, b: 2, pa: -1, pb: -1 }), false, 'прошлого месяца нет');
}
a.strictEqual(T.pretty('Пиджак_черный_ИП'), 'Пиджак чёрный'); a.strictEqual(T.span('2026-12-01', '2026-12-26'), '1–26 дек'); a.strictEqual(T.kf(-1234567), '−1,23 млн'); a.strictEqual(T.growth(250, 3.5), 'в 3,5 раза');
{ // ближайшие выплаты: WB в понедельник за позапрошлую неделю, Ozon 15-го и 30-го
    const P = (t) => { const p = T.payDates(t); return [p.wb.d, p.wb.a, p.wb.b, p.oz.d, p.oz.b].join(' '); };
    a.strictEqual(P('2027-01-01'), '2027-01-04 2026-12-21 2026-12-27 2027-01-15 2026-12-31'); a.strictEqual(P('2026-12-28'), '2026-12-28 2026-12-14 2026-12-20 2026-12-30 2026-12-15');
    a.strictEqual(P('2027-01-31').slice(-21), '2027-02-15 2027-01-31'); a.strictEqual(P('2027-02-20').slice(-21), '2027-02-28 2027-02-15');
    const pw = T.payDates('2027-01-01').wb, w = (n) => Array.from({ length: n }, (_, k) => ({ d: '2026-12-' + (21 + k), wb: { tot: { realization: 900, to_transfer: 1000, additional: 10, delivery: 100, storage: 5, penalty: 5, acceptance: 0, deduction: 200 } } }));
    a.deepStrictEqual(T.wbPay(w(9), pw), { d: '2027-01-04', v: 4900, about: false }); a.strictEqual(T.wbPay(w(6), pw).about, true); a.strictEqual(T.wbPay([], pw).v, null);
    a.strictEqual(T.wbPay(w(7), pw, -10).v, 0, 'баланс в минусе: выплаты нет'); a.strictEqual(T.wbPay(w(7), pw, 3000).v, 3000);
}
console.log('nr-term: все проверки прошли');
