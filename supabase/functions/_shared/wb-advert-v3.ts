// WB поменял адреса рекламы: список кампаний /api/advert/v2/adverts отключают 10 января 2027, остаток /adv/v1/budget уже отключён.
// Переводим старые запросы на новые и возвращаем ответ в прежнем виде, чтобы функции не переписывать по одной.
// Подключается в wb-user-agent.ts. Схема: https://dev.wildberries.ru/openapi/promotion
// deno-lint-ignore-file no-explicit-any
const ADV = 'https://advert-api.wildberries.ru';
const PAGES = 40;

/** Кампания из v3 в форме v2 (плюс сами новые поля не тянем: их никто не читает) */
export function advertToV2(a: any): any {
    const st = a?.settings ?? {}, pl: string[] = Array.isArray(st.placements) ? st.placements : [], nms: any[] = Array.isArray(a?.nms) ? a.nms : [];
    const unified = pl.includes('combined') || nms.some((n) => (n.bids ?? []).some((b: any) => b.type === 'combined'));
    const bid = (n: any, type: string): number => Number((n.bids ?? []).find((b: any) => b.type === type || b.type === 'combined')?.value ?? 0);
    return {
        id: a.advertId, status: a.status, currency: a.currency, bid_type: unified ? 'unified' : 'manual', timestamps: a.timestamps ?? {},
        restrictions: { can_change_nms: a.restrictions?.canChangeNms },
        settings: { name: st.name, payment_type: st.paymentType, placements: { search: unified || pl.includes('search'), recommendations: unified || pl.some((p) => /^recommendation/.test(p)) } },
        nm_settings: nms.map((n) => ({ nm_id: n.nmId, subject: n.subject, bids_kopecks: { search: bid(n, 'search'), recommendations: bid(n, 'recommendations') } })),
    };
}

const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

/** Старый запрос → новый. null: этот адрес не меняли, отправляем как есть */
export async function adaptAdvert(href: string, init: any, send: (url: string, init: any) => Promise<Response>): Promise<Response | null> {
    if (!href.startsWith(ADV)) return null;
    const u = new URL(href), q = u.searchParams;
    if (u.pathname === '/adv/v1/budget') {
        const id = Number(q.get('id')), headers = new Headers(init?.headers); headers.set('Content-Type', 'application/json');
        const r = await send(ADV + '/api/advert/v2/budget', { ...init, method: 'POST', headers, body: JSON.stringify({ advertIds: [id] }) });
        if (!r.ok) return r;
        const row = ((await r.json())?.adverts ?? []).find((x: any) => Number(x.advertId) === id);
        return reply(row ? { total: row.total, currency: row.currency } : {});
    }
    if (u.pathname !== '/api/advert/v2/adverts') return null;
    const ids = (q.get('ids') ?? '').split(',').filter(Boolean), want = (q.get('statuses') ?? '').split(',').filter(Boolean), pay = q.get('payment_type');
    const out: any[] = [];
    const ok = (a: any) => (!want.length || want.includes(String(a.status))) && (!pay || a.settings?.paymentType === pay);
    if (ids.length) { // номера нельзя передавать вместе с другими условиями: статус и оплату отбираем сами
        for (let i = 0; i < ids.length; i += 50) {
            const r = await send(`${ADV}/api/advert/v3/adverts?advertIds=${ids.slice(i, i + 50).join(',')}`, init);
            if (!r.ok) return r;
            out.push(...((await r.json())?.adverts ?? []).filter(ok));
        }
        return reply({ adverts: out.map(advertToV2) });
    }
    const st = want.filter((s) => ['4', '7', '9', '11'].includes(s));
    if (want.length && !st.length) return reply({ adverts: [] }); // удалённых и отменённых новый список не отдаёт
    let next = '';
    for (let p = 0; p < PAGES; p++) {
        const n = new URLSearchParams(); if (st.length) n.set('statuses', st.join(',')); if (pay) n.set('paymentType', pay); if (next) n.set('next', next);
        const r = await send(`${ADV}/api/advert/v3/adverts${n.size ? '?' + n : ''}`, init);
        if (!r.ok) return r;
        const d = await r.json(); out.push(...(d?.adverts ?? [])); next = String(d?.next ?? '');
        if (!next) break;
    }
    return reply({ adverts: out.map(advertToV2) });
}
