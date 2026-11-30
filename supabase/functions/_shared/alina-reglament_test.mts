import assert from 'node:assert/strict';
import { STEPS, sheetStatusOfStep, stepOfSheetStatus, alinaOwnsStep, orderPlacedStep, bookedAction, forbiddenReason } from './alina-reglament.ts';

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
