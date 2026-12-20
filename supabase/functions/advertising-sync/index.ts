import '../_shared/wb-user-agent.ts';
// Supabase Edge Function: advertising-sync
// Задача 6: Кэширование данных рекламы.
// Fetches WB Promotion API campaign stats and upserts them into
// advertising_daily_stats (one row per cabinet+campaign+day), so the
// dashboard's "Контроль РК" tab can read from the DB instead of hitting
// the WB API on every page open.
//
// Auth: service_role key (pg_cron, loops over ALL cabinets with a wb_token,
// no cabinet_id) OR user JWT (manual "Обновить" from the dashboard,
// requires cabinet_id + ownership check). Mirrors supabase/functions/auto-sync.
//
// WB call logic here duplicates wb-proxy's `advert_list` / `advert_campaigns` /
// `advert_stats` actions on purpose: wb-proxy requires a real user JWT and
// cannot be called by a service-role cron job.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isTeamMember } from '../_shared/cabinet-access.ts';
import { isServiceAuthorized } from '../_shared/service-auth.ts';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SUPER_ADMIN_EMAIL = 'makstoychubek@gmail.com';
const SUPER_ADMIN_ID = '' /* корневой владелец определяется по почте и флагу spaces.is_super_admin */;
const ADV_API = 'https://advert-api.wildberries.ru';
const TRAILING_DAYS = 30; // WB fullstats allows max 31 days per request
const TIME_BUDGET_MS = 110000; // жёсткий предел запроса — 150 с
// Статусы WB: 4 готова, 9 активна, 11 на паузе — только они могут дать новые
// показы и расход. 7 завершена и -1 удалена свою историю уже не меняют.
const LIVE_CAMPAIGN_STATUSES = new Set([4, 9, 11]);

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

    const started = Date.now();
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
        return json({ error: 'Unauthorized' }, 401);
    }
    const bearer = authHeader.replace('Bearer ', '');

    const admin = createClient(supabaseUrl, serviceKey);
    const isServiceRole = await isServiceAuthorized(req, serviceKey);
    let userId: string | null = null;
    let isSuperAdmin = false;

    if (!isServiceRole) {
        const userClient = createClient(supabaseUrl, anonKey, {
            global: { headers: { Authorization: `Bearer ${bearer}` } },
        });
        const { data: { user }, error: authErr } = await userClient.auth.getUser();
        if (authErr || !user) return json({ error: 'Invalid session' }, 401);
        userId = user.id;
        isSuperAdmin =
            String(user.email || '').toLowerCase() === SUPER_ADMIN_EMAIL ||
            user.id === SUPER_ADMIN_ID ||
            await isTeamMember(admin, user.email);
    }

    let targetCabinetId: string | null = null;
    try {
        const body = await req.json().catch(() => ({}));
        targetCabinetId = body.cabinet_id || null;
    } catch { /* empty body ok for cron */ }

    if (!isServiceRole && !targetCabinetId) {
        return json({ error: 'cabinet_id required for manual sync' }, 400);
    }

    if (!isServiceRole && targetCabinetId && !isSuperAdmin) {
        const { data: owned } = await admin
            .from('cabinets')
            .select('id')
            .eq('id', targetCabinetId)
            .eq('user_id', userId!)
            .maybeSingle();
        if (!owned) return json({ error: 'Cabinet not found or access denied' }, 403);
    }

    let query = admin
        .from('cabinets')
        .select('id, name, wb_token')
        .not('wb_token', 'is', null)
        .gt('wb_token', '');

    if (targetCabinetId) query = query.eq('id', targetCabinetId);

    const { data: cabinets, error: cabErr } = await query;

    if (cabErr || !cabinets || cabinets.length === 0) {
        return json({ error: 'Нет кабинетов с токенами', detail: cabErr }, 400);
    }

    const today = new Date();
    const dateTo = today.toISOString().split('T')[0];
    const fromD = new Date(today);
    fromD.setDate(fromD.getDate() - (TRAILING_DAYS - 1));
    const dateFrom = fromD.toISOString().split('T')[0];

    // Cron идёт по всем кабинетам подряд, а fullstats у WB — 3 запроса в минуту.
    // Кабинет с 479 кампаниями съедал весь лимит функции, и те, кто стоял за
    // ним, не обновлялись месяцами. Начинаем с самого отстающего и уходим до
    // жёсткого таймаута — за несколько запусков очередь проходит целиком.
    const order = targetCabinetId ? [] : await staleFirstOrder(admin, cabinets.map((c) => c.id));
    const queue = order.length
        ? [...cabinets].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
        : cabinets;

    const results: Array<Record<string, unknown>> = [];

    for (const cabinet of queue) {
        if (!targetCabinetId && Date.now() - started > TIME_BUDGET_MS) {
            results.push({ cabinet: cabinet.name, status: 'deferred' });
            continue;
        }
        const token = sanitizeWbToken(cabinet.wb_token);
        if (!token || !isValidWbToken(token)) {
            results.push({ cabinet: cabinet.name, status: 'skipped', reason: 'invalid_token' });
            continue;
        }

        const cabStart = Date.now();
        let status = 'success';
        let errorMsg = '';
        let campaignsFound = 0;
        let rowsWritten = 0;

        let campaignsWritten = 0;

        try {
            const { ids, meta } = await fetchCampaignIdsAndMeta(token);
            campaignsFound = ids.length;
            await sleep(800);

            if (ids.length > 0) {
                const detailsById = await fetchCampaignDetails(token);
                await sleep(800);

                // Не даём временный сбой запроса имён затереть уже известное
                // хорошее название плейсхолдером «Кампания {id}» — подмешиваем
                // то, что уже лежит в БД с прошлой успешной синхронизации.
                const { data: existingCampaigns } = await admin
                    .from('advertising_campaigns')
                    .select('campaign_id, campaign_name')
                    .eq('cabinet_id', cabinet.id);
                const existingNameById = new Map<number, string>(
                    (existingCampaigns || [])
                        .filter((c) => c.campaign_name && !/^Кампания \d+$/.test(c.campaign_name))
                        .map((c) => [Number(c.campaign_id), String(c.campaign_name)]),
                );

                // Upsert campaign status/type/name into advertising_campaigns.
                // Cheap: reuses the promotion/count response already fetched
                // above, no extra WB request.
                // Баланс каждой живой кампании: /adv/v1/budget (лимит 4 в секунду).
                const budgetById = new Map<number, number>();
                for (const id of ids.filter((i) => LIVE_CAMPAIGN_STATUSES.has(Number(meta.get(i)?.status))).slice(0, 60)) {
                    const b = await fetchCampaignBudget(token, id);
                    if (b != null) budgetById.set(id, b);
                    await sleep(300);
                }
                const campaignRows = ids.map((id) => {
                    const details = detailsById.get(id);
                    return {
                        cabinet_id: cabinet.id,
                        campaign_id: id,
                        campaign_name: details?.name || existingNameById.get(id) || `Кампания ${id}`,
                        status: meta.get(id)?.status ?? null,
                        type: meta.get(id)?.type ?? null,
                        payment_type: details?.paymentType ?? null,
                        bid_type: details?.bidType ?? null,
                        ...(budgetById.has(id) ? { budget_total: budgetById.get(id) } : {}),
                        updated_at: new Date().toISOString(),
                    };
                });
                for (let i = 0; i < campaignRows.length; i += 200) {
                    const chunk = campaignRows.slice(i, i + 200);
                    const { error: campErr } = await admin
                        .from('advertising_campaigns')
                        .upsert(chunk, { onConflict: 'cabinet_id,campaign_id' });
                    if (campErr) {
                        errorMsg += `campaigns upsert: ${campErr.message}; `;
                        status = 'partial';
                    } else {
                        campaignsWritten += chunk.length;
                    }
                }

                // Завершённые и удалённые кампании расход больше не набирают —
                // их дни за окно уже лежат в базе. Спрашиваем у WB только живые
                // плюс те завершённые, которые ещё показывались внутри окна.
                const { data: recentSpend } = await admin
                    .from('advertising_daily_stats')
                    .select('campaign_id')
                    .eq('cabinet_id', cabinet.id)
                    .gte('stat_date', dateFrom);
                const spentInWindow = new Set<number>(
                    (recentSpend || []).map((r) => Number(r.campaign_id)),
                );
                const statIds = ids.filter((id) => {
                    const st = meta.get(id)?.status;
                    return st == null || LIVE_CAMPAIGN_STATUSES.has(st) || spentInWindow.has(id);
                });

                const rows: Record<string, unknown>[] = [];
                // WB's fullstats is capped at 3 requests/min regardless of ids-per-request
                // (up to 50 ids per call), so pace chunks well under that limit — 20s
                // between calls keeps us at 3/min even in the worst case.
                const FULLSTATS_CHUNK_DELAY_MS = 20000;
                for (let i = 0; i < statIds.length; i += 50) {
                    if (!targetCabinetId && Date.now() - started > TIME_BUDGET_MS) {
                        errorMsg += `остановились на ${i} из ${statIds.length} кампаний: лимит времени; `;
                        status = 'partial';
                        break;
                    }
                    const chunk = statIds.slice(i, i + 50);
                    try {
                        const url = `${ADV_API}/adv/v3/fullstats?ids=${chunk.join(',')}&beginDate=${dateFrom}&endDate=${dateTo}`;
                        const res = await fetch(url, { headers: { Authorization: token } });
                        const text = await res.text();
                        if (res.ok) {
                            const data = JSON.parse(text);
                            if (Array.isArray(data)) {
                                for (const campaign of data as Record<string, unknown>[]) {
                                    const advertId = Number(campaign.advertId);
                                    if (!advertId) continue;
                                    const days = Array.isArray(campaign.days) ? campaign.days as Record<string, unknown>[] : [];
                                    for (const day of days) {
                                        const stat_date = String(day.date || '').split('T')[0];
                                        if (!stat_date) continue;
                                        rows.push({
                                            cabinet_id: cabinet.id,
                                            campaign_id: advertId,
                                            campaign_name: detailsById.get(advertId)?.name || existingNameById.get(advertId) || `Кампания ${advertId}`,
                                            stat_date,
                                            views: Number(day.views || 0),
                                            clicks: Number(day.clicks || 0),
                                            ctr: Number(day.ctr || 0),
                                            cpc: Number(day.cpc || 0),
                                            spend: Number(day.sum || 0),
                                            atbs: Number(day.atbs || 0),
                                            orders: Number(day.orders || 0),
                                            cr: Number(day.cr || 0),
                                            shks: Number(day.shks || 0),
                                            sum_price: Number(day.sum_price || 0),
                                            data: day,
                                            updated_at: new Date().toISOString(),
                                        });
                                    }
                                }
                            }
                        } else {
                            errorMsg += `fullstats ${res.status}: ${text.slice(0, 200)}; `;
                            status = 'partial';
                        }
                    } catch (e) {
                        errorMsg += `fullstats chunk: ${(e as Error).message}; `;
                        status = 'partial';
                    }
                    // Skip the trailing sleep after the last chunk to avoid wasting
                    // time when there's nothing left to send.
                    if (i + 50 < statIds.length) await sleep(FULLSTATS_CHUNK_DELAY_MS);
                }

                for (let i = 0; i < rows.length; i += 200) {
                    const chunk = rows.slice(i, i + 200);
                    const { error: upErr } = await admin
                        .from('advertising_daily_stats')
                        .upsert(chunk, { onConflict: 'cabinet_id,campaign_id,stat_date' });
                    if (upErr) {
                        errorMsg += `upsert: ${upErr.message}; `;
                        status = 'partial';
                    } else {
                        rowsWritten += chunk.length;
                    }
                }
            }
        } catch (e) {
            status = 'error';
            errorMsg = (e as Error).message;
        }

        results.push({
            cabinet: cabinet.name,
            status,
            campaigns: campaignsFound,
            campaigns_meta_written: campaignsWritten,
            rows: rowsWritten,
            error: errorMsg || undefined,
            ms: Date.now() - cabStart,
        });

        await sleep(2000);
    }

    return json({
        ok: true,
        date_from: dateFrom,
        date_to: dateTo,
        cabinets_synced: results.length,
        total_ms: Date.now() - started,
        results,
    });
});

/** Кабинеты по свежести статистики: у кого она старее, тот идёт первым. */
async function staleFirstOrder(admin: any, cabinetIds: string[]): Promise<string[]> {
    const freshness = new Map<string, number>();
    for (const id of cabinetIds) {
        const { data } = await admin
            .from('advertising_daily_stats')
            .select('updated_at')
            .eq('cabinet_id', id)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        freshness.set(id, data?.updated_at ? new Date(String(data.updated_at)).getTime() : 0);
    }
    return [...cabinetIds].sort((a, b) => (freshness.get(a) ?? 0) - (freshness.get(b) ?? 0));
}

// Mirrors wb-proxy's `advert_list` action. Extended to also capture each
// campaign's `status`/`type` from the SAME /adv/v1/promotion/count response
// (grouped by type+status, so every advert_list item inherits its group's
// type/status) — no extra WB request needed for advertising_campaigns.
// Status codes: -1 удалена, 4 готова к запуску, 7 завершена, 8 отклонена,
// 9 активна, 11 на паузе.
async function fetchCampaignIdsAndMeta(
    token: string,
): Promise<{ ids: number[]; meta: Map<number, { status: number | null; type: number | null }> }> {
    const allIds: number[] = [];
    const meta = new Map<number, { status: number | null; type: number | null }>();
    try {
        const res1 = await fetch(`${ADV_API}/adv/v1/promotion/count`, { headers: { Authorization: token } });
        const text1 = await res1.text();
        if (res1.ok) {
            const data1 = JSON.parse(text1);
            const groups = data1?.adverts;
            if (Array.isArray(groups)) {
                for (const g of groups as Record<string, unknown>[]) {
                    const inner = g?.advert_list as Record<string, unknown>[] | undefined;
                    const groupStatus = g?.status != null ? Number(g.status) : null;
                    const groupType = g?.type != null ? Number(g.type) : null;
                    if (Array.isArray(inner)) {
                        for (const a of inner) {
                            if (!a?.advertId) continue;
                            const id = Number(a.advertId);
                            allIds.push(id);
                            meta.set(id, { status: groupStatus, type: groupType });
                        }
                    }
                }
            }
        }
    } catch (e) {
        console.warn('[advertising-sync] promotion/count error:', String(e));
    }
    if (!allIds.length) {
        try {
            const res2 = await fetch(`${ADV_API}/api/advert/v2/adverts?statuses=9%2C11`, { headers: { Authorization: token } });
            const text2 = await res2.text();
            if (res2.ok) {
                const data2 = JSON.parse(text2);
                const adverts: Record<string, unknown>[] = data2?.adverts || (Array.isArray(data2) ? data2 : []);
                for (const a of adverts) {
                    const id = Number(a.advertId ?? a.id ?? a.advert_id ?? 0);
                    if (!id) continue;
                    allIds.push(id);
                    const st = a.status != null ? Number(a.status) : null;
                    const ty = a.type != null ? Number(a.type) : null;
                    meta.set(id, { status: st, type: ty });
                }
            }
        } catch (e) {
            console.warn('[advertising-sync] advert/v2 error:', String(e));
        }
    }
    return { ids: [...new Set(allIds)], meta };
}

// Mirrors wb-proxy's `advert_campaigns` action — fetches name + payment_type
// (cpm/cpc) + bid_type (auto/manual, показывается в ЛК WB как «Единая
// ставка»/«Ручной»). Widen the statuses filter beyond what
// fetchCampaignIdsAndMeta returns so a campaign that changed status between
// the two calls (e.g. finished/declined mid-sync) still resolves its real
// WB data instead of falling back to placeholders.
async function fetchCampaignBudget(token: string, id: number): Promise<number | null> {
    try {
        const res = await fetch(`${ADV_API}/adv/v1/budget?id=${id}`, { headers: { Authorization: token } });
        if (!res.ok) return null;
        const d = await res.json();
        const n = Number(d?.total ?? d?.cash);
        return Number.isFinite(n) ? n : null;
    } catch (_e) {
        return null;
    }
}

async function fetchCampaignDetails(
    token: string,
): Promise<Map<number, { name: string; paymentType: string | null; bidType: string | null }>> {
    const map = new Map<number, { name: string; paymentType: string | null; bidType: string | null }>();
    try {
        const res = await fetch(`${ADV_API}/api/advert/v2/adverts?statuses=-1%2C4%2C7%2C8%2C9%2C11`, { headers: { Authorization: token } });
        const text = await res.text();
        if (res.ok) {
            const data = JSON.parse(text);
            const adverts: Record<string, unknown>[] = data?.adverts || (Array.isArray(data) ? data : []);
            for (const a of adverts) {
                const id = Number(a.advertId ?? a.id ?? a.advert_id ?? 0);
                if (!id) continue;
                // ВАЖНО: реальный /api/advert/v2/adverts кладёт name и
                // payment_type ВНУТРИ вложенного объекта `settings`, а не на
                // верхнем уровне записи — проверяем оба варианта.
                const settings = (a.settings as Record<string, unknown>) || {};
                const name = String(a.name ?? a.campaignName ?? settings.name ?? '').trim();
                const paymentType = (a.payment_type ?? settings.payment_type ?? null) as string | null;
                map.set(id, {
                    name,
                    paymentType,
                    bidType: a.bid_type != null ? String(a.bid_type) : null,
                });
            }
        }
    } catch (e) {
        console.warn('[advertising-sync] advert_campaigns details error:', String(e));
    }
    return map;
}

function sanitizeWbToken(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    return raw.replace(/^\uFEFF/, '').replace(/\s+/g, '').trim();
}

function isValidWbToken(token: string): boolean {
    return token.length > 50 && /^[\x21-\x7E]+$/.test(token);
}

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function json(data: unknown, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...CORS, 'Content-Type': 'application/json' },
    });
}
