/** Continuation is meaningful only after terms for the selected model were sent. */
export function acceptsTermsContinuation(text: string): boolean {
  const t = text.replace(/\s*\(в ответ на[\s\S]*$/, '').normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[🙌👍✅😊🥰❤️]/gu, '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').trim();
  if (!t || /(?:^|\s)(?:не|нет|пока|если|но|подумаю|позже|отмена|стоп)(?:\s|$)|не соглас|не подход|не готов|не понял|не прочитал/i.test(t)) return false;
  if (/^(?:ключ|ключик|ключевое слово|поисковый запрос|запрос для поиска)(?: пожалуйста)?[?]?$/.test(t)) return true;
  if (/^(?:(?:можно|жду|дайте|дай|пришлите|пришли|скиньте|скинь|отправьте|отправь)(?: мне)? )?(?:ключ|ключик|ключевое слово|поисковый запрос)(?: пожалуйста)?[?]?$/.test(t)) return true;
  if (t.includes('?')) return false;
  return /^(?:да+|ага|угу|ок|окей|okay|ok|yes|хорошо|отлично|ладно|конечно|согласна|согласен|согласно|согласна с условиями|согласен с условиями|условия подходят|условия устраивают|все подходит|все устраивает|все понятно|ознакомилась|ознакомился|прочитала|прочитал|поняла|понял|готова|готов|готова начать|готов начать|начать|начнем|начинаем|можем начинать|давайте начнем|давайте начинать|давай|давайте|поехали|продолжаем|дальше|можно начинать|хорошо давайте|хорошо согласна|да согласна|да согласен)$/.test(t);
}

/** Generic reservation marks must never roll a live process back to the start. */
export function shouldAdoptSheetStatus(botStatus: string, sheetStatus: string): boolean {
  if (sheetStatus !== 'Записан') return true;
  return ['new', 'closed', 'ask_ad', 'ask_type'].includes(botStatus);
}
