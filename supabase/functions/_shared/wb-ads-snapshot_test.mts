// Баланс рекламы в Telegram: прямо из WB, а не из таблицы, которой нет в базе (22 декабря 2026: бот всегда отвечал «0 ₽»).
import assert from 'node:assert';
import { fetchAllBalances, formatBalanceReply } from './wb-ads-snapshot.ts';

const T = (c: string) => c.repeat(60);
const cabs = [{ id: '1', name: 'А', wb_token: T('a') }, { id: '2', name: 'Б', wb_token: T('b'), wb_token_promotion: T('p') }, { id: '3', name: 'В', wb_token: '' }, { id: '4', name: 'Г', wb_token: T('d') }];
const admin = { from: (t: string) => { assert.equal(t, 'cabinets'); return { select: () => ({ order: async () => ({ data: cabs, error: null }) }) }; } };
const seen: string[] = [];
globalThis.fetch = (async (url: string, o: { method?: string; headers: Record<string, string> }) => {
    assert.ok(String(url).endsWith('/adv/v1/balance') && !o.method, 'только чтение баланса');
    seen.push(o.headers.Authorization[0]);
    if (o.headers.Authorization[0] === 'd') return new Response('', { status: 401 });
    return new Response(JSON.stringify(o.headers.Authorization[0] === 'a' ? { balance: 1500, net: 0, bonus: 0 } : { balance: 0, net: 7000, bonus: 230 }));
}) as unknown as typeof fetch;
// deno-lint-ignore no-explicit-any
const rows = await fetchAllBalances(admin as any);
assert.deepEqual(seen.sort(), ['a', 'd', 'p'], 'ключ продвижения важнее общего, без ключа не спрашиваем');
const text = formatBalanceReply(rows).replace(/[\u00A0\u202F]/g, ' ');
assert.ok(text.includes('• А: счёт 1 500 ₽\n') && text.includes('• Б: счёт 0 ₽ · баланс 7 000 ₽ · бонусы 230 ₽') && text.includes('• В: нет ключа WB') && text.includes('• Г: ключ WB без доступа к рекламе'), text);
console.log('wb-ads-snapshot: ok');
