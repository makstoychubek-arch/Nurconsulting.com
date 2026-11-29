export const ORDER_DEADLINE = '23:50';
export const ORDER_DEADLINE_MIN = 23 * 60 + 50;
export const OWNER_PAUSE_MS = 2 * 60_000;
export const HUMAN_PAUSE_MS = 3 * 3600_000;

export function moscowDay(now: number): string {
  return new Date(now + 3 * 3600_000).toISOString().slice(0, 10).split('-').reverse().join('.');
}

export function orderReminderDue(mskMinutes: number): boolean {
  return mskMinutes >= ORDER_DEADLINE_MIN - 30 && mskMinutes < ORDER_DEADLINE_MIN;
}

export function orderDeadlineText(date?: string | null): string {
  const label = date?.match(/\b\d{1,2}\.\d{2}(?:\.\d{4})?\b/)?.[0];
  return label ? `${label} до ${ORDER_DEADLINE} МСК` : `в указанную дату до ${ORDER_DEADLINE} МСК`;
}

export function plainReply(text: string): string {
  return text.replace(/\s*\(в ответ на[\s\S]*$/, '').trim();
}

export function isTermAcceptance(text: string, afterTermsPrompt: boolean): boolean {
  const t = plainReply(text).toLowerCase().replace(/[^\p{L}\p{N}\s?]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (/^(?:я )?(?:соглас(?:на|ен)(?: с условиями| на условия)?|принимаю условия|условия (?:подходят|устраивают))$/.test(t)) return true;
  return afterTermsPrompt && /^(?:да(?: давайте)?|давайте|хорошо(?: давайте)?|ок(?:ей)?|условия прочита(?:ла|л)|вс[её] устраивает)$/.test(t);
}

export function isBookingAcceptance(text: string): boolean {
  const t = plainReply(text).toLowerCase().replace(/[^\p{L}\p{N}\s?]/gu, ' ').replace(/\s+/g, ' ').trim();
  return /^(?:да(?: давайте| бронируйте| запишите)?|давайте|хорошо(?: давайте)?|ок(?:ей)?|согласна|согласен|беру|подходит|бронируйте|запишите|забронируйте|ага|угу)$/.test(t);
}

export function asksForSearch(text: string): boolean {
  const t = plainReply(text).toLowerCase();
  return /(?:^|[^а-яё])(?:ключ(?:ик|евое слово)?|поисковый запрос|где (?:искать|найти)|как найти|ссылк[уаи]|фильтр[ыа]?)(?![а-яё])/i.test(t);
}

export function wantsTomorrow(text: string): boolean {
  return /(?:на|а|можно|хочу|места)\s+завтра|завтра\s+(?:есть|буд|можно|запиш|забронир)/i.test(plainReply(text));
}

export function isPriceQuestion(text: string): boolean {
  return /(?:^|\s)(?:цена|сколько стоит|какая стоимость)(?:\s|[?!.]|$)/i.test(plainReply(text));
}

export function waitlistOfferText(model: string): string {
  return `Освободилось место на сегодня: ${model.replace(/^Пижама\s+/i, '')} 🙌 Заказать нужно сегодня до ${ORDER_DEADLINE} МСК. Берёте?`;
}

export function humanPauseActive(requestedAt: string, now: number): boolean {
  return now - Date.parse(requestedAt) < HUMAN_PAUSE_MS;
}

export function ownerPauseActive(ownerAt: string, incomingAt: string): boolean {
  return Date.parse(incomingAt) - Date.parse(ownerAt) < OWNER_PAUSE_MS;
}

export function canRemindOrder(lead: { status: string; order_received_at?: string | null }): boolean {
  return !lead.order_received_at && ['tz_sent', 'key_sent', 'wait_product', 'wait_cart', 'wait_order', 'closed', 'new', 'ask_ad', 'ask_type'].includes(lead.status);
}
