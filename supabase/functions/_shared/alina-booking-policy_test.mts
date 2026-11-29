import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asksForSearch, canRemindOrder, HUMAN_PAUSE_MS, humanPauseActive, isBookingAcceptance,
  isPriceQuestion, isTermAcceptance, moscowDay, orderDeadlineText, orderReminderDue,
  ownerPauseActive, waitlistOfferText, wantsTomorrow,
} from './alina-booking-policy.ts';
import { bookingDates } from './alina-dayplan.ts';
import {
  claimReservedRow, freeSlots, matchModels, parseRazdachiSheet, setTodayOnly, tooLateForToday,
} from './alina-razdachi.ts';
import { shouldAdoptSheetStatus } from './alina-terms.ts';

const current = '29.11.2026';
const next = '30.11.2026';
const model2 = 'Пижама 2в1 шоколадный';
const model3 = 'Пижама 3в1 шоколадный';
const msk = (time: string) => Date.parse('2026-11-29T' + time + ':00+03:00');
const plan = { day: current, status: 'approved', next: { day: next, status: 'approved' } } as const;
const headers = ['Товар', 'Вид раздачи', 'Ссылка ТГ', 'Дата заказа', 'Цена в заказе', 'Статус'];
const sheetFor = (rows: string[][]) => parseRazdachiSheet([headers, ...rows])!;

test('01. В 23:49 открыт текущий день, условия содержат 23:50', () => {
  assert.equal(tooLateForToday(msk('23:49')), false);
  assert.equal(orderDeadlineText('29.11 до 22:00 МСК'), '29.11 до 23:50 МСК');
});
test('02. В 23:50 и 23:51 текущий день закрыт, следующий может быть открыт', () => {
  assert.equal(tooLateForToday(msk('23:50')), true);
  assert.equal(tooLateForToday(msk('23:51')), true);
  assert.equal(bookingDates(plan, msk('23:51')).nextOpen, next);
});
test('03. Московская полночь переключает согласованный следующий план', () => {
  assert.equal(moscowDay(msk('23:59')), current);
  assert.equal(moscowDay(msk('23:59') + 60_000), next);
  assert.deepEqual(bookingDates(plan, msk('23:59') + 60_000), { todayOpen: true, nextOpen: undefined });
});
test('04. Вопрос о новой раздаче распознаётся, свободная модель на завтра берётся из листа', () => {
  assert.equal(wantsTomorrow('А завтра будет новая раздача?'), true);
  setTodayOnly(true, bookingDates(plan, msk('16:00')).nextOpen);
  const sheet = sheetFor([[model2, 'БЛОГЕР', '@occupied', current, '', ''], [model3, 'БЛОГЕР', '', next, '', '']]);
  assert.deepEqual(freeSlots(sheet, current, 1).map(({ date, model }) => ({ date, model })), [{ date: next, model: model3 }]);
  setTodayOnly(false);
});
test('05. Закрытый план или занятая строка не дают места', () => {
  setTodayOnly(true, bookingDates({ day: current, status: 'approved' }, msk('16:00')).nextOpen);
  assert.deepEqual(freeSlots(sheetFor([[model3, 'БЛОГЕР', '', next, '', '']]), current, 1), []);
  setTodayOnly(false);
  assert.deepEqual(freeSlots(sheetFor([[model3, 'БЛОГЕР', '@taken', next, '', '']]), current, 1), []);
});
test('06. Последнее место закрепляется один раз при гонке и повторе', async () => {
  const cells = [model2, 'БЛОГЕР', '', next, '', ''];
  const sheet = sheetFor([cells]);
  const row = sheet.rows[0];
  let reserved = false;
  let writes = 0;
  const lock = {
    async acquire() {
      if (reserved) return 'taken' as const;
      reserved = true;
      return 'reserved' as const;
    },
    async release() { reserved = false; },
  };
  const io = {
    async read() { return [[...cells]]; },
    async batchWrite(updates: Array<{ range: string; value: string }>) {
      writes++;
      for (const { range, value } of updates) {
        if (range.endsWith('C2')) cells[2] = value;
        if (range.endsWith('F2')) cells[5] = value;
      }
      return true;
    },
  };
  assert.deepEqual(await Promise.all([
    claimReservedRow(io, 'Тест', sheet, row, 'test_one', lock),
    claimReservedRow(io, 'Тест', sheet, row, 'test_two', lock),
  ]), ['claimed', 'taken']);
  assert.equal(await claimReservedRow(io, 'Тест', sheet, row, 'test_one', lock), 'taken');
  assert.equal(writes, 1);
  assert.equal(cells[2], '@test_one');
  assert.equal(cells[5], 'Записан');
});
test('07. Уведомление о свободной шоколадной 2в1 указывает правильный срок', () => {
  assert.match(waitlistOfferText(model2), /2в1 шоколадный.*23:50 МСК/);
  assert.doesNotMatch(waitlistOfferText(model2), /22:00/);
});
test('08. Комплект с шортами определяется как 2в1, запрос ссылки не разрешает выдачу ключа', () => {
  assert.deepEqual(matchModels([model2, model3], 'шоколадный комплект с шортами'), [model2]);
  assert.equal(asksForSearch('Можно ссылку на комплект?'), true);
  assert.equal(isTermAcceptance('Можно ссылку на комплект?', true), false);
});
test('09. Согласие сохраняет модель 3в1, слово «ключ» само по себе не подтверждает условия', () => {
  assert.deepEqual(matchModels([model2, model3], '3 в 1 шоколадный'), [model3]);
  assert.equal(isTermAcceptance('Согласна с условиями', false), true);
  assert.equal(asksForSearch('Ключ'), true);
  assert.equal(isTermAcceptance('Дайте ключ', true), false);
});
test('10. «Хорошо» подходит к предложенной брони, «Хорошо, спасибо» оставляет клиента в ожидании', () => {
  assert.equal(isBookingAcceptance('Хорошо (в ответ на «Записать на 30.11?»)'), true);
  assert.equal(isBookingAcceptance('Хорошо, спасибо'), false);
});
test('11. Цена и «начать» не подменяют согласие', () => {
  assert.equal(isPriceQuestion('Цена?'), true);
  assert.equal(isTermAcceptance('Цена?', true), false);
  assert.equal(isTermAcceptance('Начать', true), false);
});
test('12. Окно единственного напоминания и остановка после подтверждения заказа', () => {
  assert.equal(orderReminderDue(23 * 60 + 19), false);
  assert.equal(orderReminderDue(23 * 60 + 20), true);
  assert.equal(orderReminderDue(23 * 60 + 50), false);
  assert.equal(canRemindOrder({ status: 'wait_order' }), true);
  assert.equal(canRemindOrder({ status: 'wait_order', order_received_at: 'скрин подтверждён' }), false);
  assert.equal(canRemindOrder({ status: 'wait_bank' }), false);
});
test('13. Ответ менеджера удерживает паузу 2 минуты, затем согласие читается с контекстом', () => {
  const at = '2026-11-29T16:00:00+03:00';
  assert.equal(ownerPauseActive(at, '2026-11-29T16:01:59+03:00'), true);
  assert.equal(ownerPauseActive(at, '2026-11-29T16:02:00+03:00'), false);
  assert.equal(isBookingAcceptance('Да, давайте (в ответ на «Забронировать 30.11?»)'), true);
});
test('14. После просьбы позвать менеджера выдерживаются 3 часа', () => {
  const iso = '2026-11-29T16:00:00+03:00';
  const t = Date.parse(iso);
  assert.equal(humanPauseActive(iso, t + HUMAN_PAUSE_MS - 1), true);
  assert.equal(humanPauseActive(iso, t + HUMAN_PAUSE_MS), false);
});
test('15. «Записан» не откатывает отправленные условия и подтверждённый заказ', () => {
  assert.equal(shouldAdoptSheetStatus('tz_sent', 'Записан'), false);
  assert.equal(shouldAdoptSheetStatus('wait_bank', 'Записан'), false);
  assert.equal(shouldAdoptSheetStatus('closed', 'Записан'), true);
});
