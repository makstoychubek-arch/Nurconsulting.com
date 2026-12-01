import assert from 'node:assert/strict';
import { normModel, matchModels } from './alina-razdachi.ts';
import { parseDeliveryDate, dayOfMonthDate, integrationAfterPickup } from './alina-dates.ts';
import { isNoPlaceText, isRefusal, offersYes, isModelPrompt, isModelPromptLoop, expectedYesDecision, STEPS, sheetStatusOfStep, stepOfSheetStatus, alinaOwnsStep, orderPlacedStep, bookedAction, forbiddenReason } from './alina-reglament.ts';

for (const s of STEPS) if (s.status !== 'closed') assert.equal(sheetStatusOfStep(s.status), s.sheet, s.status);
assert.equal(sheetStatusOfStep('closed'), '');
assert.equal(stepOfSheetStatus('Корзина'), 'wait_cart');
assert.equal(stepOfSheetStatus('Ищет товар'), 'key_sent');
assert.equal(stepOfSheetStatus('Ждёт получения'), 'wait_pickup');
assert.equal(stepOfSheetStatus('Записан'), 'closed');
// после «Ждёт получения» Алина молчит, до него ведёт
for (const s of ['closed', 'tz_sent', 'key_sent', 'wait_cart', 'wait_order', 'wait_size', 'wait_bank', 'wait_integration', 'new']) assert.equal(alinaOwnsStep(s), true, s);
for (const s of ['wait_pickup', 'wait_shk', 'wait_review', 'wait_reels', 'done']) assert.equal(alinaOwnsStep(s), false, s);
assert.equal(orderPlacedStep('', null), 'wait_size');
assert.equal(orderPlacedStep('размер:L', null), 'wait_bank');
assert.equal(orderPlacedStep('размер:L', 'банк'), 'wait_integration');
assert.equal(orderPlacedStep('размер:L интеграция:01.12', 'банк'), 'wait_pickup');
// бронь на сегодня = старт, не «напишите в этот день»
assert.equal(bookedAction('30.11.2026', '30.11.2026', false), 'start');
assert.equal(bookedAction('30.11.2026', '30.11.2026', true), 'later');
assert.equal(bookedAction('01.12.2026', '30.11.2026', false), 'later');
assert.equal(bookedAction('', '30.11.2026', false), 'none');
assert.equal(forbiddenReason('Сейчас только кэшбек'), 'только бартер');
assert.equal(forbiddenReason('Условия: бартер'), null);
console.log('alina-reglament ok');

// Ошибка 1 декабря 2026: «да» на место на сегодня без прочитанного листа не должно давать «вы не успели»
assert.equal(expectedYesDecision({ sheetKnown: false, holds: false, free: false }), 'unknown');
assert.equal(expectedYesDecision({ sheetKnown: true, holds: true, free: false }), 'start');
assert.equal(expectedYesDecision({ sheetKnown: true, holds: false, free: true }), 'start');
assert.equal(expectedYesDecision({ sheetKnown: true, holds: false, free: false }), 'not_in_time');
console.log('expectedYesDecision: ok');

// Ошибка 28 (1 декабря 2026, @Iraland): карусель «Берёте? / Какую модель?» без записи ожидания
assert.ok(offersYes('Сегодня доступна только одна модель: «2в1 шоколадный» 🙌 Берёте? Напишите «да», и пришлю условия.'));
assert.ok(offersYes('Шоколадный 2в1 есть сегодня. Берёте? 🙌'));
assert.ok(!offersYes('Сегодня есть 2 в 1 и 3 в 1. Какую модель выберете?'));
assert.ok(isModelPrompt('Сегодня есть 2 в 1 и 3 в 1. Какую модель выберете?'));
assert.ok(!isModelPrompt('Высылаю ТЗ для ознакомления'));
const qs = ['Сегодня есть 2 в 1 и 3 в 1 шоколадного цвета. Какую модель выберете? 🙌', 'Сегодня доступна только одна модель: «2в1 шоколадный» 🙌 Берёте? Напишите «да»'];
assert.equal(isModelPromptLoop(qs, 'Сегодня доступны шоколадные костюмы: 2в1 и 3в1. Какую модель выберете?'), true, 'третий вопрос подряд = карусель');
assert.equal(isModelPromptLoop(qs.slice(0, 1), 'Какую модель выберете?'), false, 'второй вопрос ещё можно');
assert.equal(isModelPromptLoop(qs, 'Высылаю ТЗ для ознакомления'), false, 'не вопрос про модель');
console.log('offer loop: ok');

// Ошибка 29 (1 декабря 2026, @amariya_22): на «Отказ» Алина прислала ключ
for (const x of ['Отказ', 'отказ', 'Отказываюсь', 'Не актуально', 'уже не актуально, спасибо', 'Передумала', 'не хочу', 'Отмена', 'Не буду']) assert.equal(isRefusal(x), true, x);
for (const x of ['Да', 'Согласна', 'не могу найти', 'Подскажите, пожалуйста, как отказаться от этого и что дальше делать, я не поняла', '']) assert.equal(isRefusal(x), false, x);
console.log('refusal: ok');

// Ошибки 31–33 (1 декабря 2026): «3/1», «4Декабрь», неверный логин
const MODELS = ['Пижама 2в1 шоколадный', 'Пижама 3в1 шоколадный'];
for (const x of ['3/1', '3 / 1', '3-1', '3 на 1', '3х1', '3 в 1']) assert.equal(normModel(x), '3в1', x);
assert.deepEqual(matchModels(MODELS, '3/1 шоколадный'), ['Пижама 3в1 шоколадный']);
assert.equal(normModel('Пижама 2в1 шоколадный'), 'пижама 2в1 шоколадный');
assert.equal(normModel('размер 42/44'), 'размер 42/44', 'размеры не трогаем');
const NOW = Date.UTC(2026, 11, 1, 9, 0, 0);
assert.equal(parseDeliveryDate('4Декабрь', NOW), '04.12.2026');
assert.equal(parseDeliveryDate('4 декабря', NOW), '04.12.2026');
assert.equal(parseDeliveryDate('4 декабрь', NOW), '04.12.2026');
assert.equal(parseDeliveryDate('12 мая', NOW), '12.05.2027');
assert.equal(parseDeliveryDate('просто текст', NOW), '');
console.log('fixes 31-33: ok');

// Ошибка 35: отказы клиентам «мест нет» не пишем (владелец, 1 декабря 2026)
for (const x of ['Пока мест нет, но позже будем рады поработать вместе.', 'Сегодня все места заняты. Как только освободится место, сразу напишу вам 🙌', 'Мест на ближайшие 14 дней нет.', 'Сегодня всё расписано. Если что-то освободится, сразу сообщу.', 'Вы не успели: это место уже занял другой клиент 🙏', 'На сегодня мест нет 😔', 'Для сегодняшней раздачи места закончились 😔', 'Сегодня все занято. Если место освободится, сразу сообщу! 😔', 'Мест не осталось']) assert.equal(isNoPlaceText(x), true, x);
for (const x of ['Сегодня доступна только одна модель: «2в1 шоколадный» 🙌 Берёте?', 'Освободилось место на сегодня: 3в1 шоколадный 🙌', 'Высылаю ТЗ для ознакомления', 'Секунду, уточню у менеджера и вернусь к вам 🙏']) assert.equal(isNoPlaceText(x), false, x);
console.log('no place words: ok');

// Ошибка 38 (1 декабря 2026, @borikovn, @elya580): «Давайте 10-го», «как получу, сделаю»
const N2 = Date.UTC(2026, 11, 1, 13, 0, 0);
assert.equal(dayOfMonthDate('Давайте 10-го', N2), '10.12.2026');
assert.equal(dayOfMonthDate('10 числа', N2), '10.12.2026');
assert.equal(dayOfMonthDate('25-го', N2), '25.12.2026');
assert.equal(dayOfMonthDate('1-го', Date.UTC(2026, 11, 20, 9)), '01.01.2027', 'прошедшее число уходит в следующий месяц');
assert.equal(dayOfMonthDate('89614805051 Петросян', N2), '', 'телефон не дата');
assert.equal(dayOfMonthDate('размер 42', N2), '', 'размер не дата');
assert.equal(integrationAfterPickup('Как получу, так сразу в этот же день, сделаю рекламу'), true);
assert.equal(integrationAfterPickup('после получения'), true);
assert.equal(integrationAfterPickup('завтра'), false);
console.log('fix 38: ok');
