import assert from 'node:assert';
import { clean, hasText, messages, noTextReply, pick, type OzonReview } from './ozon-reviews.ts';
const R = (id: string, o: Partial<OzonReview> = {}): OzonReview => ({ id, sku: 1, text: '', rating: 5, status: 'UNPROCESSED', published_at: '2026-12-28T05:00:00Z', comments_amount: 0, ...o });
const now = Date.parse('2026-12-28T10:00:00Z');
const got = pick([R('b', { published_at: '2026-12-28T06:00:00Z' }), R('a'), R('old', { published_at: '2026-12-01T00:00:00Z' }), R('has', { comments_amount: 1 }), R('done', { status: 'PROCESSED' }), R('log'), R('fresh'), R('again')],
    [{ feedback_id: 'oz:log', status: 'published', created_at: '2026-12-28T05:10:00Z' }, { feedback_id: 'oz:fresh', status: 'failed', created_at: '2026-12-28T09:30:00Z' }, { feedback_id: 'oz:again', status: 'failed', created_at: '2026-12-28T08:00:00Z' }], now, 10);
assert.deepStrictEqual(got.map((r) => r.id).sort(), ['a', 'again', 'b'], 'старые, отвеченные и уже записанные не трогаем');
assert.strictEqual(pick([R('b', { published_at: '2026-12-28T06:00:00Z' }), R('a')], [], now, 1)[0].id, 'a', 'сначала более ранние');
assert.strictEqual(pick([R('s')], [{ feedback_id: 'oz:s', status: 'sending', created_at: '2026-12-28T01:00:00Z' }], now, 5).length, 0, 'начатую отправку второй раз не повторяем');
assert.strictEqual(noTextReply(R('x')), noTextReply(R('x'))); assert.match(noTextReply(R('x', { rating: 2 })), /чат с продавцом/);
assert.ok(!hasText(R('x', { text: ' 👍 .' })) && hasText(R('x', { text: 'Ок' })));
assert.strictEqual(clean('Спасибо за ваш отзыв, нам приятно!'), 'Здравствуйте! Спасибо за ваш отзыв, нам приятно!');
for (const bad of ['', 'Здравствуйте! Пишите нам в WB чат.', 'Здравствуйте! Сделаем вам скидку 10%.', 'Здравствуйте! Звоните +996 555 123 456.', 'Здравствуйте! Смотрите https://x.ru тут']) assert.strictEqual(clean(bad), null, bad);
assert.match(messages(R('x', { text: 'мало' }), 'Свитер')[1].content, /Свитер[\s\S]*5\/5[\s\S]*мало/);
console.log('ozon-reviews: ok');
