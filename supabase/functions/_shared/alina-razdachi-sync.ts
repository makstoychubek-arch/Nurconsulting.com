/**
 * Запись прогресса клиента в его размеченную строку листа «Раздачи» (режим ALINA_RAZDACHI_ROWS=1).
 * Строки не добавляются, чужие значения не перезаписываются, результат пишется в журнал событий.
 */
import { type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { secretOrEnv } from './integration-secrets.ts';
import { googleAccessToken } from './alina-google-auth.ts';
import { getLastRazdachi, resolveActiveSheet } from './alina-sheet-plan.ts';
import {
  advanceBookingDayOn,
  colLetter,
  claimFreeRow,
  claimReservedRow,
  findClientRows,
  freeSlots,
  normModel,
  normTg,
  parseRazdachiSheet,
  type RazSheet,
  type SheetIO,
  todayMskKey,
  tooLateForToday,
  lateExceptionOn,
  setLateException,
  writeClientRow,
} from './alina-razdachi.ts';

type Lead = {
  id: string;
  chat_id?: number | null;
  username?: string | null;
  product_name?: string | null;
  order_price?: string | null;
  cashback_pct?: number | string | null;
  pickup_at?: string | null;
  review_planned_at?: string | null;
  review_note?: string | null;
  notes?: string | null;
  bank_details?: string | null;
  status?: string | null;
  keyword?: string | null;
  reels_url?: string | null;
  sheet_row?: number | null;
  sheet_target?: string | null;
  screens_done?: string | null;
};

const TARGET_PREFIX = 'razdachi|';

async function sheetsFetch(url: string, token: string, init?: RequestInit): Promise<Response | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers || {}) },
    }).catch(() => null);
    if (res && res.status !== 429 && res.status < 500) return res;
    if (attempt === 0) await new Promise((r) => setTimeout(r, 1200)); // квота или сбой Google: одна повторная попытка
  }
  return null;
}

function sheetIO(sheetId: string, token: string): SheetIO {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values`;
  return {
    async read(range) {
      const res = await sheetsFetch(`${base}/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`, token);
      if (!res?.ok) return null;
      return ((await res.json().catch(() => null))?.values as string[][] | undefined) ?? [];
    },
    async batchWrite(updates) {
      const res = await sheetsFetch(`${base}:batchUpdate`, token, {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: updates.map((u) => ({ range: u.range, values: [[u.value]] })),
        }),
      });
      return Boolean(res?.ok);
    },
  };
}

/** Поля Алины для строки блогера. Модель, вид, ТГ и дата уже в строке и не пишутся. */
const RU_MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** Дата получения со скрина заказа («27 ноября», «27.11») → дд.мм.гггг. Пустая строка, если даты нет. */
export function parseDeliveryDate(text: string | null | undefined, now = Date.now()): string {
  const t = String(text ?? '').toLowerCase();
  const year = new Date(now + 3 * 3600_000).getUTCFullYear();
  let m = t.match(/(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/);
  if (m) return `${m[1].padStart(2, '0')}.${String(RU_MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}.${year}`;
  m = t.match(/(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?/);
  if (m) return `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}.${m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : m[3]) : year}`;
  return '';
}

/** Дата интеграции из сообщения: «интеграция 28.11», «выйду 28 ноября», «выложу завтра». loose: годится и просто дата («28.11», «завтра»). Пусто, если даты нет. */
import { weekdayDate } from './alina-dates.ts';

export function parseIntegrationDate(text: string | null | undefined, loose = false, now = Date.now()): string {
  const t = String(text ?? '').toLowerCase().replace(/ё/g, 'е');
  const ctx = /(интеграц|выйд|выход|выложу|опубликую|опубликовать|разместлю|размещу|рилс|рилз|reels|сторис|ролик)/.test(t);
  if (!ctx && !loose) return '';
  const day = (n: number) => {
    const d = new Date(now + 3 * 3600_000 + n * 86400_000);
    return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
  };
  if (/послезавтра/.test(t)) return day(2);
  if (/завтра/.test(t)) return day(1);
  if (/сегодня/.test(t)) return day(0);
  const wd = weekdayDate(t, now);
  if (wd) return wd;
  return parseDeliveryDate(t, now);
}

/** Прибавляет дни к дате дд.мм.гггг. */
export function addDaysKey(dateKey: string, n: number): string {
  const [d, m, y] = dateKey.split('.').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${String(t.getUTCDate()).padStart(2, '0')}.${String(t.getUTCMonth() + 1).padStart(2, '0')}.${t.getUTCFullYear()}`;
}

/** Статус заявки Алины в колонке «Статус» таблицы. Пустое значение: в таблицу не пишем. */
export function sheetStatusOf(status: string | null | undefined): string {
  switch (String(status || '')) {
    case 'tz_sent': return 'Условия отправлены';
    case 'key_sent': case 'wait_product': case 'ask_filters': return 'Ищет товар';
    case 'wait_cart': case 'wait_order': return 'Корзина';
    case 'wait_size': case 'wait_bank': case 'wait_integration': return 'Заказ оформлен';
    case 'wait_pickup': return 'Ждёт получения';
    case 'wait_shk': return 'Забрал';
    case 'wait_review': return 'ШК получен';
    case 'wait_reels': case 'done': return 'Отзыв на согласовании';
    default: return '';
  }
}

export function leadFields(lead: Lead & { order_received_at?: string | null }): Record<string, string> {
  return {
    price: String(lead.order_price ?? '').replace(/\D/g, ''), // только сумма заказа, без «₽» и пробелов
    pickup_plan: '', // «Примерная дата забора» = дата заказа + 3 дня, считается при записи (syncLeadToRazdachiRow)
    size: String(lead.notes ?? '').match(/размер:(\S+)/)?.[1]?.replace(/_/g, ' ') ?? '',
    // Фактическая дата забора ставится только когда клиент подтвердил получение (этап «фото ШК» и дальше)
    status: sheetStatusOf(lead.status),
    pickup_fact: ['wait_shk', 'wait_review', 'wait_reels', 'done'].includes(String(lead.status)) ? parseDeliveryDate(lead.pickup_at) : '',
    shk: String(lead.screens_done ?? '').split(',').includes('shk') ? 'Да' : '',
    review_date: '', // дату публикации отзыва по умолчанию ставит сумма заказа + 3 дня, дальше её двигает менеджер
    integration: String(lead.notes ?? '').match(/интеграция:(\S+)/)?.[1] ?? '',
    review_kind: '', // вид отзыва и «опубликован» заполняет менеджер сам
    published: '',
    requisites: lead.order_received_at ? String(lead.bank_details ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) : '',
    responsible: 'Алина',
    key: String(lead.keyword ?? ''),
    reels: String(lead.reels_url ?? ''),
  };
}

/** Строки клиента на сегодня по последнему разбору листа. unavailable = лист ещё не читали или он не разобран. */
export function clientRowsToday(username: string | undefined | null): { state: 'unavailable' } | { state: 'ok'; rows: ReturnType<typeof findClientRows> } {
  const cached = getLastRazdachi();
  if (!cached) return { state: 'unavailable' };
  return { state: 'ok', rows: findClientRows(cached.sheet, username, todayMskKey()) };
}

export async function syncLeadToRazdachiRow(db: SupabaseClient, leadId: string): Promise<void> {
  const { data } = await db.from('alina_selfbuy_leads').select('*').eq('id', leadId).maybeSingle();
  const lead = data as Lead | null;
  if (!lead) return;
  const event = (type: string, payload: Record<string, unknown>) =>
    db.from('alina_selfbuy_events').insert({ lead_id: lead.id, chat_id: lead.chat_id ?? null, event_type: type, payload })
      .then(() => undefined, () => undefined);

  const tg = normTg(lead.username);
  if (!tg || !lead.product_name) {
    await event('razdachi_skip', { reason: !tg ? 'no_username' : 'no_model' });
    return;
  }
  const active = await resolveActiveSheet(db);
  const saJson = await secretOrEnv('GOOGLE_SERVICE_ACCOUNT_JSON');
  const cached = getLastRazdachi();
  if (!active?.sheet_id || !saJson) {
    await event('razdachi_skip', { reason: 'sheet_unavailable' });
    return;
  }

  // Дата строки: сохранённая при первой записи (клиент может дописывать данные в следующие дни), иначе сегодняшняя.
  const stored = lead.sheet_target?.startsWith(TARGET_PREFIX) ? lead.sheet_target.split('|') : null;
  const tab = stored?.[1] || (active.cabinet_key === 'mars' ? 'Раздачи Пижам' : (Deno.env.get('ALINA_LEADS_TAB') || 'Раздачи').trim());
  const date = stored?.[2] || todayMskKey();
  try {
    const token = await googleAccessToken(saJson);
    const io = sheetIO(active.sheet_id, token);
    let sheet = cached?.sheetId === active.sheet_id ? cached.sheet : null;
    if (!sheet) {
      const values = await io.read(`'${tab.replace(/'/g, "''")}'!A1:AZ2000`);
      sheet = values ? parseRazdachiSheet(values) : null;
    }
    if (!sheet) {
      await event('razdachi_skip', { reason: 'sheet_unavailable' });
      return;
    }
    const candidates = sheet.rows.filter((r) =>
      r.tg === tg && r.date === date && normModel(r.model) === normModel(lead.product_name)
    );
    if (!candidates.length && !stored) {
      await event('razdachi_unmatched', { username: tg, model: lead.product_name, date });
      return;
    }
    const res = await writeClientRow(
      io, tab, sheet,
      { tg, model: lead.product_name, date, hintRow: lead.sheet_row ?? candidates[0]?.row },
      { ...leadFields(lead), ...(lead.order_price ? { pickup_plan: (lead.notes || '').match(/забор:(\d{2}\.\d{2}\.\d{4})/)?.[1] || addDaysKey(date, 3), review_date: addDaysKey(date, 3), payout_plan: addDaysKey(date, 3) } : {}) },
    );
    if (res.row) {
      await db.from('alina_selfbuy_leads').update({
        sheet_row: res.row, sheet_target: `${TARGET_PREFIX}${tab}|${date}`,
      }).eq('id', lead.id);
    }
    await event(res.status === 'written' || res.status === 'unchanged' ? 'razdachi_write' : 'razdachi_write_problem', {
      status: res.status, row: res.row ?? null, written: res.written, conflicts: res.conflicts,
    });
  } catch {
    console.error('[alina-razdachi] write failed');
    await event('razdachi_write_problem', { status: 'error' });
  }
}

// ── Места и бронь (владелец, 24 ноября 2026) ──
export type PlaceResult =
  | { kind: 'have' | 'claimed'; row: number; date: string; keyword: string | null }
  | { kind: 'later'; date: string; model: string }
  | { kind: 'none' }
  | { kind: 'unavailable' };

async function placeSource(db: SupabaseClient) {
  const active = await resolveActiveSheet(db);
  const saJson = await secretOrEnv('GOOGLE_SERVICE_ACCOUNT_JSON');
  if (!active?.sheet_id || !saJson) return null;
  const tab = active.cabinet_key === 'mars' ? 'Раздачи Пижам' : (Deno.env.get('ALINA_LEADS_TAB') || 'Раздачи').trim();
  return { tab, sheetId: active.sheet_id, saJson };
}

async function placeCtx(db: SupabaseClient) {
  const source = await placeSource(db);
  const cached = getLastRazdachi();
  return source && cached?.sheetId === source.sheetId ? { ...source, sheet: cached.sheet } : null;
}

async function readBookingSheet(db: SupabaseClient) {
  const source = await placeSource(db);
  if (!source) return null;
  const io = sheetIO(source.sheetId, await googleAccessToken(source.saJson));
  const fresh = await io.read(`'${source.tab.replace(/'/g, "''")}'!A1:AZ2000`);
  const sheet = fresh && parseRazdachiSheet(fresh);
  return sheet ? { ...source, io, sheet } : null;
}

export async function readBookingAvailability(db: SupabaseClient): Promise<RazSheet | null> {
  return (await readBookingSheet(db))?.sheet ?? null;
}

async function claimRegisteredRow(
  db: SupabaseClient,
  io: SheetIO,
  tab: string,
  sheet: RazSheet,
  lead: Lead,
  row: RazSheet['rows'][number],
  tg: string,
): Promise<'claimed' | 'taken' | 'failed'> {
  const target = `${TARGET_PREFIX}${tab}|${row.date}`;
  const result = await claimReservedRow(io, tab, sheet, row, tg, {
    async acquire() {
      const { error } = await db.from('alina_sheet_reservations')
        .insert({ sheet_target: target, sheet_row: row.row, lead_id: lead.id, order_day: row.date });
      return error ? error.code === '23505' ? 'taken' : 'failed' : 'reserved';
    },
    async release() {
      await db.from('alina_sheet_reservations').delete().eq('sheet_target', target).eq('sheet_row', row.row).eq('lead_id', lead.id);
    },
  });
  if (result === 'claimed') await db.from('alina_selfbuy_events').insert({
    lead_id: lead.id, chat_id: lead.chat_id ?? null, event_type: 'slot_booked',
    payload: { model: row.model, date: row.date, row: row.row },
  });
  return result;
}

type RowBooking =
  | { kind: 'claimed' | 'have'; row: number; target: string; keyword: string | null }
  | { kind: 'taken'; next: { model: string; date: string } | undefined }
  | { kind: 'failed' };

async function claimOn(db: SupabaseClient, lead: Lead, model: string, date: string): Promise<RowBooking> {
  const tg = normTg(lead.username);
  if (!tg || !model) return { kind: 'failed' };
  const ctx = await readBookingSheet(db);
  if (!ctx) return { kind: 'failed' };
  const { io, sheet, tab } = ctx;
  const today = todayMskKey();
  const k = normModel(model);
  const slots = freeSlots(sheet, today, 14).filter((slot) => normModel(slot.model) === k);
  const next = slots.find((slot) => slot.date !== today && slot.date !== date);
  const taken = { kind: 'taken', next } as const;
  if (date === today ? tooLateForToday() : date !== advanceBookingDayOn()) return taken;
  const target = `${TARGET_PREFIX}${tab}|${date}`;
  const success = (row: RazSheet['rows'][number], kind: 'claimed' | 'have'): RowBooking => {
    const cached = getLastRazdachi();
    const cachedRow = cached?.sheetId === ctx.sheetId
      ? cached.sheet.rows.find((entry) => entry.row === row.row && entry.date === date && normModel(entry.model) === k)
      : undefined;
    if (cachedRow) cachedRow.tg = tg;
    const keyword = sheet.col.key == null ? null : String(row.cells[sheet.col.key] ?? '').trim() || null;
    return { kind, row: row.row, target, keyword };
  };
  const own = sheet.rows.find((r) => r.tg === tg && r.date === date && normModel(r.model) === k);
  if (own) {
    const { data: registered, error } = await db.from('alina_sheet_reservations').upsert(
      { sheet_target: target, sheet_row: own.row, lead_id: lead.id, order_day: date },
      { onConflict: 'sheet_target,sheet_row', ignoreDuplicates: true },
    ).select('lead_id').maybeSingle();
    if (error) return { kind: 'failed' };
    if (!registered) {
      const existing = await db.from('alina_sheet_reservations').select('lead_id')
        .eq('sheet_target', target).eq('sheet_row', own.row).maybeSingle();
      if (existing.error || existing.data?.lead_id !== lead.id) return { kind: 'failed' };
    }
    return success(own, 'have');
  }

  const free = slots.find((slot) => slot.date === date);
  const { data: pending, error: lookupError } = await db.from('alina_sheet_reservations').select('sheet_row')
    .eq('sheet_target', target).eq('lead_id', lead.id).eq('order_day', date).maybeSingle();
  if (lookupError) return { kind: 'failed' };
  if (pending) {
    const previous = free?.rows.find((row) => row.row === pending.sheet_row);
    if (!previous) return { kind: 'failed' };
    const retry = await claimFreeRow(io, tab, sheet, previous, tg);
    if (retry.status !== 'claimed') return { kind: 'failed' };
    await db.from('alina_selfbuy_events').insert({ lead_id: lead.id, chat_id: lead.chat_id ?? null, event_type: 'slot_booked', payload: { model, date, row: previous.row } });
    return success(previous, 'claimed');
  }
  for (const row of (free?.rows ?? []).slice(0, 3)) {
    const result = await claimRegisteredRow(db, io, tab, sheet, lead, row, tg);
    if (result === 'taken') continue;
    return result === 'claimed' ? success(row, 'claimed') : { kind: 'failed' };
  }
  return taken;
}

/** Берёт место на сегодня сразу; если мест нет, возвращает ближайшую дату со свободным местом. */
export async function takePlaceToday(db: SupabaseClient, lead: Lead, model: string): Promise<PlaceResult> {
  const today = todayMskKey();
  const result = await claimOn(db, lead, model, today);
  if (result.kind === 'failed') return { kind: 'unavailable' };
  if (result.kind === 'taken') {
    return result.next ? { kind: 'later', model: result.next.model, date: result.next.date } : { kind: 'none' };
  }
  const { error } = await db.from('alina_selfbuy_leads').update({
    sheet_target: result.target, sheet_row: result.row,
  }).eq('id', lead.id);
  if (error) return { kind: 'unavailable' };
  if (result.kind === 'claimed' && lateExceptionOn()) {
    // Исключение разовое: место взято, выключаем его и не трогаем этого клиента автосбросом и напоминаниями.
    await db.from('alina_settings').delete().eq('key', 'lateException').then(() => undefined, () => undefined);
    const { data: sk } = await db.from('alina_settings').select('value').eq('key', 'nudgeSkip').maybeSingle();
    const list = Array.isArray(sk?.value) ? (sk!.value as string[]) : [];
    const me = String(lead.username || '').replace(/^@/, '').toLowerCase();
    if (me && !list.map((x) => String(x).toLowerCase()).includes(me)) {
      await db.from('alina_settings').upsert({ key: 'nudgeSkip', value: [...list, me] }).then(() => undefined, () => undefined);
    }
    setLateException(false);
  }
  return { kind: result.kind, row: result.row, date: today, keyword: result.keyword };
}

/**
 * Освободить место клиента (очистить логин в «Ссылка ТГ»): только его строки без заказа (цены нет), ближайшая по дате.
 * Нужен, когда клиент так и не смог найти товар и мы извинились. Возвращает номер освобождённой строки или null.
 */
export async function releaseClientPlace(db: SupabaseClient, lead: Lead): Promise<number | null> {
  const ctx = await placeCtx(db);
  const tg = normTg(lead.username);
  if (!ctx || !tg) return null;
  const io = sheetIO(ctx.sheetId, await googleAccessToken(ctx.saJson));
  const fresh = await io.read(`'${ctx.tab.replace(/'/g, "''")}'!A1:AZ2000`);
  const sheet = fresh && parseRazdachiSheet(fresh);
  if (!sheet || sheet.col.price == null) return null;
  const date = lead.sheet_target?.split('|')[2] || todayMskKey();
  const mine = sheet.rows.filter((r) => r.tg === tg && r.date === date &&
    (!lead.product_name || normModel(r.model) === normModel(lead.product_name)) && !String(r.cells[sheet.col.price] ?? '').trim());
  const target = mine.length === 1 ? mine[0] : null;
  if (!target) return null;
  const q = `'${ctx.tab.replace(/'/g, "''")}'`;
  // Вместе с логином убираем даты-заготовки (публикация отзыва и плановая выплата), иначе строка перестанет считаться свободной.
  const clears = [{ range: `${q}!${colLetter(sheet.col.tg)}${target.row}`, value: '' }];
  for (const f of ['review_date', 'payout_plan', 'status']) if (sheet.col[f] != null) clears.push({ range: `${q}!${colLetter(sheet.col[f])}${target.row}`, value: '' });
  if (!await io.batchWrite(clears)) return null;
  const unlocked = await db.from('alina_sheet_reservations').delete()
    .eq('sheet_target', `${TARGET_PREFIX}${ctx.tab}|${target.date}`).eq('sheet_row', target.row).eq('lead_id', lead.id);
  if (unlocked.error) return null;
  const cached = ctx.sheet.rows.find((r) => r.row === target.row);
  if (cached) cached.tg = '';
  await db.from('alina_selfbuy_events').insert({ lead_id: lead.id, chat_id: lead.chat_id ?? null, event_type: 'slot_released', payload: { row: target.row, date: target.date, model: target.model, reason: 'not_found' } }).then(() => undefined, () => undefined);
  return target.row;
}

/** Перенести «Дату публикации отзыва» клиента на другую дату (по его просьбе и после его согласия). Возвращает номер строки или null. */
export async function moveReviewDate(db: SupabaseClient, lead: Lead, newDate: string): Promise<number | null> {
  const ctx = await placeCtx(db);
  const tg = normTg(lead.username);
  if (!ctx || !tg || !lead.product_name) return null;
  const io = sheetIO(ctx.sheetId, await googleAccessToken(ctx.saJson));
  const fresh = await io.read(`'${ctx.tab.replace(/'/g, "''")}'!A1:AZ2000`);
  const sheet = (fresh && parseRazdachiSheet(fresh)) || ctx.sheet;
  if (sheet.col.review_date == null) return null;
  const mine = sheet.rows.filter((r) => r.tg === tg && normModel(r.model) === normModel(lead.product_name || ''));
  const target = mine.sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!target) return null;
  const q = `'${ctx.tab.replace(/'/g, "''")}'`;
  if (!await io.batchWrite([{ range: `${q}!${colLetter(sheet.col.review_date)}${target.row}`, value: newDate }])) return null;
  await db.from('alina_selfbuy_events').insert({ lead_id: lead.id, chat_id: lead.chat_id ?? null, event_type: 'review_date_moved', payload: { row: target.row, date: newDate } }).then(() => undefined, () => undefined);
  return target.row;
}

/** Бронь на выбранную дату по согласию клиента. */
export async function bookPlace(db: SupabaseClient, lead: Lead, model: string, date: string): Promise<'claimed' | 'taken' | 'failed'> {
  const result = await claimOn(db, lead, model, date);
  if (result.kind === 'taken' || result.kind === 'failed') return result.kind;
  const { error } = await db.from('alina_selfbuy_leads').update({
    product_name: model, keyword: result.keyword, sheet_target: result.target, sheet_row: result.row,
  }).eq('id', lead.id);
  return error ? 'failed' : 'claimed';
}

export { parseRazdachiSheet };
