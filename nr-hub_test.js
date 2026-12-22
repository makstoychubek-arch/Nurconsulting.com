/* Расчёты общего экрана дашборда (nr-hub.js). Запуск: node nr-hub_test.js */
const assert = require('assert');
global.NrFin = require('./nr-fin.js');
require('./nr-hub.js'); const H = global.NrHub;
const av = { wb: true, ozon: true }, day = (d, w, o, adv, sp) => ({ d, wb: { adv: adv || 0, tot: { realization: w, to_transfer: w * 0.8, delivery: w * 0.2, deduction: adv || 0, ad_spend: sp || 0 } }, oz: { realization: o, to_transfer: o * 0.8, delivery_sum: o * 0.1 }, cost_wb: w * 0.3, cost_oz: o * 0.3 });
const D = (n) => new Date(Date.UTC(2026, 10, 1 + n)).toISOString().slice(0, 10), rows = [];
for (let i = 0; i < 52; i++) rows.push(day(D(i), i === 51 ? 0 : 1000, 500, i === 45 ? 700 : 0, 10)); // 1 ноября – 22 декабря; WB за 22-е ещё пуст
const map = {}; rows.forEach((r) => { map[r.d] = r; });
assert.strictEqual(H.lastFull(map, '2026-12-22', av), '2026-12-21', 'день без денег WB не считаем полным');
assert.strictEqual(H.lastFull(map, '2026-12-22', { wb: false, ozon: true }), '2026-12-22', 'только Ozon: день полный');
const ob = {}; rows.forEach((r) => { ob[r.d] = [10, 5, 0, 0]; });
const M = H.model({ rows, from: '2026-12-16', to: '2026-12-22', tax: 0, avail: av, ob, bal: {}, extra: [] });
assert.strictEqual(M.to, '2026-12-21'); assert.strictEqual(M.n, 6); assert.strictEqual(M.late, true);
assert.strictEqual(M.cur.wb.real, 6000); assert.strictEqual(M.prev.wb.real, 6000, 'прошлый период той же длины');
assert.strictEqual(M.ord.all, 90);
// Реклама, списанная пачкой, раскладывается по дням показов: сумма по дням = прибыль периода, провала в день списания нет
const N = H.model({ rows, from: '2026-12-10', to: '2026-12-21', tax: 0, avail: av, ob, bal: {}, extra: [] }), sum = N.days.reduce((s, x) => s + x.p, 0);
assert.ok(Math.abs(sum - (N.cur.wb.profit + N.cur.oz.profit)) < 0.01, 'сумма по дням ' + sum); assert.ok(N.days.every((x) => x.p > 0));
assert.strictEqual(M.mon.n, 21); assert.strictEqual(M.mon.dim, 31); assert.ok(Math.abs(M.mon.plan - M.mon.fact / 21 * 31) < 0.01); assert.strictEqual(M.mon.prevM, 11);
const e = H.model({ rows, from: '2026-12-16', to: '2026-12-22', tax: 0, avail: av, ob, extra: [{ n: 3, h: 'Ждут ответа: 3', s: '', go: 'phone-reviews' }, { n: 0, h: 'x' }] });
assert.strictEqual(e.notes[0].h, 'Ждут ответа: 3'); assert.ok(e.notes.length <= 4 && !e.notes.some((x) => x.h === 'x'));
for (const k of ['now', 'duel', 'month']) { const h = H.views[k](M, ''); assert.ok(!/undefined|NaN|null/.test(h), k); assert.ok(!/undefined|NaN/.test(H.views[k](null, '')), k + ' каркас'); }
assert.strictEqual(H.model({ rows: rows.slice(0, 3), from: '2026-12-16', to: '2026-12-22', tax: 0, avail: av, extra: [] }).cur, null, 'дней нет: цифр не выдумываем');
console.log('nr-hub_test: ok');
