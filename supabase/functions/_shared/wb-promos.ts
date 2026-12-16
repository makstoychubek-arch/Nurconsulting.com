// Календарь акций WB: разбор ответов API (без сети, проверяется тестом wb-promos_test.mts).
// Только чтение. Для автоакций (type = auto) WB не отдаёт список товаров, поэтому их только считаем.
export interface Promo { id: number; name: string; type: string; start: string; end: string }
export interface PromoItem { nm_id: number; price: number; plan_price: number; discount: number; plan_discount: number }

const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** Ответ GET /api/v1/calendar/promotions → список акций. */
export function parsePromos(j: any): Promo[] {
    const a = j?.data?.promotions;
    return (Array.isArray(a) ? a : []).map((p: any) => ({
        id: n(p?.id), name: String(p?.name ?? ''), type: String(p?.type ?? '').toLowerCase(),
        start: String(p?.startDateTime ?? ''), end: String(p?.endDateTime ?? ''),
    })).filter((p: Promo) => p.id > 0);
}
/** Ответ GET /promotions/nomenclatures?inAction=true → товары в акции с ценой по акции. */
export function parseItems(j: any): PromoItem[] {
    const a = j?.data?.nomenclatures;
    return (Array.isArray(a) ? a : []).filter((x: any) => x?.inAction !== false && n(x?.id) > 0).map((x: any) => ({
        nm_id: n(x.id), price: n(x.price), plan_price: n(x.planPrice), discount: n(x.discount), plan_discount: n(x.planDiscount),
    }));
}
/** Обычные акции, которые идут сейчас или начнутся в ближайшие `ahead` дней (автоакции отдельно). */
export function pickRegular(list: Promo[], nowMs: number, ahead = 14): { regular: Promo[]; auto: Promo[] } {
    const lim = nowMs + ahead * 864e5, live = (p: Promo) => Date.parse(p.end) >= nowMs && Date.parse(p.start) <= lim;
    return { regular: list.filter((p) => p.type !== 'auto' && live(p)), auto: list.filter((p) => p.type === 'auto' && live(p)) };
}
