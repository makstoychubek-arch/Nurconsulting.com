// Снимок цен WB (владелец, 17 декабря 2026, «делай снимок цен»): разбор ответа discounts-prices-api в строки снимка.
// Цена со скидкой берётся из sizes[0].discountedPrice, если её нет, считается price × (1 − скидка).
export type PriceRow = { nm_id: number; price: number; discount: number; discounted: number };

export function parseGoods(data: unknown): PriceRow[] {
    const list = ((data as Record<string, any>)?.data?.listGoods || []) as Record<string, any>[];
    const out: PriceRow[] = [];
    for (const g of list) {
        const nm = Number(g?.nmID), sz = (g?.sizes || [])[0] || {};
        const price = Number(sz.price ?? 0), discount = Number(g?.discount ?? 0);
        let disc = Number(sz.discountedPrice ?? 0);
        if (!(disc > 0) && price > 0) disc = Math.round(price * (1 - discount / 100));
        if (nm > 0 && price > 0) out.push({ nm_id: nm, price, discount, discounted: disc });
    }
    return out;
}

export function chunk<T>(a: T[], n: number): T[][] {
    const r: T[][] = [];
    for (let i = 0; i < a.length; i += n) r.push(a.slice(i, i + n));
    return r;
}
