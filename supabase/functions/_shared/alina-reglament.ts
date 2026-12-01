// Регламент Алины (docs/alina-reglament.md): единая таблица шагов и чистые правила. 30 ноября 2026.
// Таблица шагов — единственный источник для статуса в листе и для приёма ручного статуса (alina-status-watch).

export interface Step { status: string; sheet: string; alina: boolean }

/** Порядок шагов заявки и статус в листе. alina=false: дальше ведут люди, Алина молчит. */
export const STEPS: Step[] = [
  { status: 'closed', sheet: 'Записан', alina: true },
  { status: 'tz_sent', sheet: 'Условия отправлены', alina: true },
  { status: 'key_sent', sheet: 'Ищет товар', alina: true },
  { status: 'wait_product', sheet: 'Ищет товар', alina: true },
  { status: 'ask_filters', sheet: 'Ищет товар', alina: true },
  { status: 'wait_cart', sheet: 'Корзина', alina: true },
  { status: 'wait_order', sheet: 'Корзина', alina: true },
  { status: 'wait_size', sheet: 'Заказ оформлен', alina: true },
  { status: 'wait_bank', sheet: 'Заказ оформлен', alina: true },
  { status: 'wait_integration', sheet: 'Заказ оформлен', alina: true },
  { status: 'wait_pickup', sheet: 'Ждёт получения', alina: false },
  { status: 'wait_shk', sheet: 'Забрал', alina: false },
  { status: 'wait_review', sheet: 'ШК получен', alina: false },
  { status: 'wait_reels', sheet: 'Отзыв на согласовании', alina: false },
  { status: 'done', sheet: 'Отзыв на согласовании', alina: false },
];

/** Статус заявки → статус в листе («closed» в лист не пишем, это «Записан» только при ручной простановке). */
export function sheetStatusOfStep(status: string | null | undefined): string {
  const s = String(status || '');
  if (s === 'closed') return '';
  return STEPS.find((x) => x.status === s)?.sheet ?? '';
}

/** Статус из листа → шаг заявки (для ручной смены менеджером). «Заказ оформлен» решается по данным заявки отдельно. */
export function stepOfSheetStatus(sheet: string): string {
  if (sheet === 'Заказ оформлен') return '';
  return STEPS.find((x) => x.sheet === sheet)?.status ?? '';
}

/** Алина ведёт заявку? После «Ждёт получения» не отвечаем (post_order_ignored). */
export function alinaOwnsStep(status: string | null | undefined): boolean {
  const st = STEPS.find((x) => x.status === String(status || ''));
  return st ? st.alina : true;
}

/** Куда вести «Заказ оформлен» по данным заявки. */
export function orderPlacedStep(notes: string | null, bank: string | null): string {
  const hasSize = /размер:\S+/.test(notes || ''), hasInt = /интеграция:\S+/.test(notes || '');
  return !hasSize ? 'wait_size' : !bank ? 'wait_bank' : !hasInt ? 'wait_integration' : 'wait_pickup';
}

/**
 * Бронь на дату bookedDate (ДД.ММ.ГГГГ) при сегодняшней дате todayKey: что делать.
 * start: место на сегодня, сразу ТЗ; later: «напишите в этот день»; none: даты нет.
 */
export function bookedAction(bookedDate: string | null | undefined, todayKey: string, tooLate: boolean): 'start' | 'later' | 'none' {
  if (!bookedDate) return 'none';
  return bookedDate === todayKey && !tooLate ? 'start' : 'later';
}

/** Фразы, которых Алина не должна говорить клиенту (регламент, раздел 6). */
export const FORBIDDEN: { re: RegExp; why: string }[] = [
  { re: /кэшб[эе]к/i, why: 'только бартер' },
  { re: /бартер.{0,20}не открывали/i, why: 'только бартер' },
];

export function forbiddenReason(text: string): string | null {
  for (const f of FORBIDDEN) if (f.re.test(text)) return f.why;
  return null;
}

/**
 * Ответ клиента «да» на предложение места на сегодня: что делать по состоянию листа.
 * start: место за клиентом или свободно; not_in_time: лист прочитан и места нет; unknown: листа в памяти нет, «не успели» говорить нельзя.
 * (Ошибка 1 декабря 2026: «да» пришло в «холодную» функцию без прочитанного листа, и клиентка с местом получила «вы не успели».)
 */
export function expectedYesDecision(i: { sheetKnown: boolean; holds: boolean; free: boolean }): 'start' | 'not_in_time' | 'unknown' {
  if (i.holds || i.free) return 'start';
  return i.sheetKnown ? 'not_in_time' : 'unknown';
}

/** Предложение «Берёте?» / «Напишите «да»» по конкретной модели: ответ «да» на него должен выполняться (ожидание `expect`). */
export function offersYes(text: string): boolean {
  return /(?<![а-яё])бер[её]те\?|напишите\s*«?да»?\s*,?\s*и\s*пришлю/i.test(String(text || ''));
}

/** Реплика-вопрос про модель («какую модель…», «какую выберете», «берёте?»), которая может зациклиться. */
export function isModelPrompt(text: string): boolean {
  return /какую\s+(?:модель|выберете)|выберите\s+(?:одну|модель)|(?<![а-яё])бер[её]те\?/i.test(String(text || ''));
}

/**
 * Карусель: Алина уже дважды за последние минуты спрашивала про модель, а клиент всё отвечает.
 * Третий такой же вопрос не шлём: передаём менеджеру (ошибка 28, 1 декабря 2026, клиентка @Iraland).
 */
export function isModelPromptLoop(previousAlinaTexts: string[], next: string): boolean {
  return isModelPrompt(next) && previousAlinaTexts.filter(isModelPrompt).length >= 2;
}

/**
 * Клиент отказывается («Отказ», «не актуально», «передумала», «не буду»): короткое сообщение, где отказ главное.
 * Алина тогда молча освобождает место и больше не пишет (владелец, 1 декабря 2026, @amariya_22: на «Отказ» Алина ответила ключом).
 */
export function isRefusal(text: string): boolean {
  const t = String(text || '').replace(/\s*\(в ответ на[\s\S]*$/, '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!t || t.length > 45) return false;
  return /(?:^|[^а-я])(?:отказ\S*|не\s+актуальн\S*|неактуальн\S*|передума\S*|не\s+хочу|не\s+буду|отмен\S*|не\s+интересно|не\s+нужно\s+уже|уже\s+не\s+надо)(?![а-я])/.test(t);
}

/**
 * Фразы-отказы клиенту («мест нет», «все заняты», «вы не успели», «места закончились»). Владелец 1 декабря 2026: из-за ложных отказов клиенты уходят,
 * поэтому Алина их не пишет вообще: вместо отказа «Секунду, уточню у менеджера», а решает менеджер.
 */
export function isNoPlaceText(text: string): boolean {
  return /(?:мест(?:а|о)?\s+(?:уже\s+)?(?:нет|закончил\S*|не\s+осталос\S*)|нет\s+(?:свободных\s+)?мест|(?:все|всё)\s+(?:места\s+)?(?:занят\S*|расписан\S*)|места\s+(?:все\s+)?заняты|не\s+успели|мест\s+на\s+ближайшие|мест\s+не\s+осталось)/i.test(String(text || ''));
}
