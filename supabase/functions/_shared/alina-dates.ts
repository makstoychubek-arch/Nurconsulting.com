const RU_MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
// Даты из слов клиента без внешних зависимостей (чтобы проверять в тестах).
const WD: Array<[RegExp, number]> = [[/понедельник/, 1], [/вторник/, 2], [/(?:^|\s)сред[ауы]?(?=\s|$|[.,!?])/, 3], [/четверг/, 4], [/пятниц/, 5], [/суббот/, 6], [/воскресень/, 0]];

/** «Вторник», «в среду», «до пятницы»: ближайший такой день после сегодняшнего (по Москве) в виде дд.мм.гггг, иначе пусто. */
export function weekdayDate(t: string, now = Date.now()): string {
  for (const [re, wd] of WD) {
    if (re.test(t)) {
      const todayWd = new Date(now + 3 * 3600_000).getUTCDay();
      let add = (wd - todayWd + 7) % 7;
      if (add === 0) add = 7;
      const d = new Date(now + 3 * 3600_000 + add * 86400_000);
      return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
    }
  }
  return '';
}

const MONTHS: Array<[RegExp, number]> = [[/январ/, 1], [/феврал/, 2], [/март/, 3], [/апрел/, 4], [/(?:^|\s)мая/, 5], [/июн/, 6], [/июл/, 7], [/август/, 8], [/сентябр/, 9], [/октябр/, 10], [/ноябр/, 11], [/декабр/, 12]];

/** Дата забора из слов клиента: «1 числа», «2 декабря», «до 3.12»: дд.мм.гггг по Москве, иначе пусто. День без месяца: ближайший такой день после сегодняшнего. */
export function pickupDateFromText(text: string, now = Date.now()): string {
  const t = text.toLowerCase().replace(/ё/g, 'е');
  const m = t.match(/(?:^|[^\d])(\d{1,2})\s*(?:-?го\s+)?(?:числа|число)?(?:[.\/](\d{1,2}))?(?=\s|$|[?.,!])/);
  if (!m) return '';
  const day = Number(m[1]);
  if (day < 1 || day > 31) return '';
  const today = new Date(now + 3 * 3600_000);
  let month = m[2] ? Number(m[2]) : 0;
  if (!month) for (const [re, n] of MONTHS) if (re.test(t)) { month = n; break; }
  let year = today.getUTCFullYear();
  if (!month) {
    month = today.getUTCMonth() + 1;
    if (day <= today.getUTCDate()) { month += 1; if (month > 12) { month = 1; year += 1; } }
  } else if (month < today.getUTCMonth() + 1 - 1) year += 1;
  if (month < 1 || month > 12) return '';
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year}`;
}

/** Дата получения со скрина заказа («27 ноября», «27.11») → дд.мм.гггг. Пустая строка, если даты нет. */
export function parseDeliveryDate(text: string | null | undefined, now = Date.now()): string {
  const t = String(text ?? '').toLowerCase();
  const year = new Date(now + 3 * 3600_000).getUTCFullYear();
  // Без года: если дата оказалась на полгода и больше в прошлом («6 января» в ноябре), это следующий год (30 ноября: интеграция «5-6 января» записалась как 06.01.2026).
  const yearFor = (d: number, mo: number): number => {
    const t0 = Date.UTC(year, mo - 1, d), n0 = now + 3 * 3600_000;
    return n0 - t0 > 180 * 86400_000 ? year + 1 : year;
  };
  // Пробел между числом и месяцем необязателен («4Декабрь»), месяц в любой форме («4 декабрь», «4 декабря»)
  const STEMS = ['январ', 'феврал', 'март', 'апрел', 'ма[йя]', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
  let m: RegExpMatchArray | null = null;
  for (let i = 0; i < STEMS.length && !m; i++) {
    const mm = t.match(new RegExp(`(\\d{1,2})\\s*${STEMS[i]}[а-я]*`));
    if (mm) { const mo = i + 1; return `${mm[1].padStart(2, '0')}.${String(mo).padStart(2, '0')}.${yearFor(Number(mm[1]), mo)}`; }
  }
  m = t.match(/(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?/);
  if (m) return `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}.${m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : m[3]) : yearFor(Number(m[1]), Number(m[2]))}`;
  return '';
}

/** «10-го», «10 числа», «давайте 10»: число месяца без названия месяца. Если число уже прошло, берём следующий месяц. */
export function dayOfMonthDate(text: string | null | undefined, now = Date.now()): string {
  const t = String(text ?? '').toLowerCase().replace(/ё/g, 'е');
  const m = t.match(/(?:^|[^\d.,:\/])(\d{1,2})\s*[-–]?\s*(?:го|е|ого|числа|число)(?![а-я])/) || t.match(/^\s*(?:давайте|тогда|наверное|пусть|в|на)?\s*(\d{1,2})\s*[.!)]?\s*$/);
  if (!m) return '';
  const d = Number(m[1]);
  if (d < 1 || d > 31) return '';
  const base = new Date(now + 3 * 3600_000);
  let y = base.getUTCFullYear(), mo = base.getUTCMonth();
  if (d < base.getUTCDate()) { mo += 1; if (mo > 11) { mo = 0; y += 1; } }
  const dim = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  if (d > dim) return '';
  return `${String(d).padStart(2, '0')}.${String(mo + 1).padStart(2, '0')}.${y}`;
}

/** Клиент говорит, что снимет после получения заказа, даты пока нет («как получу, сразу сделаю», «после получения»). */
export function integrationAfterPickup(text: string | null | undefined): boolean {
  return /как\s+(?:получу|заберу|придет|придёт|приедет)|после\s+получения|когда\s+(?:получу|заберу|придет|придёт)|в\s+тот\s+же\s+день|сразу\s+как/i.test(String(text ?? ''));
}
