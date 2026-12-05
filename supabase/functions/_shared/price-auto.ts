// Автоцена: чистый расчёт одного шага. Без сети, проверяется тестом (price-auto_test.mts).
export interface DownRule { on: boolean; step: number; every: number; days: number; stock: number; floor: number }
export interface UpRule { on: boolean; step: number; every: number; stock: number; ord: number; ceil: number }
export interface PriceCtx {
    price: number;            // текущая цена со скидкой, сом
    stock: number;            // остаток, шт
    ordersWindow: number;     // заказов за окно down.days
    ordersPerDay: number;     // заказов в день за последние 3 дня
    daysSinceChange: number;  // сколько дней назад цену меняли в последний раз (большое число, если не меняли)
}
export interface PriceStep { kind: 'down' | 'up'; newPrice: number; reason: string }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Понижение: нет заказов за окно и остаток больше порога. Не ниже минимума, не чаще, чем раз в N дней. */
export function stepDown(r: DownRule, c: PriceCtx): PriceStep | null {
    if (!r.on || !(c.price > 0)) return null;
    if (c.daysSinceChange < r.every) return null;
    if (c.ordersWindow > 0 || c.stock <= r.stock) return null;
    const floor = Math.max(0, r.floor || 0);
    const next = Math.max(floor, Math.round(c.price * (1 - clamp(r.step, 0.1, 50) / 100)));
    if (next >= c.price) return null;
    return { kind: 'down', newPrice: next, reason: `нет заказов за ${r.days} дн., остаток ${c.stock} шт` };
}

/** Повышение: остатка мало или заказов много. Не выше максимума, не чаще, чем раз в N дней. */
export function stepUp(r: UpRule, c: PriceCtx): PriceStep | null {
    if (!r.on || !(c.price > 0)) return null;
    if (c.daysSinceChange < r.every) return null;
    const lowStock = c.stock < r.stock, hot = c.ordersPerDay > r.ord;
    if (!lowStock && !hot) return null;
    const ceil = r.ceil > 0 ? r.ceil : Infinity;
    const next = Math.min(ceil, Math.round(c.price * (1 + clamp(r.step, 0.1, 50) / 100)));
    if (next <= c.price) return null;
    return { kind: 'up', newPrice: next, reason: lowStock ? `остаток ${c.stock} шт меньше ${r.stock}` : `${c.ordersPerDay.toFixed(1)} заказов в день больше ${r.ord}` };
}

/** Один артикул: сначала понижение, иначе повышение (противоположные правила не работают одновременно). */
export function decide(down: DownRule, up: UpRule, c: PriceCtx): PriceStep | null {
    return stepDown(down, c) || stepUp(up, c);
}
