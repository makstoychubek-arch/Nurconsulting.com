/* План запусков и Топ-50: сезоны, даты запуска, сумма продаж по группам, периоды и порядок. Запуск: node nr-launch_test.js */
const assert = require('assert');
const L = require('./nr-launch.js'), Sn = require('./nr-seasons.js'), T = require('./nr-top50.js');
const now = new Date(2026, 11, 29), by = (id) => L.GROUPS.find((g) => g.id === id), d = (x) => [x.getFullYear(), x.getMonth() + 1, x.getDate()].join('-');
const run = (id, lead, n) => L._launches(by(id).l, lead || [30, 30, 15], n || now).filter((x) => x.run).map((x) => d(x.t[0]) + '>' + d(x.t[3]));
assert.strictEqual(run('summer')[0], '2026-12-16>2027-3-1', 'лето: за 75 дней до 1 марта');
assert.deepStrictEqual(run('suits').slice(0, 1), ['2027-3-18>2027-6-1'], 'январский сезон костюмов уже не запустить, следующий июнь');
assert.strictEqual(run('jacket')[0], '2027-6-18>2027-9-1');
assert.strictEqual(run('summer', [40, 30, 15])[0], '2026-12-6>2027-3-1', 'срок ткани больше: начинаем раньше');
assert.strictEqual(run('summer', null, new Date(2027, 0, 10))[0], '2026-12-16>2027-3-1', 'запуск опоздал на 3 недели: всё ещё «Сейчас»');
assert.ok(L._launches(by('sweater').l, [30, 30, 15], now).some((x) => !x.run && x.t[3] < now), 'свитеры продаём сейчас');
// Модели: названия совпадают с раскладкой «Сезонов», иначе группа будет пустой
const known = ['укороч|x|Костюм с коротким жакетом', 'п|x|Пиджак оверсайз', 'оверсайз|x|x', 'жакет|x|x', 'п2|x|Пиджак укороченный', 'кимоно а|x|x', 'кимоно принт|x|x', 'рубаш|x|x', 'кимоно длинн|x|x', 'гипюр|x|x', 'с|x|Свитер'].map((s) => { const p = s.split('|'); return Sn._famOf({ name: p[0], card_title: p[2] }); });
L.GROUPS.forEach((g) => { assert.strictEqual(g.l.length, 12); g.ms.forEach((m) => assert.ok(known.includes(m), 'нет такой модели: ' + m)); });
const s = L._sales([{ nm_id: 1, name: 'кимоно принт', m: { '2026-06': 5 } }, { nm_id: 2, name: 'кимоно а', m: { '2026-06': 7, '2026-07': 1 } }, { nm_id: 3, name: 'бомбер', m: { '2026-06': 90 } }], Sn._famOf);
assert.deepStrictEqual(s.summer.n, { '2026-06': 12, '2026-07': 1 }); assert.strictEqual(s.suits.n['2026-06'], undefined);
assert.strictEqual(L._factOf(new Date(2026, 11, 1), 0), '2026-12'); assert.strictEqual(L._factOf(new Date(2027, 0, 1), 1), '2026-01'); assert.strictEqual(L._factOf(new Date(2027, 11, 1), 12), '2026-12');
const p = L._normPlan({ ts: 5, l: { suits: [9, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0], summer: [1] }, lead: [1, 40, 'x'] });
assert.strictEqual(p.l.suits[0], 0); assert.strictEqual(p.l.summer.length, 12); assert.deepStrictEqual(p.lead, [5, 40, 15]);
// Топ-50
const P = T._presets(now), g = (id) => { const x = P.find((q) => q.id === id); return x.from + '/' + x.to; };
assert.strictEqual(g('28'), '2026-12-01/2026-12-28'); assert.strictEqual(g('pm'), '2026-11-01/2026-11-30'); assert.strictEqual(g('y2025'), '2025-01-01/2025-12-31'); assert.strictEqual(g('y2026'), '2026-01-01/2026-12-28');
assert.strictEqual(T._presets(new Date(2027, 0, 1)).find((q) => q.id === 'm').from, '2026-12-01', '1 января «Этот месяц» это декабрь: январь ещё пуст');
const rows = Array.from({ length: 60 }, (_, i) => ({ name: 'т' + i, n: 60 - i, s: i, p: i ? 30 : 0 })), a = T._top(rows, 'n'), b = T._top(rows, 's');
assert.strictEqual(a.list.length, 50); assert.strictEqual(a.n, 1830); assert.strictEqual(a.list[0].d, null); assert.strictEqual(a.list[30].d, 0); assert.strictEqual(b.list[0].x.name, 'т59'); assert.ok(Math.abs(a.share - (1830 - 55) / 18.3) < 1e-9);
assert.ok(!T._canCmp('2025-01-01', '2025-12-31', 'wb'), '2024 год неполный: сравнения нет'); assert.ok(T._canCmp('2026-01-01', '2026-12-28', 'wb')); assert.ok(!T._canCmp('2026-01-01', '2026-12-28', 'ozon')); assert.ok(T._canCmp('2026-12-01', '2026-12-28', 'ozon'));
assert.strictEqual(T._top([], 'n').list.length, 0);
console.log('nr-launch: ok');
