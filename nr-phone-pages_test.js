/* Страницы «Штрафы» и «Отзывы» телефона: разбор строк WB и Ozon, дни, «новое». */
const assert = require('assert');
const P = require('./nr-phone-pages.js');
const wb = [
    { rrd_id: 1, rr_dt: '2026-12-04', supplier_oper_name: 'Штраф', bonus_type_name: 'Занижение габаритов', penalty: 523.61, sa_name: 'свитер-бордо' },
    { rrd_id: 2, rr_dt: '2026-12-04', supplier_oper_name: 'Хранение', storage_fee: 100 },
    { rrd_id: 3, rr_dt: '2026-12-04', supplier_oper_name: 'Хранение', storage_fee: 50 },
    { rrd_id: 4, rr_dt: '2026-12-03', supplier_oper_name: 'Удержание', bonus_type_name: 'Реклама', deduction: 3000 },
    { rrd_id: 5, rr_dt: '2026-12-03', supplier_oper_name: 'Логистика', penalty: 0 },
    { rrd_id: 6, rr_dt: '2026-12-02', supplier_oper_name: 'Штраф', penalty: 0 },
];
const oz = [
    { d: '2026-12-04', op_type: 'NON_ITEM:93', op_name: 'DefectFineErrors', amount: -640, cnt: 1 },
    { d: '2026-12-04', op_type: 'POSTING:32', op_name: 'Logistic', amount: -9000, cnt: 5 },
    { d: '2026-12-03', op_type: 'ITEM:1', op_name: 'Acquiring', amount: -300, cnt: 2 },
    { d: '2026-12-03', op_type: 'NON_ITEM:54', op_name: 'Promotion', amount: -2150, cnt: 3 },
];
const items = P.build(wb, oz);
assert.strictEqual(P.pick(items, 'wb', 'fine').length, 1, 'WB: один штраф, нулевой отброшен');
assert.strictEqual(P.pick(items, 'wb', 'other').length, 2, 'WB прочее: хранение склеено в одну строку, плюс удержание');
assert.strictEqual(P.pick(items, 'wb', 'other').find((i) => i.title === 'Платное хранение').amt, 150, 'хранение за день сложено');
assert.strictEqual(P.pick(items, 'ozon', 'fine').length, 1, 'Ozon: штраф за брак');
assert.strictEqual(P.pick(items, 'ozon', 'other').length, 1, 'Ozon прочее: только продвижение (логистика и эквайринг не берём)');
assert.strictEqual(P.pick(items, 'all', 'fine').length, 2, 'Вместе: оба штрафа');
const days = P.byDay(P.pick(items, 'all', 'fine'), '2026-12-02', '2026-12-04');
assert.deepStrictEqual(days.map((d) => d.day), ['2026-12-04', '2026-12-03', '2026-12-02'], 'дни от новых к старым, пустые тоже');
assert.ok(Math.abs(days[0].total - 1163.61) < 0.01, 'сумма дня');
assert.strictEqual(days[1].items.length, 0, 'день без штрафов пустой');
const fines = P.pick(items, 'all', 'fine');
assert.strictEqual(P.newKeys(fines, []).length, 2, 'без истории всё новое');
assert.strictEqual(P.newKeys(fines, [fines[0].key]).length, 1, 'показанное не новое');
assert.strictEqual(P.initialSeen(fines, '2026-12-05').length, 0, 'первый заход: свежее остаётся новым');
assert.strictEqual(P.initialSeen(fines, '2026-12-20').length, 2, 'старше трёх дней считается показанным');
assert.strictEqual(P.fmt(1234567.4), '1 234 567');
console.log('nr-phone-pages: все проверки прошли');
// Разбор штрафов и сводка по отзывам
{
    const P = require('./nr-phone-pages.js'), a = require('assert');
    a.deepStrictEqual(P.topBy([{ mp: 'wb', title: 'A', amt: 5 }, { mp: 'wb', title: 'B', amt: 9 }, { mp: 'wb', title: 'A', amt: 6 }, { mp: 'oz', title: 'A', amt: 1 }], (i) => i.title).map((x) => [x.mp, x.t, x.amt]), [['wb', 'A', 11], ['wb', 'B', 9], ['oz', 'A', 1]], 'площадки не складываются');
    const s = P.revStats([{ rating: 5, status: 'published' }, { rating: 2, status: 'pending', reply_text: 'x' }, { rating: 0, status: 'none' }]);
    a.deepStrictEqual([s.n, s.avg, s.sent, s.wait, s.none], [2, 3.5, 1, 1, 1]);
    a.deepStrictEqual([1, 3, 5, 11, 21].map((n) => P.plural(n, ['штраф', 'штрафа', 'штрафов'])), ['1 штраф', '3 штрафа', '5 штрафов', '11 штрафов', '21 штраф']);
}
