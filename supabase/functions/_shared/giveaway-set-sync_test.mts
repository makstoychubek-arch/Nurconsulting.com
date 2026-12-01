import assert from 'node:assert/strict';
import { COL_KEYS, ID_COL, NCOLS, cellsOf, dataOf, hashCells, hashData, planSet, scheduleFromRows, type DbRow } from './giveaway-set-sync.ts';

let n = 0; const gen = () => 'id' + (++n);
const row = (r: number, d: Record<string, string>, id = ''): { row: number; cells: string[] } => ({ row: r, cells: cellsOf(d, id) });
assert.equal(NCOLS, 26); assert.equal(ID_COL, 23); assert.equal(COL_KEYS[24], 'status');

// 1. Первый обмен: строки листа без ID получают ID и попадают в базу
let p = planSet({ sheet: [row(2, { model: 'A', order_date: '30.11.2026' }), row(3, { model: 'A', order_date: '30.11.2026', tg_link: '@x' }), row(4, {})], db: [], genId: gen });
assert.equal(p.insertDb.length, 2, 'пустая строка пропущена'); assert.equal(p.cellWrites.filter((w) => w.col === ID_COL).length, 2, 'ID записаны в лист');
assert.equal(p.insertDb[1].data.tg_link, '@x'); assert.equal(p.insertDb[0].pos, 2);

// 2. Ничего не менялось: только метка
const mk = (id: string, d: Record<string, string>, hashOfLast: string | null = null, pos = 2): DbRow => ({ id: 'db-' + id, row_id: id, pos, data: d, sheet_hash: hashOfLast ?? hashData(d, id) });
const d1 = { model: 'A', order_date: '30.11.2026' };
p = planSet({ sheet: [row(2, d1, 'r1')], db: [mk('r1', d1)], genId: gen });
assert.deepEqual([p.insertDb.length, p.updateDb.length, p.cellWrites.length, p.stamp.length], [0, 0, 0, 0]);

// 3. Изменил лист (Алина записала логин): база обновляется
const d2 = { ...d1, tg_link: '@alina', status: 'Условия отправлены' };
p = planSet({ sheet: [row(2, d2, 'r1')], db: [mk('r1', d1)], genId: gen });
assert.equal(p.updateDb.length, 1); assert.equal(p.updateDb[0].data.tg_link, '@alina'); assert.equal(p.conflicts.length, 0);

// 4. Изменил сайт (менеджер вписал размер): в лист уходят только отличающиеся ячейки
const dSite = { ...d1, size: '42' };
p = planSet({ sheet: [row(2, d1, 'r1')], db: [{ ...mk('r1', d1), data: dSite }], genId: gen });
assert.deepEqual(p.cellWrites, [{ row: 2, col: COL_KEYS.indexOf('size'), value: '42' }]); assert.equal(p.updateDb.length, 0);

// 5. Правили и лист, и сайт: лист главный, конфликт записан
p = planSet({ sheet: [row(2, { ...d1, size: '44' }, 'r1')], db: [{ ...mk('r1', d1), data: { ...d1, size: '42' } }], genId: gen });
assert.equal(p.updateDb[0].data.size, '44'); assert.deepEqual(p.conflicts, [{ row_id: 'r1', fields: ['size'] }]);

// 6. Строка создана на сайте: дописывается в конец листа с ID
p = planSet({ sheet: [], db: [{ id: 'db-new', row_id: null, pos: 9, data: d1, sheet_hash: null }], genId: gen });
assert.equal(p.append.length, 1); assert.equal(p.append[0].cells[ID_COL], p.append[0].rowId);

// 7. Строку убрали на сайте (метка удаления): ячейки листа очищаются, строка удаляется в базе
p = planSet({ sheet: [row(5, d1, 'r1')], db: [{ ...mk('r1', d1), deleted_at: '2026-12-01' }], genId: gen });
assert.equal(p.cellWrites.length, NCOLS); assert.ok(p.cellWrites.every((w) => w.row === 5 && w.value === '')); assert.deepEqual(p.deleteDb, ['db-r1']);

// 8. Строка исчезла из листа: если на сайте не правили, убираем; если правили, возвращаем в лист
p = planSet({ sheet: [], db: [mk('r1', d1)], genId: gen }); assert.deepEqual(p.deleteDb, ['db-r1']);
p = planSet({ sheet: [], db: [{ ...mk('r1', d1), data: { ...d1, size: '42' } }], genId: gen }); assert.equal(p.append.length, 1); assert.equal(p.deleteDb.length, 0);

// 9. Дубли ID не создаются, пробелы и неразрывные пробелы не считаются правкой
assert.equal(hashCells(['2 974', 'a']), hashCells(['2 974 ', 'a']));
n = 0; p = planSet({ sheet: [row(2, d1), row(3, d1)], db: [], genId: ((): (() => string) => { const q = ['same', 'same', 'other']; return () => q.shift() ?? 'z' + Math.random(); })() }); assert.equal(new Set(p.insertDb.map((x) => x.row_id)).size, 2, 'ID уникальны');

// 10. Импорт: график по строкам листа
const sc = scheduleFromRows([{ model: 'M', order_date: '30.11.2026', keyword: 'k1' }, { model: 'M', order_date: '30.11.2026', keyword: 'k1' }, { model: 'M', order_date: '01.12.2026' }, { model: 'X', order_date: 'мусор' }]);
assert.deepEqual(sc.blocks, [{ name: 'M', key: 'k1', counts: { '30.11.2026': 2, '01.12.2026': 1 } }]);
assert.deepEqual(dataOf(cellsOf({ model: 'A', status: 'Корзина' }, 'z')), { model: 'A', status: 'Корзина' });
console.log('giveaway-set-sync_test: ok');
