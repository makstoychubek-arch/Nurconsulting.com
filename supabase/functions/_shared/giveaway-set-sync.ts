// Обмен раздачи (giveaway_sets) с листом Google «Раздачи Пижам»: чистый расчёт без сети и базы (проверяется тестом).
// Строки сопоставляются по колонке «ID» (X). Лист главный при одновременной правке (владелец, 30 ноября 2026), пока Алина работает с листом.

export const COL_KEYS = [
  'model', 'kind', 'tg_link', 'order_date', 'order_price', 'size', 'cash_paid', 'pickup_planned', 'pickup_fact', 'barcode', 'review_date', 'review_kind',
  'requisites', 'integration_date', 'payout_fact', 'review_published', 'responsible', 'keyword', 'payout_planned', 'filters', 'comment',
  'reels_views', 'reels_link', 'row_id', 'status', 'nick',
] as const;
export const ID_COL = COL_KEYS.indexOf('row_id'); // 23, колонка X
export const NCOLS = COL_KEYS.length; // 26, A..Z

export type Data = Record<string, string>;
export type DbRow = { id: string; row_id: string | null; pos: number | null; data: Data; sheet_hash: string | null; deleted_at?: string | null };
export type SheetRow = { row: number; cells: string[] };
export type Plan = {
  insertDb: Array<{ row_id: string; pos: number; data: Data; sheet_hash: string }>;
  updateDb: Array<{ id: string; data: Data; sheet_hash: string; pos: number }>;
  stamp: Array<{ id: string; sheet_hash: string; pos: number }>;
  deleteDb: string[];
  cellWrites: Array<{ row: number; col: number; value: string }>;
  append: Array<{ dbId: string; rowId: string; cells: string[] }>;
  conflicts: Array<{ row_id: string; fields: string[] }>;
};

const norm = (v: unknown): string => String(v ?? '').replace(/ /g, ' ').trim();

/** 26 ячеек строки листа (ID в колонке X) из данных базы. */
export function cellsOf(data: Data, rowId: string | null): string[] {
  return COL_KEYS.map((k) => (k === 'row_id' ? (rowId || '') : norm(data[k])));
}
/** Данные базы из ячеек листа (пустые не храним, ID отдельно). */
export function dataOf(cells: string[]): Data {
  const d: Data = {};
  COL_KEYS.forEach((k, i) => { if (k !== 'row_id') { const v = norm(cells[i]); if (v !== '') d[k] = v; } });
  return d;
}
export function padCells(cells: string[]): string[] { const c = cells.map(norm); while (c.length < NCOLS) c.push(''); return c.slice(0, NCOLS); }

/** Стабильный хэш ячеек (FNV-1a 32 бита): «что было в строке при прошлом обмене». */
export function hashCells(cells: string[]): string {
  let h = 0x811c9dc5;
  const s = cells.map(norm).join('');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export function hashData(data: Data, rowId: string | null): string { return hashCells(cellsOf(data, rowId)); }

function blank(cells: string[]): boolean { return cells.every((c, i) => i === ID_COL || c === ''); }

export function planSet(input: { sheet: SheetRow[]; db: DbRow[]; genId: () => string }): Plan {
  const plan: Plan = { insertDb: [], updateDb: [], stamp: [], deleteDb: [], cellWrites: [], append: [], conflicts: [] };
  const dbById = new Map<string, DbRow>();
  for (const r of input.db) if (r.row_id) dbById.set(r.row_id, r);
  const seen = new Set<string>();
  const used = new Set<string>([...dbById.keys()]);
  const newId = (): string => { let id = input.genId(); while (used.has(id)) id = input.genId(); used.add(id); return id; };

  for (const sr of input.sheet) {
    const cells = padCells(sr.cells);
    if (blank(cells) && !cells[ID_COL]) continue;
    let rowId = cells[ID_COL];
    if (!rowId) { rowId = newId(); plan.cellWrites.push({ row: sr.row, col: ID_COL, value: rowId }); cells[ID_COL] = rowId; }
    seen.add(rowId);
    const hs = hashCells(cells);
    const db = dbById.get(rowId);
    if (!db) { plan.insertDb.push({ row_id: rowId, pos: sr.row, data: dataOf(cells), sheet_hash: hs }); continue; }
    if (db.deleted_at) continue; // удалена на сайте: ниже очищаем строку листа
    const hd = hashData(db.data, rowId);
    const last = db.sheet_hash;
    if (hs === hd) { if (last !== hs || db.pos !== sr.row) plan.stamp.push({ id: db.id, sheet_hash: hs, pos: sr.row }); continue; }
    const sheetChanged = hs !== last, siteChanged = hd !== last;
    if (sheetChanged) {
      // лист главный: берём его строку; если правили и сайт, это конфликт (записываем, какие поля разошлись)
      if (siteChanged) {
        const sc = cellsOf(db.data, rowId);
        const fields = COL_KEYS.filter((_, i) => i !== ID_COL && sc[i] !== cells[i]) as string[];
        if (fields.length) plan.conflicts.push({ row_id: rowId, fields });
      }
      plan.updateDb.push({ id: db.id, data: dataOf(cells), sheet_hash: hs, pos: sr.row });
    } else {
      // изменил сайт: пишем в лист только отличающиеся ячейки
      const sc = cellsOf(db.data, rowId);
      sc.forEach((v, i) => { if (i !== ID_COL && v !== cells[i]) plan.cellWrites.push({ row: sr.row, col: i, value: v }); });
      plan.stamp.push({ id: db.id, sheet_hash: hd, pos: sr.row });
    }
  }

  const sheetRows = new Map<string, number>();
  for (const sr of input.sheet) { const id = norm(sr.cells[ID_COL]); if (id) sheetRows.set(id, sr.row); }

  for (const db of input.db) {
    if (db.deleted_at) {
      const row = db.row_id ? sheetRows.get(db.row_id) : undefined;
      if (row) for (let c = 0; c < NCOLS; c++) plan.cellWrites.push({ row, col: c, value: '' });
      plan.deleteDb.push(db.id);
      continue;
    }
    if (!db.row_id) {
      // создана на сайте и ещё не в листе: дописываем в конец
      const rowId = newId();
      plan.append.push({ dbId: db.id, rowId, cells: cellsOf(db.data, rowId) });
      continue;
    }
    if (!seen.has(db.row_id)) {
      // исчезла из листа: если на сайте не правили, убираем и в базе; если правили, возвращаем в лист
      if (db.sheet_hash && hashData(db.data, db.row_id) === db.sheet_hash) plan.deleteDb.push(db.id);
      else plan.append.push({ dbId: db.id, rowId: db.row_id, cells: cellsOf(db.data, db.row_id) });
    }
  }
  return plan;
}

/** Блоки графика и строки калькулятора из строк листа (для первичного импорта раздачи). */
export function scheduleFromRows(rows: Data[]): { blocks: Array<{ name: string; key: string; counts: Record<string, number> }> } {
  const byModel = new Map<string, { counts: Record<string, number>; keys: Map<string, number> }>();
  for (const d of rows) {
    const m = norm(d.model), date = norm(d.order_date);
    if (!m || !/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(date)) continue;
    const e = byModel.get(m) ?? { counts: {}, keys: new Map() };
    e.counts[date] = (e.counts[date] || 0) + 1;
    const k = norm(d.keyword); if (k) e.keys.set(k, (e.keys.get(k) || 0) + 1);
    byModel.set(m, e);
  }
  return {
    blocks: [...byModel.entries()].map(([name, e]) => ({ name, key: [...e.keys.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '', counts: e.counts })),
  };
}
