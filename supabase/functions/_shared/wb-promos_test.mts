import { parsePromos, parseItems, pickRegular } from './wb-promos.ts';
const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, JSON.stringify(a), JSON.stringify(b)); throw new Error(m); } };
const ps = parsePromos({ data: { promotions: [
    { id: 1, name: 'Распродажа', type: 'regular', startDateTime: '2026-12-10T00:00:00Z', endDateTime: '2026-12-20T00:00:00Z' },
    { id: 2, name: 'Авто', type: 'auto', startDateTime: '2026-12-01T00:00:00Z', endDateTime: '2026-12-30T00:00:00Z' },
    { id: 3, name: 'Прошла', type: 'regular', startDateTime: '2026-11-01T00:00:00Z', endDateTime: '2026-11-05T00:00:00Z' },
    { id: 4, name: 'Через месяц', type: 'regular', startDateTime: '2027-02-01T00:00:00Z', endDateTime: '2027-02-05T00:00:00Z' },
    { id: 0, name: 'без id' }] } });
eq(ps.length, 4, 'без id отброшена');
const r = pickRegular(ps, Date.parse('2026-12-16T00:00:00Z'));
eq(r.regular.map((p) => p.id), [1], 'идущая обычная акция; прошедшая и дальняя нет');
eq(r.auto.map((p) => p.id), [2], 'автоакция отдельно');
eq(parseItems({ data: { nomenclatures: [{ id: 10, inAction: true, price: 2000, planPrice: 1500, discount: 10, planDiscount: 25 }, { id: 11, inAction: false }, { id: 0 }] } }),
    [{ nm_id: 10, price: 2000, plan_price: 1500, discount: 10, plan_discount: 25 }], 'только товары в акции');
eq(parsePromos(null), [], 'пустой ответ'); eq(parseItems(undefined), [], 'пустой ответ товаров');
console.log('wb-promos: все проверки прошли');
