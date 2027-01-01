import '../_shared/wb-user-agent.ts';
// Supabase Edge Function: wb-proxy
// Securely proxies all Wildberries API requests.
// Requires a valid user JWT in Authorization header.
// Verifies cabinet ownership before any WB API call.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Все запросы к WB идут с таймаутом: зависший ответ WB не должен держать воркер до лимита платформы.
const WB_FETCH_TIMEOUT_MS = 45_000;
const baseFetch = globalThis.fetch.bind(globalThis);
function fetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
    return baseFetch(input, init.signal ? init : { ...init, signal: AbortSignal.timeout(WB_FETCH_TIMEOUT_MS) });
}
import { getTelegramChatId, getTelegramToken } from '../_shared/telegram-routing.ts';
import { shouldSendTelegram } from '../_shared/telegram-gates.ts';
import { sendTelegramMessage } from '../_shared/notify-once.ts';
import { type CurrentPrice, type PriceItem } from '../_shared/price-guard.ts';
import { guardPriceChange, notifyPriceChange } from '../_shared/price-guard-run.ts';
import { isSuperAdminUser, isTeamMember } from '../_shared/cabinet-access.ts';
import {
    FINANCE_DASHBOARD_FIELDS,
    FINANCE_RAW_FIELDS,
    addLegacyRowToAgg,
    fetchSalesReportsDetailedPage,
    financeAggToRows,
    toLegacyFinanceRow,
    type FinanceAgg,
} from '../_shared/wb-finance-report.ts';
import { answerWbQuestion } from '../_shared/wb-restock-reply.ts';
import { WB_MAIN_PHOTO_SLOT } from '../_shared/ab-test-report-card.ts';
import {
    collectNmIds,
    extractBidsFromAdvert,
    fetchAdvertById,
    fetchMinBids,
    setAdvertBids,
} from '../_shared/wb-advert-bids.ts';
import {
    ADVERT_API,
    CHAT_API,
    FEEDBACKS_API,
    FINANCE_API,
    MARKET_API,
    PRICES_API,
    USERS_API,
    accessItemsForExistingUser,
    accessPresetItems,
    accessPresetLabel,
    findWbUserByPhone,
    isAccessPreset,
    isAlreadyAddedInviteError,
    normalizeWbInvitePhone,
    parseAccessPreset,
    updateWbUserAccess,
    userIdOf,
    wbError,
    wbSend,
    type AccessPreset,
} from '../_shared/wb-agent-wow.ts';
import {
    executeAdvRequest,
    isAdvHelperName,
    isAdvNamespaceRequest,
    parseAdvConfig,
    parseDryRun,
    parseReqPerMin,
    readAdvTokenFromVault,
    type WbAdvConfig,
} from '../_shared/wb-adv-proxy.ts';
import {
    buildClusterBoard,
    buildClusterItemsBody,
    buildClusterListBody,
    buildClusterStatsBody,
    buildMinusBody,
    buildPositionsBody,
    buildSetBidsBody,
    canSetClusterBids,
    chunkQueries,
    clusterBoardTotals,
    countClusterFilters,
    mergeClusterCorridors,
    parseBidRecommendations,
    parseClusterBids,
    parseClusterList,
    parseClusterStats,
    parseMinusList,
    parsePositionsReport,
    nmIdsFromAdvert,
    uniqueNmIds,
    type BidRecommendations,
    type ClusterPosition,
} from '../_shared/wb-cluster-board.ts';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANALYTICS_API = 'https://seller-analytics-api.wildberries.ru';

/** In-memory cache for heavy Content API actions (same seller token = shared WB rate limit). */
const PROXY_RESPONSE_CACHE = new Map<string, { ts: number; data: unknown }>();
const PROXY_CACHE_TTL_MS: Record<string, number> = {
    content_cards: 6 * 60 * 60 * 1000,
    product_photos: 24 * 60 * 60 * 1000,
};

function proxyCacheKey(action: string, cabinetId: string, params: Record<string, unknown>): string | null {
    if (action === 'product_photos') {
        const ids = [...new Set(((params.nmIds as number[]) || []).map(Number).filter(Boolean))].sort((a, b) => a - b);
        return ids.length ? `pp:${cabinetId}:${ids.join(',')}` : null;
    }
    if (action === 'content_cards') {
        const nmPart = Array.isArray(params.nmIds)
            ? [...params.nmIds].map(Number).filter(Boolean).sort((a, b) => a - b).join(',')
            : '';
        return `cc:${cabinetId}:${params.textSearch || ''}:${params.limit || 100}:${params.withPhoto ?? -1}:${nmPart}`;
    }
    return null;
}

function readProxyCache(key: string, ttlMs: number): unknown | null {
    const hit = PROXY_RESPONSE_CACHE.get(key);
    if (!hit || Date.now() - hit.ts > ttlMs) return null;
    return hit.data;
}

function writeProxyCache(key: string, data: unknown) {
    PROXY_RESPONSE_CACHE.set(key, { ts: Date.now(), data });
    if (PROXY_RESPONSE_CACHE.size > 400) {
        let oldestKey: string | null = null;
        let oldestTs = Infinity;
        for (const [k, v] of PROXY_RESPONSE_CACHE) {
            if (v.ts < oldestTs) { oldestTs = v.ts; oldestKey = k; }
        }
        if (oldestKey) PROXY_RESPONSE_CACHE.delete(oldestKey);
    }
}

function resolveAccessPreset(raw: unknown): AccessPreset {
    const fromParam = String(raw || '').trim();
    if (isAccessPreset(fromParam)) return fromParam;
    return parseAccessPreset(fromParam) || 'standard';
}

async function changeExistingUserAccess(
    token: string,
    phone: string,
    preset: AccessPreset,
): Promise<{ ok: true; userId: number; phone: string; preset: AccessPreset; label: string } | { ok: false; error: string; status: number }> {
    const found = await findWbUserByPhone(token, phone);
    if (found.error) return { ok: false, error: found.error, status: 400 };
    if (!found.user) {
        return { ok: false, error: 'Пользователь с этим номером в кабинете не найден.', status: 404 };
    }
    const userId = userIdOf(found.user);
    if (!userId) {
        return {
            ok: false,
            error: 'Приглашение ещё не принято — права сменятся после входа в кабинет WB.',
            status: 409,
        };
    }
    const access = accessItemsForExistingUser(preset);
    const upd = await updateWbUserAccess(token, userId, access);
    if (!upd.ok) return { ok: false, error: wbError(upd), status: upd.status >= 500 ? 502 : 400 };
    return {
        ok: true,
        userId,
        phone,
        preset,
        label: accessPresetLabel(preset),
    };
}

const VIEWER_READ_ACTIONS = new Set([
    'orders', 'stocks', 'stocks_fbo', 'stocks_fbs', 'finance_report', 'sales', 'sales_funnel_history', 'product_photos',
    'advert_list', 'advert_campaigns', 'advert_stats', 'advert_balance', 'advert_keyword_stats', 'advert_get_bids',
    'advert_bids_min', 'adv_cluster_board', 'goods_stocks_groups',
]);

// А/Б-менеджер (cabinet_viewers.role = 'ab') кроме чтения может менять фото карточки и искать карточки/позиции для теста; рекламу и остальное нет.
const AB_MANAGER_ACTIONS = new Set(['media_save', 'content_cards', 'seo_keyword_positions']);

serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

    // Контекст запроса для логов: по request_id из ответа находим строку в журнале функции (без токенов и тела).
    const ctx: Record<string, unknown> = { rid: crypto.randomUUID().slice(0, 8) };

    try {
        // ── Auth: verify JWT ──────────────────────────────────────────────────
        const authHeader = req.headers.get('Authorization') ?? '';
        if (!authHeader.startsWith('Bearer ')) {
            return json({ error: 'Unauthorized' }, 401);
        }
        const token = authHeader.replace('Bearer ', '');

        const supabaseUrl    = Deno.env.get('SUPABASE_URL')!;
        const supabaseAnon   = Deno.env.get('SUPABASE_ANON_KEY')!;
        const supabaseService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

        // Verify the user's session token
        const userClient = createClient(supabaseUrl, supabaseAnon, {
            global: { headers: { Authorization: `Bearer ${token}` } }
        });
        const { data: { user }, error: authErr } = await userClient.auth.getUser();
        if (authErr || !user) return json({ error: 'Invalid session' }, 401);
        ctx.user = user.id;

        const isSuperAdmin = isSuperAdminUser(user);
        const adminCheck = createClient(supabaseUrl, supabaseService);
        // Сотрудники из allowed_users работают с любым кабинетом, как супер-админ.
        const allCabinets = isSuperAdmin || await isTeamMember(adminCheck, user.email);

        if (!isSuperAdmin) {
            const { data: space, error: spaceErr } = await adminCheck
                .from('spaces')
                .select('status')
                .eq('user_id', user.id)
                .maybeSingle();

            if (spaceErr) return json({ error: 'Space status check failed' }, 500);
            if (!space || space.status !== 'active') {
                const msg = space?.status === 'blocked'
                    ? 'Спейс заблокирован. Обратитесь в поддержку.'
                    : 'Спейс ожидает активации администратором.';
                return json({ error: msg, code: 'SPACE_INACTIVE', status: space?.status || 'pending' }, 403);
            }
            // Данные WB через прокси — платные разделы (бесплатно только Акылай, у неё свои функции).
            if (!allCabinets) {
                const { data: paid } = await adminCheck.rpc('paid_access_for', { p_user: user.id });
                if (paid !== true) return json({ error: 'Раздел доступен на платных тарифах', code: 'PAYWALL' }, 402);
            }
        }

        // ── Parse body ────────────────────────────────────────────────────────
        const body = await req.json().catch(() => ({}));
        const { action, params = {}, cabinet_id } = body;

        ctx.action = action; ctx.cabinet = cabinet_id;
        if (!cabinet_id) return json({ error: 'cabinet_id required' }, 400);

        // ── Verify cabinet ownership ──────────────────────────────────────────
        const admin = createClient(supabaseUrl, supabaseService);
        let cabQuery = admin
            .from('cabinets')
            .select('wb_token, name, user_id')
            .eq('id', cabinet_id);
        if (!allCabinets) cabQuery = cabQuery.eq('user_id', user.id);
        let { data: cab, error: cabErr } = await cabQuery.maybeSingle();

        // Владелец и гость кабинета (cabinet_viewers) только читают: из действий пускаем лишь чтение.
        let viewerRead = false;
        if (!cab && !cabErr && !allCabinets && (VIEWER_READ_ACTIONS.has(String(action)) || AB_MANAGER_ACTIONS.has(String(action)))) {
            const { data: grant } = await admin.from('cabinet_viewers').select('cabinet_id, role')
                .eq('cabinet_id', cabinet_id).eq('user_id', user.id).maybeSingle();
            // Действия А/Б-менеджера доступны только ему, обычному гостю нет
            if (grant && !VIEWER_READ_ACTIONS.has(String(action)) && (grant as { role?: string }).role !== 'ab') return json({ error: 'Режим просмотра: изменять данные нельзя' }, 403);
            if (grant) {
                const r = await admin.from('cabinets').select('wb_token, name, user_id').eq('id', cabinet_id).maybeSingle();
                cab = r.data; cabErr = r.error; viewerRead = true;
            }
        }

        if (cabErr || !cab) return json({ error: 'Кабинет не найден или нет доступа' }, 403);

        // ── /adv/* advertising namespace (docs/autobidder.md §2, §11.3) ─────
        // Старые action-ветки ниже не меняем. Токен — из Vault, не из wb_token.
        const reqUrl = new URL(req.url);
        const proxySubpath = reqUrl.pathname.replace(/^.*?\/wb-proxy/, '');
        const advPath = (body as Record<string, unknown>).path
            ?? (body as Record<string, unknown>).relative_path
            ?? (params as Record<string, unknown>).path;
        if (viewerRead && isAdvNamespaceRequest({
            subpath: proxySubpath, action, path: advPath,
            namespace: (body as Record<string, unknown>).namespace,
        })) return json({ error: 'Режим просмотра: изменять данные нельзя' }, 403);
        if (isAdvNamespaceRequest({
            subpath: proxySubpath,
            action,
            path: advPath,
            namespace: (body as Record<string, unknown>).namespace,
        })) {
            const { data: advCab, error: advCabErr } = await admin
                .from('cabinets')
                .select('adv_token_secret_id, adv_token_valid')
                .eq('id', cabinet_id)
                .maybeSingle();
            if (advCabErr || !advCab) {
                return json({ error: 'Кабинет не найден или нет колонок adv_token_*', code: 'ADV_CABINET' }, 400);
            }
            const advToken = await readAdvTokenFromVault(admin, advCab.adv_token_secret_id);
            if (!advToken) {
                return json({
                    error: 'Рекламный токен не настроен (Vault adv_token_secret_id)',
                    code: 'ADV_TOKEN_MISSING',
                    cabinet_id,
                }, 400);
            }
            const advBody = (body as Record<string, unknown>).body
                ?? (isAdvHelperName(action) ? params : undefined);
            const advResult = await executeAdvRequest({
                cabinetId: String(cabinet_id),
                token: advToken,
                tokenKey: String(advCab.adv_token_secret_id),
                dryRun: parseDryRun(Deno.env.get('DRY_RUN')),
                reqPerMin: parseReqPerMin(Deno.env.get('WB_ADV_REQ_PER_MIN')),
                fetchFn: fetch,
                onAuthFailure: async () => {
                    await admin.from('cabinets').update({
                        adv_token_valid: false,
                        adv_token_checked_at: new Date().toISOString(),
                    }).eq('id', cabinet_id);
                },
            }, {
                action,
                path: advPath,
                method: (body as Record<string, unknown>).method ?? req.method,
                subpath: proxySubpath,
                body: advBody,
                query: Object.fromEntries(reqUrl.searchParams),
                params,
            });
            return json(advResult.data, advResult.status);
        }

        // IMPORTANT — DO NOT CHANGE THIS: one cabinet = one WB token, and that
        // single token already has ALL scopes (stats, content, promotion,
        // analytics, etc). There is no separate "content token". Never add
        // fallback/probe logic between "content token" and "main token" again —
        // WB_TOKEN is used for every single API call, always.
        const WB_TOKEN = sanitizeWbToken(cab.wb_token);
        const WB_CONTENT_TOKEN = WB_TOKEN;
        const WB_PROMO_TOKEN = WB_TOKEN;
        if (!WB_TOKEN) return json({ error: 'WB token not configured for this cabinet' }, 400);
        if (!isValidWbToken(WB_TOKEN)) {
            return json({ error: 'WB token contains invalid characters. Re-paste the token in Supabase without spaces or line breaks.' }, 400);
        }

        // ── Route to WB API ───────────────────────────────────────────────────
        let result: unknown;

        switch (action) {

            // ── Statistics API ──────────────────────────────────────────────
            case 'orders': {
                const url = `https://statistics-api.wildberries.ru/api/v1/supplier/orders?dateFrom=${params.dateFrom || '2020-01-01'}&flag=0`;
                const wbRes = await fetch(url, { headers: { Authorization: WB_TOKEN } });
                return streamWbResponse(wbRes);
            }
            case 'stocks':
            case 'stocks_fbo': {
                // Старый GET /api/v1/supplier/stocks отключён WB (PLUG-404).
                // FBO: POST /api/analytics/v1/stocks-report/wb-warehouses.
                try {
                    const payload = await wbPost(
                        'https://seller-analytics-api.wildberries.ru/api/analytics/v1/stocks-report/wb-warehouses',
                        WB_TOKEN,
                        { nmIds: params.nmIds || [], limit: Number(params.limit) || 250000, offset: Number(params.offset) || 0 },
                    ) as { data?: { items?: Record<string, unknown>[] } };
                    const items = payload?.data?.items || [];
                    result = items.map((s) => ({
                        nmId: s.nmId,
                        chrtId: s.chrtId,
                        barcode: String(s.chrtId ?? ''),
                        warehouseName: s.warehouseName || '',
                        quantity: s.quantity || 0,
                        inWayToClient: s.inWayToClient || 0,
                        inWayFromClient: s.inWayFromClient || 0,
                        stockScheme: 'fbo',
                    }));
                } catch (e) {
                    console.warn('[wb-proxy] stocks_fbo error:', String(e));
                    return json({ error: `WB stocks FBO: ${String(e)}` }, (e as { status?: number })?.status || 502);
                }
                break;
            }
            case 'stocks_fbs': {
                try {
                    result = await fetchFbsStocksViaProxy(WB_TOKEN, params as Record<string, unknown>);
                } catch (e) {
                    console.warn('[wb-proxy] stocks_fbs error:', String(e));
                    return json({ error: `WB stocks FBS: ${String(e)}` }, (e as { status?: number })?.status || 502);
                }
                break;
            }
            // Списание остатков FBS (короба уехали на FBO). Только команда. Без apply возвращает таблицу «было → станет»,
            // с apply отправляет на WB. Вычитаем из текущего остатка одного склада; если остатка не хватает, размер пропускаем.
            case 'fbs_stock_adjust': {
                if (!allCabinets) return json({ error: 'Только для команды' }, 403);
                const pp = params as { warehouse?: string; items?: { nm_id?: number; size?: string; qty?: number }[]; apply?: boolean };
                const wanted = (pp.items || []).filter((x) => x && Number(x.nm_id) > 0 && String(x.size || '') && Number(x.qty) > 0).slice(0, 500);
                if (!wanted.length) return json({ error: 'Нет позиций' }, 400);
                const whName = String(pp.warehouse || '').trim();
                if (!whName) return json({ error: 'Не указан склад' }, 400);
                const whs = await wbGet('https://marketplace-api.wildberries.ru/api/v3/warehouses', WB_TOKEN) as { id?: number; name?: string }[];
                const wh = (Array.isArray(whs) ? whs : []).find((w) => String(w.name || '').trim() === whName);
                if (!wh?.id) return json({ error: `Склад «${whName}» не найден в WB` }, 404);
                const { data: bc } = await admin.from('wb_stocks').select('nm_id, tech_size, barcode')
                    .eq('cabinet_id', cabinet_id).eq('stock_scheme', 'fbs').eq('warehouse_name', whName)
                    .in('nm_id', [...new Set(wanted.map((x) => Number(x.nm_id)))]);
                const codeOf = new Map((bc || []).map((r: { nm_id: number; tech_size: string; barcode: string }) => [`${r.nm_id}|${r.tech_size}`, String(r.barcode)]));
                const skus = wanted.map((x) => codeOf.get(`${x.nm_id}|${x.size}`)).filter(Boolean) as string[];
                const live = skus.length
                    ? await wbPost(`https://marketplace-api.wildberries.ru/api/v3/stocks/${wh.id}`, WB_TOKEN, { skus }) as { stocks?: { sku?: string; amount?: number }[] }
                    : { stocks: [] };
                const now = new Map((live.stocks || []).map((x) => [String(x.sku), Number(x.amount || 0)]));
                const rows = wanted.map((x) => {
                    const sku = codeOf.get(`${x.nm_id}|${x.size}`) || '';
                    const was = sku ? (now.get(sku) ?? 0) : 0;
                    const qty = Number(x.qty);
                    const ok = !!sku && was >= qty;
                    return { nm_id: Number(x.nm_id), size: String(x.size), qty, sku, was, will: ok ? was - qty : was, ok, why: !sku ? 'нет штрихкода на складе' : was < qty ? 'на складе меньше, чем нужно' : '' };
                });
                const toSend = rows.filter((r) => r.ok).map((r) => ({ sku: r.sku, amount: r.will }));
                let sent = 0;
                if (pp.apply && toSend.length) {
                    for (let i = 0; i < toSend.length; i += 100) {
                        const chunk = toSend.slice(i, i + 100);
                        const resp = await fetch(`https://marketplace-api.wildberries.ru/api/v3/stocks/${wh.id}`, {
                            method: 'PUT', headers: { Authorization: WB_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ stocks: chunk }),
                        });
                        if (!resp.ok) return json({ error: `WB отказал (${resp.status}): ${(await resp.text().catch(() => '')).slice(0, 300)}`, sent, rows }, 502);
                        sent += chunk.length;
                        await sleep(300);
                    }
                }
                result = { applied: !!pp.apply, sent, warehouse: whName, rows };
                break;
            }
            case 'finance_report': {
                const dateFrom = String(params.dateFrom || '').split('T')[0];
                const dateTo   = String(params.dateTo   || '').split('T')[0];
                const limit    = Math.min(Number(params.limit) || 10000, 100000);
                const maxPages = params.aggregate ? 8 : 6;
                const filterNmId = params.nmId != null ? String(params.nmId) : null;
                const period = String(params.period || 'daily') === 'weekly' ? 'weekly' : 'daily';
                let rrdId: string | number = (params.rrdid ?? params.rrdId ?? 0) as string | number;

                const nextPage = async () => {
                    const page = await fetchSalesReportsDetailedPage({
                        token: WB_TOKEN,
                        dateFrom,
                        dateTo,
                        rrdId,
                        limit,
                        period,
                        fields: params.aggregate ? FINANCE_RAW_FIELDS : FINANCE_DASHBOARD_FIELDS,
                    });
                    if (page.status === 429) {
                        const err = new Error(`WB API 429: finance detailed retry ${page.retryAfter || 60}s`) as Error & { status?: number };
                        err.status = 429;
                        throw err;
                    }
                    return page;
                };

                if (params.aggregate) {
                    const byKey = new Map<string, FinanceAgg>();
                    for (let attempt = 0; attempt < maxPages; attempt++) {
                        const page = await nextPage();
                        if (!page.rows.length) break;
                        for (const row of page.rows) {
                            addLegacyRowToAgg(byKey, toLegacyFinanceRow(row), filterNmId);
                        }
                        if (page.rows.length < limit || !page.nextRrdId || String(page.nextRrdId) === String(rrdId)) break;
                        rrdId = page.nextRrdId;
                    }
                    result = financeAggToRows(byKey);
                    break;
                }

                const rows: Record<string, unknown>[] = [];
                for (let attempt = 0; attempt < maxPages; attempt++) {
                    const page = await nextPage();
                    if (!page.rows.length) break;
                    for (const row of page.rows) rows.push(toLegacyFinanceRow(row));
                    if (page.rows.length < limit || !page.nextRrdId || String(page.nextRrdId) === String(rrdId)) break;
                    rrdId = page.nextRrdId;
                }
                result = rows;
                break;
            }
            case 'sales': {
                const url = `https://statistics-api.wildberries.ru/api/v1/supplier/sales?dateFrom=${params.dateFrom || '2020-01-01'}&flag=0`;
                result = await wbGet(url, WB_TOKEN);
                break;
            }

            // ── Marketplace API (Supplies) ──────────────────────────────────
            case 'supplies': {
                const limit  = Math.min(Number(params.limit) || 100, 1000);
                const next   = Number(params.next ?? 0);
                const url = `https://marketplace-api.wildberries.ru/api/v3/supplies?limit=${limit}&next=${next}`;
                result = await wbGet(url, WB_TOKEN);
                break;
            }
            case 'supply_orders': {
                const url = `https://marketplace-api.wildberries.ru/api/v3/supplies/${params.supplyId}/orders`;
                result = await wbGet(url, WB_TOKEN);
                break;
            }
            case 'fbw_supplies': {
                const limit = Math.min(Number(params.limit) || 1000, 1000);
                const offset = Number(params.offset || 0);
                const url = `https://supplies-api.wildberries.ru/api/v1/supplies?limit=${limit}&offset=${offset}`;
                result = await wbPost(url, WB_TOKEN, params.filters || {});
                break;
            }
            case 'fbw_supply_goods': {
                const supplyId = String(params.supplyId || '').trim();
                if (!supplyId) return json({ error: 'supplyId required' }, 400);
                const limit = Math.min(Number(params.limit) || 1000, 1000);
                const offset = Number(params.offset || 0);
                const url = `https://supplies-api.wildberries.ru/api/v1/supplies/${encodeURIComponent(supplyId)}/goods?limit=${limit}&offset=${offset}`;
                result = await wbGet(url, WB_TOKEN);
                break;
            }
            case 'fbw_supply_detail': {
                const supplyId = String(params.supplyId || '').trim();
                if (!supplyId) return json({ error: 'supplyId required' }, 400);
                const url = `https://supplies-api.wildberries.ru/api/v1/supplies/${encodeURIComponent(supplyId)}`;
                result = await wbGet(url, WB_TOKEN);
                break;
            }
            case 'supply_barcode': {
                const url = `https://marketplace-api.wildberries.ru/api/v3/supplies/${params.supplyId}/barcode?type=png`;
                const res = await fetch(url, { headers: { Authorization: WB_TOKEN } });
                result = await res.json();
                break;
            }
            case 'stickers': {
                const url = 'https://marketplace-api.wildberries.ru/api/v3/orders/stickers?type=png&width=58&height=40';
                const res = await fetch(url, {
                    method: 'POST',
                    headers: { Authorization: WB_TOKEN, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ orders: params.orderIds })
                });
                result = await res.json();
                break;
            }

            // ── Content API ─────────────────────────────────────────────────
            case 'content_cards': {
                const ccKey = params.force ? null : proxyCacheKey('content_cards', cabinet_id, params as Record<string, unknown>);
                if (ccKey) {
                    const cached = readProxyCache(ccKey, PROXY_CACHE_TTL_MS.content_cards);
                    if (cached) { result = cached; break; }
                }
                // Note: filter.nmID (array) is NOT a real WB Content API field —
                // it's silently ignored. Only textSearch (single value) works
                // for looking up a specific article. Empty textSearch = весь
                // каталог; листаем cursor, иначе новые карточки без заказов
                // не попадут в РНП.
                const pageLimit = Math.min(Number(params.limit) || 100, 100);
                const textSearch = String(params.textSearch || (params.nmIds?.[0] ?? ''));
                const allCards: unknown[] = [];
                let cursorNmId = params.cursorNmId ? Number(params.cursorNmId) : 0;
                let cursorUpdatedAt = params.cursorUpdatedAt ? String(params.cursorUpdatedAt) : '';
                try {
                    for (let page = 0; page < 20; page++) {
                        const body = {
                            settings: {
                                sort: { ascending: false },
                                filter: { textSearch, withPhoto: params.withPhoto ?? -1 },
                                cursor: {
                                    limit: pageLimit,
                                    ...(cursorNmId ? { nmID: cursorNmId } : {}),
                                    ...(cursorUpdatedAt ? { updatedAt: cursorUpdatedAt } : {}),
                                },
                            },
                        };
                        const pageRes = await wbPost(
                            'https://content-api.wildberries.ru/content/v2/get/cards/list',
                            WB_TOKEN, body
                        ) as Record<string, unknown>;
                        const cards = (pageRes?.cards || (pageRes?.data as Record<string, unknown>)?.cards || []) as unknown[];
                        if (Array.isArray(cards)) allCards.push(...cards);
                        const cur = (pageRes?.cursor || {}) as Record<string, unknown>;
                        const nextNm = Number(cur.nmID || cur.nmId || 0);
                        const nextAt = String(cur.updatedAt || '');
                        if (!cards.length || cards.length < pageLimit || !nextNm) break;
                        cursorNmId = nextNm;
                        cursorUpdatedAt = nextAt;
                    }
                    result = { cards: allCards };
                } catch (e) {
                    const status = (e as { status?: number })?.status;
                    if (status === 401 || status === 403) {
                        console.warn('[wb-proxy] content_cards auth:', String(e));
                        result = { cards: [] };
                    } else throw e;
                }
                if (ccKey) writeProxyCache(ccKey, result);
                break;
            }
            case 'product_photos': {
                const ppKey = proxyCacheKey('product_photos', cabinet_id, params as Record<string, unknown>);
                if (ppKey) {
                    const cached = readProxyCache(ppKey, PROXY_CACHE_TTL_MS.product_photos);
                    if (cached) { result = cached; break; }
                }
                // PRIMARY: public WB media CDN (basket-XX.wbbasket.ru) — needs NO
                // seller token at all, so it's immune to invalid/expired content
                // tokens. WB shards products across basket hosts by `vol`
                // (nmId / 100000); there's no public mapping table anymore, so we
                // resolve it by probing card.json (a few hundred bytes) across
                // basket hosts. All probing happens server-side (Deno) so DNS/404
                // failures never reach the user's browser console. Once the
                // correct basket for a vol is found, it's reused for every other
                // requested nmId that shares the same vol (no extra probing).
                const nmIds: number[] = [...new Set((params.nmIds || []).map(Number).filter(Boolean))];
                const out: Record<string, string> = {};
                const gallery: Record<string, string[]> = {};
                const debug = { requested: nmIds.length, viaBasket: 0, viaContent: 0, notFound: 0 };
                if (!nmIds.length) { result = out; break; }

                const basketByVol = new Map<number, number>();
                const stillNeed: number[] = [];
                const basketDeadline = Date.now() + 20000; // safety budget for CDN probing

                for (const nm of nmIds) {
                    if (Date.now() > basketDeadline) { stillNeed.push(nm); continue; }
                    const vol = Math.floor(nm / 100000);
                    const part = Math.floor(nm / 1000);
                    let basket = basketByVol.get(vol);
                    if (basket == null) {
                        const found = await probeBasketHost(vol, part, nm);
                        if (found) { basket = found; basketByVol.set(vol, found); }
                    }
                    if (basket == null) { stillNeed.push(nm); continue; }

                    const urls = await verifyPhotoUrls(basket, vol, part, nm);
                    if (urls.length) {
                        out[String(nm)] = urls[0];
                        if (urls.length > 1) gallery[String(nm)] = urls;
                        debug.viaBasket++;
                    } else {
                        stillNeed.push(nm);
                    }
                }

                // FALLBACK: seller Content API for anything the public CDN probe
                // couldn't resolve (e.g. brand-new cards not yet on the CDN).
                if (stillNeed.length) {
                    const contentDeadline = Date.now() + 15000;
                    for (const nm of stillNeed) {
                        if (Date.now() > contentDeadline) { debug.notFound++; continue; }
                        const body = { settings: { filter: { textSearch: String(nm), withPhoto: -1 }, cursor: { limit: 100 } } };
                        try {
                            const cards = await wbPost(
                                'https://content-api.wildberries.ru/content/v2/get/cards/list',
                                WB_TOKEN, body
                            ) as { cards?: Record<string, unknown>[] };
                            const card = (cards?.cards || []).find(c => Number(c.nmID ?? c.nmId ?? 0) === nm);
                            if (card) {
                                const photos = (card.photos as Record<string, string>[] | undefined) || [];
                                const urls = photos.map(ph => {
                                    let u = ph?.big || ph?.c516x688 || ph?.c246x328 || ph?.tm || '';
                                    if (u && u.startsWith('//')) u = 'https:' + u;
                                    return u;
                                }).filter(Boolean);
                                if (urls.length) {
                                    out[String(nm)] = urls[0];
                                    gallery[String(nm)] = urls;
                                    debug.viaContent++;
                                } else debug.notFound++;
                            } else debug.notFound++;
                        } catch (e) {
                            console.warn('[wb-proxy] product_photos content fallback nm', nm, ':', String(e));
                            debug.notFound++;
                        }
                        await sleep(120);
                    }
                }

                console.log('[wb-proxy] product_photos debug:', JSON.stringify(debug));
                (out as Record<string, unknown>)._debug = debug;
                (out as Record<string, unknown>)._gallery = gallery;
                result = out;
                if (ppKey) writeProxyCache(ppKey, result);
                break;
            }

            // ── Promotion (Advertising) API v2/v3 ──────────────────────────
            case 'advert_list': {
                // GET /adv/v1/promotion/count — all campaigns grouped by type/status
                const allIds: number[] = [];
                try {
                    const res1 = await fetch('https://advert-api.wildberries.ru/adv/v1/promotion/count', {
                        headers: { Authorization: WB_PROMO_TOKEN }
                    });
                    const text1 = await res1.text();
                    console.log('[wb-proxy] promotion/count status:', res1.status, 'body:', text1.slice(0, 600));
                    if (res1.ok) {
                        const data1 = JSON.parse(text1);
                        // Structure: { adverts: [{ type, status, count, advert_list: [{advertId, changeTime}] }] }
                        const groups = data1?.adverts;
                        if (Array.isArray(groups)) {
                            for (const g of groups as Record<string, unknown>[]) {
                                const inner = g?.advert_list as Record<string, unknown>[] | undefined;
                                if (Array.isArray(inner)) {
                                    for (const a of inner) {
                                        if (a?.advertId) allIds.push(Number(a.advertId));
                                    }
                                }
                            }
                        }
                    }
                } catch(e) {
                    console.warn('[wb-proxy] promotion/count error:', String(e));
                }
                // Fallback: /api/advert/v2/adverts?statuses=9,11
                if (!allIds.length) {
                    try {
                        const res2 = await fetch('https://advert-api.wildberries.ru/api/advert/v2/adverts?statuses=9%2C11', {
                            headers: { Authorization: WB_PROMO_TOKEN }
                        });
                        const text2 = await res2.text();
                        console.log('[wb-proxy] advert/v2 status:', res2.status, 'body:', text2.slice(0, 600));
                        if (res2.ok) {
                            const data2 = JSON.parse(text2);
                            const adverts: Record<string, unknown>[] = data2?.adverts || (Array.isArray(data2) ? data2 : []);
                            for (const a of adverts) {
                                const id = a?.advertId ?? a?.id ?? a?.advert_id;
                                if (id) allIds.push(Number(id));
                            }
                        }
                    } catch(e) {
                        console.warn('[wb-proxy] advert/v2 error:', String(e));
                    }
                }
                console.log('[wb-proxy] advert_list: found', allIds.length, 'IDs');
                result = { ids: allIds };
                break;
            }
            case 'advert_campaigns': {
                const campaigns: { id: number; name: string; status: number; statusLabel: string; type: number | null; paymentType: string | null; bidType: string | null }[] = [];
                const statusMap: Record<number, string> = {
                    4: 'Готова', 7: 'Завершена', 8: 'Отклонена', 9: 'Работает', 11: 'Остановлен',
                };
                const idsFilter = params.advertIds ? `&ids=${(params.advertIds as (number|string)[]).join(',')}` : '';
                try {
                    const res = await fetch(
                        `https://advert-api.wildberries.ru/api/advert/v2/adverts?statuses=4%2C9%2C11${idsFilter}`,
                        { headers: { Authorization: WB_PROMO_TOKEN } },
                    );
                    const text = await res.text();
                    if (res.ok) {
                        const data = JSON.parse(text);
                        const adverts: Record<string, unknown>[] = data?.adverts || (Array.isArray(data) ? data : []);
                        for (const a of adverts) {
                            const id = Number(a.advertId ?? a.id ?? a.advert_id ?? 0);
                            if (!id) continue;
                            const status = Number(a.status ?? 0);
                            // Название кампании должно совпадать 1:1 с тем, что
                            // продавец видит в личном кабинете WB (cmp.wildberries.ru).
                            // ВАЖНО: в реальном ответе /api/advert/v2/adverts имя и
                            // payment_type лежат ВНУТРИ вложенного объекта `settings`,
                            // а не на верхнем уровне (в отличие от документации/SDK) —
                            // проверяем оба варианта на случай, если WB поменяет форму.
                            const settings = (a.settings as Record<string, unknown>) || {};
                            const rawName = String(
                                a.name
                                ?? a.campaignName
                                ?? settings.name
                                ?? settings.campaignName
                                ?? settings.campaign_name
                                ?? '',
                            ).trim();
                            const paymentType = (a.payment_type ?? settings.payment_type ?? null) as string | null;
                            campaigns.push({
                                id,
                                name: rawName || `Кампания ${id}`,
                                status,
                                statusLabel: statusMap[status] || 'Остановлен',
                                type: a.type != null ? Number(a.type) : null,
                                paymentType,
                                bidType: a.bid_type != null ? String(a.bid_type) : null,
                            });
                        }
                    } else {
                        console.warn('[wb-proxy] advert_campaigns status:', res.status, text.slice(0, 300));
                    }
                } catch (e) {
                    console.warn('[wb-proxy] advert_campaigns error:', String(e));
                }
                result = { campaigns };
                break;
            }
            case 'advert_stats': {
                // GET /adv/v3/fullstats — max 50 ids per request, max 31 days
                const ids: (number | string)[] = params.advertIds || [];
                if (!ids.length) { result = []; break; }

                const dateFrom = params.dateFrom || new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0];
                const dateTo   = params.dateTo   || new Date().toISOString().split('T')[0];

                const begin = new Date(dateFrom);
                const end   = new Date(dateTo);
                const dateChunks: { from: string; to: string }[] = [];
                let cur = new Date(begin);
                while (cur <= end) {
                    const chunkEnd = new Date(cur);
                    chunkEnd.setDate(chunkEnd.getDate() + 29);
                    if (chunkEnd > end) chunkEnd.setTime(end.getTime());
                    dateChunks.push({ from: cur.toISOString().split('T')[0], to: chunkEnd.toISOString().split('T')[0] });
                    cur = new Date(chunkEnd);
                    cur.setDate(cur.getDate() + 1);
                }

                const allStats: unknown[] = [];
                for (const dc of dateChunks) {
                    for (let i = 0; i < ids.length; i += 50) {
                        const chunk = ids.slice(i, i + 50).join(',');
                        try {
                            const url = `https://advert-api.wildberries.ru/adv/v3/fullstats?ids=${chunk}&beginDate=${dc.from}&endDate=${dc.to}`;
                            const data = await wbGet(url, WB_PROMO_TOKEN);
                            if (Array.isArray(data)) allStats.push(...data);
                            else console.warn('[wb-proxy] advert_stats non-array response:', typeof data);
                        } catch(e) {
                            console.warn('[wb-proxy] advert_stats chunk error:', String(e));
                        }
                    }
                }
                console.log(`[wb-proxy] advert_stats: ${allStats.length} campaign-stats returned`);
                result = allStats;
                break;
            }

            // ── Финансы: баланс рекламного кабинета ──────────────────────────
            case 'advert_balance': {
                const url = 'https://advert-api.wildberries.ru/adv/v1/balance';
                const wbRes = await fetch(url, { headers: { Authorization: WB_PROMO_TOKEN } });
                const text = await wbRes.text();
                if (!wbRes.ok) {
                    console.warn('[wb-proxy] advert_balance failed:', wbRes.status, text.slice(0, 300));
                    return json({ error: `WB balance error ${wbRes.status}` }, wbRes.status >= 500 ? 502 : 400);
                }
                result = JSON.parse(text);
                break;
            }

            // ── Деньги рекламы: три кошелька (счёт, баланс, бонусы), списания и пополнения за период (до 31 дня). Только чтение ──
            case 'advert_money': {
                const day = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
                const from = day(params.from), to = day(params.to);
                if (!from || !to) return json({ error: 'from, to: YYYY-MM-DD' }, 400);
                const get = async (path: string) => {
                    const r = await fetch('https://advert-api.wildberries.ru/adv/v1/' + path, { headers: { Authorization: WB_PROMO_TOKEN } });
                    const t = await r.text();
                    if (r.status === 204) return { data: [] };
                    if (!r.ok) { console.warn('[wb-proxy] advert_money', path.split('?')[0], r.status, t.slice(0, 200)); return { error: r.status }; }
                    return { data: t ? JSON.parse(t) : [] };
                };
                const [balance, spend, payments] = await Promise.all([get('balance'), get(`upd?from=${from}&to=${to}`), get(`payments?from=${from}&to=${to}`)]);
                result = { balance, spend, payments };
                break;
            }

            // ── Остаток денег кампаний. Только чтение WB; у WB лимит 4 запроса в секунду ──
            case 'advert_budgets': {
                const ids = [...new Set((Array.isArray(params.ids) ? params.ids : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0))].slice(0, 40) as number[];
                const budgets: Record<string, number> = {};
                for (const [i, id] of ids.entries()) {
                    if (i) await new Promise((r) => setTimeout(r, 270));
                    const r = await fetch(`https://advert-api.wildberries.ru/adv/v1/budget?id=${id}`, { headers: { Authorization: WB_PROMO_TOKEN } });
                    const t = await r.text();
                    if (!r.ok) { console.warn('[wb-proxy] advert_budgets', r.status, t.slice(0, 120)); if (r.status === 429 || r.status === 401) break; continue; }
                    const total = Number(JSON.parse(t || '{}').total);
                    if (Number.isFinite(total)) budgets[id] = total;
                }
                result = { budgets };
                break;
            }

            // ── Пополнение баланса одной кампании ────────────────────────────
            // POST /adv/v1/budget/deposit?id={id} {sum, type:1 (баланс), return:true}.
            // Деньги списываются с баланса рекламного кабинета WB, поэтому сумма ограничена.
            case 'advert_deposit': {
                const advertId = Number(params.advertId || 0);
                const sum = Math.round(Number(params.sum || 0));
                if (!advertId) return json({ error: 'advertId required' }, 400);
                if (!Number.isFinite(sum) || sum < 500 || sum > 1_000_000) {
                    return json({ error: 'Сумма пополнения от 500 до 1 000 000 ₽' }, 400);
                }
                const url = `https://advert-api.wildberries.ru/adv/v1/budget/deposit?id=${advertId}`;
                const wbRes = await fetch(url, {
                    method: 'POST',
                    headers: { Authorization: WB_PROMO_TOKEN, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sum, type: 1, return: true }),
                });
                const text = await wbRes.text();
                if (!wbRes.ok) {
                    console.warn('[wb-proxy] advert_deposit failed:', wbRes.status, text.slice(0, 300));
                    let detail = text.slice(0, 200);
                    try {
                        const parsed = JSON.parse(text);
                        detail = String(parsed?.error || parsed?.errorText || parsed?.message || detail);
                    } catch { /* не JSON */ }
                    let friendly = '';
                    if (wbRes.status === 401 || wbRes.status === 403) {
                        friendly = 'Токен WB не имеет прав на пополнение рекламы. Включите у токена категорию «Продвижение» с доступом на изменение.';
                    } else if (/balance|баланс|недостаточно|insufficient/i.test(detail)) {
                        friendly = 'На балансе рекламного кабинета WB не хватает средств для пополнения РК.';
                    }
                    return json({ error: friendly || `WB deposit error ${wbRes.status}: ${detail}` }, wbRes.status >= 500 ? 502 : 400);
                }
                let total: number | null = null;
                try { const parsed = JSON.parse(text); if (parsed && parsed.total != null) total = Number(parsed.total); } catch { /* пустое тело */ }
                try {
                    if (total != null) {
                        await admin.from('advertising_campaigns').update({ budget_total: total })
                            .eq('cabinet_id', cabinet_id).eq('campaign_id', advertId);
                    }
                } catch (e) { console.warn('[wb-proxy] advert_deposit budget cache:', String(e)); }
                result = { ok: true, advertId, sum, total };
                break;
            }

            // ── Управление кампанией: старт / пауза ──────────────────────────
            // GET /adv/v0/start|pause?id={id}. Ставки/бюджет не трогаем —
            // это только включение/выключение уже настроенной кампании.
            case 'advert_start':
            case 'advert_pause': {
                const advertId = Number(params.advertId || 0);
                if (!advertId) return json({ error: 'advertId required' }, 400);
                const verb = action === 'advert_start' ? 'start' : 'pause';
                const url = `https://advert-api.wildberries.ru/adv/v0/${verb}?id=${advertId}`;
                const wbRes = await fetch(url, { method: 'GET', headers: { Authorization: WB_PROMO_TOKEN } });
                const text = await wbRes.text();
                if (!wbRes.ok) {
                    console.warn(`[wb-proxy] ${action} failed:`, wbRes.status, text.slice(0, 300));
                    // WB часто отдаёт пустое тело или неинформативный текст на
                    // 400/401/403 для этих ручек — переводим типовые случаи в
                    // понятное сообщение вместо голого "WB start error 400".
                    let detail = text.slice(0, 200);
                    try {
                        const parsed = JSON.parse(text);
                        detail = String(parsed?.error || parsed?.errorText || parsed?.message || detail);
                    } catch { /* not json, keep raw text */ }
                    let friendly = '';
                    if (wbRes.status === 401 || wbRes.status === 403) {
                        friendly = 'Токен WB не имеет прав на управление рекламой. В личном кабинете WB → «Управление API» проверьте, что у токена включена категория «Продвижение» с доступом на изменение (не только просмотр).';
                    } else if (verb === 'start' && /budget|бюджет/i.test(detail)) {
                        friendly = 'Недостаточно бюджета для запуска кампании. Пополните баланс РК в личном кабинете WB.';
                    } else if (!detail) {
                        friendly = `Кампанию не удалось ${verb === 'start' ? 'запустить' : 'поставить на паузу'} — WB вернул пустой ответ с кодом ${wbRes.status}. Возможно, кампания уже в этом статусе или недоступна для управления через API.`;
                    }
                    return json({ error: friendly || `WB ${verb} error ${wbRes.status}: ${detail}` }, wbRes.status >= 500 ? 502 : 400);
                }
                // WB campaign status changes are not instant (documented ~1 min
                // propagation) — попробуем один раз подтвердить реальный статус
                // почти сразу, но не блокируем ответ надолго; если WB ещё не
                // применил изменение, вызывающий код (dashboard.html) досчитает
                // через оптимистичное обновление и следующий advertising-sync.
                let confirmedStatus: number | null = null;
                try {
                    await new Promise((r) => setTimeout(r, 1200));
                    const checkRes = await fetch(
                        `https://advert-api.wildberries.ru/api/advert/v2/adverts?statuses=4%2C9%2C11&ids=${advertId}`,
                        { headers: { Authorization: WB_PROMO_TOKEN } },
                    );
                    if (checkRes.ok) {
                        const checkData = JSON.parse(await checkRes.text());
                        const adverts: Record<string, unknown>[] = checkData?.adverts || (Array.isArray(checkData) ? checkData : []);
                        const found = adverts.find((a) => Number(a.advertId ?? a.id ?? 0) === advertId);
                        if (found) confirmedStatus = Number(found.status ?? 0);
                    }
                } catch (e) {
                    console.warn('[wb-proxy] status confirm after', action, 'failed:', String(e));
                }
                result = { ok: true, advertId, action: verb, confirmedStatus };
                // Сразу шлём в Telegram: кто поставил на паузу / запустил с сайта
                try {
                    const { data: campRow } = await admin
                        .from('advertising_campaigns')
                        .select('campaign_name')
                        .eq('cabinet_id', cabinet_id)
                        .eq('campaign_id', advertId)
                        .maybeSingle();
                    const newStatus = (confirmedStatus === 9 || confirmedStatus === 11 || confirmedStatus === 4)
                        ? confirmedStatus
                        : (verb === 'start' ? 9 : 11);
                    await notifyCampaignAction(admin, {
                        cabinetId: cabinet_id,
                        cabinetName: String(cab.name || 'Кабинет'),
                        campaignId: advertId,
                        campaignName: String(campRow?.campaign_name || `Кампания ${advertId}`),
                        action: verb as 'start' | 'pause',
                        userId: user.id,
                        email: String(user.email || ''),
                        metaName: String((user.user_metadata as Record<string, unknown> | undefined)?.full_name
                            || (user.user_metadata as Record<string, unknown> | undefined)?.name
                            || ''),
                        newStatus,
                    });
                } catch (e) {
                    console.warn('[wb-proxy] campaign TG notify failed:', String(e));
                }
                break;
            }

            // ── Поисковые фразы (кластеры) по кампании ───────────────────────
            // POST /adv/v0/normquery/stats — статистика кластеров-запросов
            // покупателей для кампании за период. Формат ответа WB не строго
            // документирован — разбираем на фронте максимально терпимо к
            // разным вариантам полей, здесь просто отдаём "как есть".
            case 'advert_keyword_stats': {
                const advertId = Number(params.advertId || 0);
                if (!advertId) return json({ error: 'advertId required' }, 400);
                const dateFrom = params.dateFrom || new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0];
                const dateTo = params.dateTo || new Date().toISOString().split('T')[0];
                const url = 'https://advert-api.wildberries.ru/adv/v0/normquery/stats';
                const wbRes = await fetch(url, {
                    method: 'POST',
                    headers: { Authorization: WB_PROMO_TOKEN, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ from: dateFrom, to: dateTo, items: [{ id: advertId }] }),
                });
                const text = await wbRes.text();
                if (!wbRes.ok) {
                    console.warn('[wb-proxy] advert_keyword_stats failed:', wbRes.status, text.slice(0, 300));
                    return json({ error: `WB normquery/stats error ${wbRes.status}: ${text.slice(0, 200)}` }, wbRes.status >= 500 ? 502 : 400);
                }
                result = text ? JSON.parse(text) : [];
                break;
            }

            // ── Ставки аукциона: чтение / запись / минимум ───────────────────
            // Бюджет не трогаем — только ставки уже созданной кампании.
            case 'advert_get_bids': {
                const advertId = Number(params.advertId || 0);
                if (!advertId) return json({ error: 'advertId required' }, 400);
                const advert = await fetchAdvertById(WB_PROMO_TOKEN, advertId);
                let bids = extractBidsFromAdvert(advert);
                if (!bids.length && advert) {
                    const bidType = String(advert.bid_type ?? advert.bidType ?? '').toLowerCase();
                    const placement = bidType === 'manual' ? 'search' : 'combined';
                    bids = await fetchMinBids(WB_PROMO_TOKEN, advertId, collectNmIds(advert, []), placement);
                }
                try {
                    await admin.from('advertising_campaigns').update({
                        current_bids: bids,
                        updated_at: new Date().toISOString(),
                    }).eq('cabinet_id', cabinet_id).eq('campaign_id', advertId);
                } catch (e) {
                    console.warn('[wb-proxy] persist current_bids failed:', String(e));
                }
                result = {
                    advertId,
                    name: advert ? String((advert as Record<string, unknown>).name
                        || ((advert as Record<string, unknown>).settings as Record<string, unknown> | undefined)?.name
                        || '') : '',
                    status: advert ? Number((advert as Record<string, unknown>).status ?? 0) : null,
                    bidType: advert ? String((advert as Record<string, unknown>).bid_type
                        ?? (advert as Record<string, unknown>).bidType ?? '') : '',
                    bids,
                    advert: advert || null,
                };
                break;
            }
            case 'advert_set_bids': {
                const advertId = Number(params.advertId || 0);
                if (!advertId) return json({ error: 'advertId required' }, 400);
                const rawBids = Array.isArray(params.bids) ? params.bids as Record<string, unknown>[] : [];
                if (!rawBids.length) return json({ error: 'bids required' }, 400);
                const nmBids = rawBids.map((b) => ({
                    nm_id: Number(b.nm_id ?? b.nmId ?? 0),
                    bid_kopecks: Number(b.bid_kopecks ?? b.bid ?? 0),
                    placement: String(b.placement || 'search') as 'search' | 'recommendations' | 'combined',
                })).filter((b) => b.nm_id && b.bid_kopecks > 0);
                if (!nmBids.length) return json({ error: 'valid bids required' }, 400);
                const setRes = await setAdvertBids(WB_PROMO_TOKEN, advertId, nmBids);
                if (!setRes.ok) {
                    return json({
                        error: `WB bids error ${setRes.status}: ${setRes.body || 'empty'}`,
                    }, setRes.status >= 500 ? 502 : 400);
                }
                try {
                    await admin.from('advertising_campaigns').update({
                        current_bids: nmBids,
                        updated_at: new Date().toISOString(),
                    }).eq('cabinet_id', cabinet_id).eq('campaign_id', advertId);
                } catch (e) {
                    console.warn('[wb-proxy] persist set bids failed:', String(e));
                }
                result = { ok: true, advertId, bids: nmBids };
                break;
            }
            case 'advert_bids_min': {
                const advertId = Number(params.advertId || 0);
                if (!advertId) return json({ error: 'advertId required' }, 400);
                const nmIds = Array.isArray(params.nmIds) ? (params.nmIds as unknown[]).map(Number).filter(Boolean) : [];
                const placement = String(params.placement || 'search') as 'search' | 'recommendations' | 'combined';
                result = { advertId, bids: await fetchMinBids(WB_PROMO_TOKEN, advertId, nmIds, placement) };
                break;
            }

            // ── Поисковые кластеры кампании: таблица, ставка CPM, минус-фразы ─
            // Одна кампания = один запрос на каждую ручку normquery. Список
            // артикулов берём из самой кампании, если фронт его не передал.
            case 'adv_cluster_board': {
                const advertId = Number(params.advertId || 0);
                if (!advertId) return json({ error: 'advertId required' }, 400);
                const dateFrom = String(params.dateFrom || '').split('T')[0];
                const dateTo = String(params.dateTo || '').split('T')[0];
                if (!dateFrom || !dateTo) return json({ error: 'dateFrom, dateTo required' }, 400);

                let nmIds = uniqueNmIds(params.nmIds);
                const advert = await fetchAdvertById(WB_PROMO_TOKEN, advertId);
                if (!nmIds.length) nmIds = nmIdsFromAdvert(advert);
                if (!nmIds.length) nmIds = uniqueNmIds(collectNmIds(advert, []));
                if (!nmIds.length) {
                    return json({ error: 'В кампании нет артикулов — WB не отдаёт кластеры без nmId.' }, 400);
                }

                const bidType = advert ? (advert.bid_type ?? advert.bidType) : null;
                const paymentType = advert
                    ? (advert.payment_type ?? (advert.settings as Record<string, unknown> | undefined)?.payment_type)
                    : null;

                const [listRaw, statsRaw, bidsRaw, minusRaw, ...recRaw] = await Promise.all([
                    wbPostSafe(`${ADVERT_API}/adv/v0/normquery/list`, WB_PROMO_TOKEN,
                        buildClusterListBody(advertId, nmIds), 'normquery/list'),
                    wbPostSafe(`${ADVERT_API}/adv/v0/normquery/stats`, WB_PROMO_TOKEN,
                        buildClusterStatsBody(advertId, nmIds, dateFrom, dateTo), 'normquery/stats'),
                    wbPostSafe(`${ADVERT_API}/adv/v0/normquery/get-bids`, WB_PROMO_TOKEN,
                        buildClusterItemsBody(advertId, nmIds), 'normquery/get-bids'),
                    wbPostSafe(`${ADVERT_API}/adv/v0/normquery/get-minus`, WB_PROMO_TOKEN,
                        buildClusterItemsBody(advertId, nmIds), 'normquery/get-minus'),
                    // Коридор ставок — один GET на артикул, поэтому берём тут же.
                    ...nmIds.slice(0, 10).map((nmId) =>
                        wbGetSafe(
                            `${ADVERT_API}/api/advert/v0/bids/recommendations?advertId=${advertId}&nmId=${nmId}`,
                            WB_PROMO_TOKEN,
                            'bids/recommendations',
                        )),
                ]);

                const recs = recRaw
                    .map((r) => parseBidRecommendations(r.data))
                    .filter((r): r is BidRecommendations => r != null);

                let rows = buildClusterBoard({
                    nmIds,
                    list: parseClusterList(listRaw.data),
                    stats: parseClusterStats(statsRaw.data),
                    bids: parseClusterBids(bidsRaw.data),
                    minus: parseMinusList(minusRaw.data),
                });
                rows = mergeClusterCorridors(rows, recs);
                const config = await fetchAdvConfigCached(WB_PROMO_TOKEN, cabinet_id);

                result = {
                    advertId,
                    nmIds,
                    rows,
                    counts: countClusterFilters(rows),
                    totals: clusterBoardTotals(rows),
                    editable: canSetClusterBids(bidType, paymentType),
                    bidType: bidType != null ? String(bidType) : null,
                    paymentType: paymentType != null ? String(paymentType) : null,
                    currency: config?.currency || rows.find((r) => r.currency)?.currency || '',
                    cpmStep: config?.cpmStep ?? null,
                    // Базовые ставки кампании берём из первого артикула — они не
                    // зависят от nmId, WB отдаёт их одинаковыми.
                    baseBids: recs.length
                        ? {
                            competitive: recs[0].competitive,
                            leaders: recs[0].leaders,
                            top2: recs[0].top2,
                        }
                        : null,
                    errors: [listRaw, statsRaw, bidsRaw, minusRaw, ...recRaw]
                        .filter((r) => r.error).map((r) => r.error as string),
                };
                break;
            }
            case 'adv_cluster_positions': {
                const nmId = Number(params.nmId || 0);
                if (!nmId) return json({ error: 'nmId required' }, 400);
                const rawQueries = Array.isArray(params.queries)
                    ? (params.queries as unknown[]).map((q) => String(q || '').trim()).filter(Boolean)
                    : [];
                if (!rawQueries.length) return json({ error: 'queries required' }, 400);

                // Отчёт живёт максимум 7 дней и обновляется раз в час.
                const msk = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
                const today = new Date();
                let dateTo = String(params.dateTo || '').split('T')[0] || msk(today);
                let dateFrom = String(params.dateFrom || '').split('T')[0]
                    || msk(new Date(today.getTime() - 6 * 86400000));
                if (dateTo > msk(today)) dateTo = msk(today);
                const minFrom = msk(new Date(new Date(dateTo).getTime() - 6 * 86400000));
                if (dateFrom < minFrom) dateFrom = minFrom;

                const fresh: string[] = [];
                const cached: ClusterPosition[] = [];
                for (const q of chunkQueries(rawQueries).flat()) {
                    const hit = readPositionCache(cabinet_id, nmId, dateFrom, dateTo, q);
                    if (hit) cached.push(hit);
                    else fresh.push(q);
                }

                const positions: ClusterPosition[] = [...cached];
                const errors: string[] = [];
                // 3 запроса в минуту на кабинет — больше двух порций за раз не берём.
                const chunks = chunkQueries(fresh).slice(0, 2);
                for (const chunk of chunks) {
                    const res = await wbPostSafe(
                        `${ANALYTICS_API}/api/v2/search-report/product/orders`,
                        WB_TOKEN,
                        buildPositionsBody(nmId, chunk, dateFrom, dateTo),
                        'search-report/orders',
                    );
                    if (res.error) { errors.push(res.error); continue; }
                    const parsed = parsePositionsReport(res.data);
                    for (const p of parsed) {
                        writePositionCache(cabinet_id, nmId, dateFrom, dateTo, p);
                        positions.push(p);
                    }
                }
                const done = new Set(positions.map((p) => p.query.toLowerCase()));
                result = {
                    nmId,
                    dateFrom,
                    dateTo,
                    positions,
                    pending: fresh.filter((q) => !done.has(q.toLowerCase())),
                    errors,
                };
                break;
            }
            case 'adv_cluster_bid': {
                const advertId = Number(params.advertId || 0);
                const nmId = Number(params.nmId || 0);
                const normQuery = String(params.normQuery || '').trim();
                const bid = Number(params.bid || 0);
                if (!advertId || !nmId || !normQuery) {
                    return json({ error: 'advertId, nmId, normQuery required' }, 400);
                }
                if (!(bid > 0)) return json({ error: 'Ставка должна быть больше нуля' }, 400);

                const config = await fetchAdvConfigCached(WB_PROMO_TOKEN, cabinet_id);
                const body = buildSetBidsBody([{ advertId, nmId, normQuery, bid }], config?.cpmStep ?? 0);
                if (!body.bids.length) return json({ error: 'Пустая ставка после округления по шагу WB' }, 400);

                const res = await fetch(`${ADVERT_API}/api/advert/v1/normquery/bids`, {
                    method: 'POST',
                    headers: { Authorization: WB_PROMO_TOKEN, 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                });
                const text = await res.text();
                if (!res.ok) {
                    return json({
                        error: `WB не принял ставку (${res.status}): ${text.slice(0, 200)}`,
                    }, res.status >= 500 ? 502 : 400);
                }
                const data = text ? JSON.parse(text) : {};
                const failed = Array.isArray(data?.failed) ? data.failed : [];
                if (failed.length) {
                    const reason = String(failed[0]?.reason || 'WB отклонил ставку');
                    return json({ error: reason, failed }, 400);
                }
                result = {
                    ok: true,
                    advertId,
                    nmId,
                    normQuery,
                    bid,
                    bidMinorUnits: body.bids[0].bidMinorUnits,
                    currency: config?.currency || '',
                };
                break;
            }
            case 'adv_cluster_minus': {
                const advertId = Number(params.advertId || 0);
                const nmId = Number(params.nmId || 0);
                if (!advertId || !nmId) return json({ error: 'advertId, nmId required' }, 400);
                const add = Array.isArray(params.add) ? (params.add as unknown[]).map((x) => String(x || '')) : [];
                const remove = Array.isArray(params.remove)
                    ? (params.remove as unknown[]).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
                    : [];
                if (!add.length && !remove.length) return json({ error: 'add или remove обязательны' }, 400);

                // set-minus перезаписывает весь список, поэтому сначала читаем текущий.
                const current = await wbPostSafe(`${ADVERT_API}/adv/v0/normquery/get-minus`, WB_PROMO_TOKEN,
                    buildClusterItemsBody(advertId, [nmId]), 'normquery/get-minus');
                const existing = parseMinusList(current.data).get(nmId) || [];
                const kept = existing.filter((q) => !remove.includes(q.trim().toLowerCase()));
                const body = buildMinusBody(advertId, nmId, [...kept, ...add]);

                const res = await fetch(`${ADVERT_API}/adv/v0/normquery/set-minus`, {
                    method: 'POST',
                    headers: { Authorization: WB_PROMO_TOKEN, 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                });
                if (!res.ok) {
                    const text = await res.text().catch(() => res.statusText);
                    return json({
                        error: `WB не принял минус-фразы (${res.status}): ${text.slice(0, 200)}`,
                    }, res.status >= 500 ? 502 : 400);
                }
                result = { ok: true, advertId, nmId, minus: body.norm_queries };
                break;
            }

            // ── Списки фраз (метаданные, без обращения к WB) ─────────────────
            // Sellego feature-parity Stage 3. Никогда не пишут в WB сами —
            // только помечают фразы, которые адрес-hq/автобиддер не должны
            // сами предлагать/добавлять в минус-фразы. Реальный минус-фраз —
            // всё ещё adv_cluster_minus выше.
            case 'cluster_whitelist_add':
            case 'cluster_protected_add': {
                const campaignId = Number(params.campaignId || params.advertId || 0);
                const phrase = String(params.phrase || '').trim().toLowerCase();
                if (!campaignId || !phrase) return json({ error: 'campaignId, phrase required' }, 400);
                const table = action === 'cluster_whitelist_add' ? 'cluster_whitelist' : 'cluster_protected_phrases';
                const row: Record<string, unknown> = {
                    cabinet_id: cabinet_id,
                    campaign_id: campaignId,
                    phrase,
                    created_by: user.id,
                };
                if (action === 'cluster_protected_add' && params.note) row.note = String(params.note).trim();
                const { error: insErr } = await admin.from(table).upsert(row, {
                    onConflict: 'cabinet_id,campaign_id,phrase',
                    ignoreDuplicates: true,
                });
                if (insErr) return json({ error: insErr.message }, 500);
                result = { ok: true, campaignId, phrase };
                break;
            }
            case 'cluster_whitelist_remove':
            case 'cluster_protected_remove': {
                const campaignId = Number(params.campaignId || params.advertId || 0);
                const phrase = String(params.phrase || '').trim().toLowerCase();
                if (!campaignId || !phrase) return json({ error: 'campaignId, phrase required' }, 400);
                const table = action === 'cluster_whitelist_remove' ? 'cluster_whitelist' : 'cluster_protected_phrases';
                const { error: delErr } = await admin.from(table)
                    .delete()
                    .eq('cabinet_id', cabinet_id)
                    .eq('campaign_id', campaignId)
                    .eq('phrase', phrase);
                if (delErr) return json({ error: delErr.message }, 500);
                result = { ok: true, campaignId, phrase };
                break;
            }
            case 'cluster_phrase_lists': {
                const campaignId = Number(params.campaignId || params.advertId || 0);
                if (!campaignId) return json({ error: 'campaignId required' }, 400);
                const [{ data: whitelist }, { data: protectedPhrases }] = await Promise.all([
                    admin.from('cluster_whitelist').select('phrase').eq('cabinet_id', cabinet_id).eq('campaign_id', campaignId),
                    admin.from('cluster_protected_phrases').select('phrase, note').eq('cabinet_id', cabinet_id).eq('campaign_id', campaignId),
                ]);
                result = {
                    ok: true,
                    whitelist: (whitelist || []).map((r) => r.phrase),
                    protected: (protectedPhrases || []).map((r) => ({ phrase: r.phrase, note: r.note || null })),
                };
                break;
            }

            // ── Analytics API — Sales Funnel ────────────────────────────────
            case 'sales_funnel_history': {
                const today = new Date();
                const fmt = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
                const minStart = fmt(new Date(today.getTime() - 6 * 86400000));
                let dateFrom = String(params.dateFrom || '').split('T')[0];
                let dateTo   = String(params.dateTo   || '').split('T')[0];
                const nmIds = params.nmIds ||
                    (params.nmId != null ? [Number(params.nmId)] : []);
                if (!dateFrom || !dateTo || !nmIds.length) {
                    return json({ error: 'dateFrom, dateTo and nmId required' }, 400);
                }
                // WB: history only for the last 7 days (календарь воронки — Москва)
                if (dateFrom < minStart) dateFrom = minStart;
                if (dateTo > fmt(today)) dateTo = fmt(today);
                if (dateFrom > dateTo) {
                    return json({ error: 'date range outside WB 7-day history limit' }, 400);
                }
                result = await wbPost(
                    'https://seller-analytics-api.wildberries.ru/api/analytics/v3/sales-funnel/products/history',
                    WB_TOKEN,
                    {
                        selectedPeriod: { start: dateFrom, end: dateTo },
                        nmIds,
                        skipDeletedNm: params.skipDeletedNm !== false,
                        aggregationLevel: params.aggregationLevel || 'day',
                    }
                );
                break;
            }

            // ── Media (AB tests) ────────────────────────────────────────────
            case 'media_save': {
                const nmId = Number(params.nmId);
                const photoUrl = String(params.photoUrl || '').trim();
                if (!nmId || !photoUrl) return json({ error: 'nmId and photoUrl required' }, 400);

                let imageBytes: Uint8Array;
                let mimeType = 'image/jpeg';

                // А/Б-менеджер: ссылка только на хранилище А/Б тестов или картинку WB (чтобы прокси не ходил по чужим адресам)
                if (viewerRead && !/\/storage\/v1\/object\/(?:public|authenticated|sign)\/abtest-photos\//.test(photoUrl) && !/^https:\/\/[a-z0-9.-]*wbbasket\.ru\//i.test(photoUrl)) return json({ error: 'Недопустимая ссылка на фото' }, 403);
                const storageMatch = photoUrl.match(/\/storage\/v1\/object\/(?:public|authenticated|sign)\/([^/]+)\/(.+?)(?:\?|$)/);
                if (storageMatch) {
                    const bucket = storageMatch[1];
                    const path = decodeURIComponent(storageMatch[2]);
                    // А/Б-менеджер берёт фото только из хранилища А/Б тестов (не из других папок проекта)
                    if (viewerRead && bucket !== 'abtest-photos') return json({ error: 'Фото можно брать только из хранилища А/Б тестов' }, 403);
                    const { data: blob, error: dlErr } = await admin.storage.from(bucket).download(path);
                    if (dlErr || !blob) {
                        return json({
                            error: true,
                            errorText: `Не удалось скачать фото из хранилища: ${dlErr?.message || 'файл не найден'}`,
                        }, 400);
                    }
                    imageBytes = new Uint8Array(await blob.arrayBuffer());
                    mimeType = blob.type || mimeType;
                } else {
                    const imgRes = await fetch(photoUrl);
                    if (!imgRes.ok) {
                        return json({
                            error: true,
                            errorText: `WB не сможет скачать фото (HTTP ${imgRes.status}). Ссылка должна быть публичной.`,
                        }, 400);
                    }
                    imageBytes = new Uint8Array(await imgRes.arrayBuffer());
                    mimeType = imgRes.headers.get('content-type') || mimeType;
                }

                if (imageBytes.length < 1000) {
                    return json({ error: true, errorText: 'Файл слишком маленький или пустой' }, 400);
                }

                const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
                const form = new FormData();
                form.append('uploadfile', new Blob([imageBytes], { type: mimeType }), `abtest.${ext}`);

                const fileRes = await fetch('https://content-api.wildberries.ru/content/v3/media/file', {
                    method: 'POST',
                    headers: {
                        Authorization: WB_CONTENT_TOKEN,
                        'X-Nm-Id': String(nmId),
                        'X-Photo-Number': String(WB_MAIN_PHOTO_SLOT),
                    },
                    body: form,
                });
                const fileJson = await fileRes.json().catch(() => ({})) as Record<string, unknown>;
                const errText = String(fileJson?.errorText || fileJson?.additionalErrors || '');
                if (!fileRes.ok || fileJson?.error === true || errText) {
                    const msg = errText || `WB API ${fileRes.status}`;
                    return json({ error: true, errorText: msg, details: fileJson }, fileRes.ok ? 200 : (fileRes.status >= 400 ? fileRes.status : 502));
                }
                result = { ok: true, error: false, errorText: '', nmId, photoSlot: WB_MAIN_PHOTO_SLOT, ...fileJson };
                break;
            }

            // ── SEO-Позиции — реальные данные из seller-analytics-api ────────
            // (раньше был демо-рандом в checkAllPositions(), теперь настоящий API)
            case 'seo_keyword_positions': {
                // POST /api/v2/search-report/product/orders — для каждого nmId
                // возвращает список поисковых фраз с avgPosition/orders за период.
                // Мы находим среди них фразу, совпадающую с трекаемым ключом.
                const nmIds: number[] = [...new Set((params.nmIds || []).map(Number).filter(Boolean))];
                if (!nmIds.length) return json({ error: 'nmIds required' }, 400);
                const dateFrom = String(params.dateFrom || new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0]);
                const dateTo = String(params.dateTo || new Date().toISOString().split('T')[0]);
                try {
                    const data = await wbPost(
                        'https://seller-analytics-api.wildberries.ru/api/v2/search-report/product/orders',
                        WB_TOKEN,
                        { currentPeriod: { start: dateFrom, end: dateTo }, nmIds, topOrderBy: 'orders', orderBy: { field: 'orders', mode: 'desc' }, limit: 1000 },
                    );
                    result = data;
                } catch (e) {
                    const status = (e as { status?: number })?.status;
                    if (status === 403 || status === 401) {
                        return json({ error: 'Для трекера позиций нужна подписка Wildberries «Джем» — этот отчёт доступен только с ней.', code: 'JAM_SUBSCRIPTION_REQUIRED' }, 403);
                    }
                    console.warn('[wb-proxy] seo_keyword_positions error:', String(e));
                    return json({ error: `WB search-report error: ${String(e)}` }, status || 502);
                }
                break;
            }
            case 'seo_search_texts': {
                // POST /api/v2/search-report/product/search-texts — топ поисковых
                // запросов по товару (для подсказки, какие ключи стоит отслеживать).
                const nmId = Number(params.nmId || 0);
                if (!nmId) return json({ error: 'nmId required' }, 400);
                const dateFrom = String(params.dateFrom || new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0]);
                const dateTo = String(params.dateTo || new Date().toISOString().split('T')[0]);
                try {
                    result = await wbPost(
                        'https://seller-analytics-api.wildberries.ru/api/v2/search-report/product/search-texts',
                        WB_TOKEN,
                        { currentPeriod: { start: dateFrom, end: dateTo }, nmIds: [nmId], topOrderBy: 'orders', limit: 50 },
                    );
                } catch (e) {
                    const status = (e as { status?: number })?.status;
                    if (status === 403 || status === 401) {
                        return json({ error: 'Для этого отчёта нужна подписка Wildberries «Джем».', code: 'JAM_SUBSCRIPTION_REQUIRED' }, 403);
                    }
                    console.warn('[wb-proxy] seo_search_texts error:', String(e));
                    return json({ error: `WB search-report error: ${String(e)}` }, status || 502);
                }
                break;
            }

            // ── Маркировка & ШК — акциз / штрафы за маркировку ────────────────
            case 'marking_excise_report': {
                // GET /api/v1/analytics/excise-report — отчёт по операциям с
                // маркированными (обязательная маркировка КИЗ) товарами.
                const dateFrom = String(params.dateFrom || '').split('T')[0];
                const dateTo = String(params.dateTo || '').split('T')[0];
                if (!dateFrom || !dateTo) return json({ error: 'dateFrom, dateTo required' }, 400);
                const url = `https://seller-analytics-api.wildberries.ru/api/v1/analytics/excise-report?dateFrom=${dateFrom}&dateTo=${dateTo}`;
                try {
                    result = await wbGet(url, WB_TOKEN);
                } catch (e) {
                    console.warn('[wb-proxy] marking_excise_report error:', String(e));
                    result = [];
                }
                break;
            }
            case 'marking_goods_labeling': {
                // GET /api/v1/analytics/goods-labeling — штрафы за отсутствие/
                // нечитаемость маркировки (с фото-подтверждением от WB).
                const dateFrom = String(params.dateFrom || '').split('T')[0];
                const dateTo = String(params.dateTo || '').split('T')[0];
                if (!dateFrom || !dateTo) return json({ error: 'dateFrom, dateTo required' }, 400);
                const url = `https://seller-analytics-api.wildberries.ru/api/v1/analytics/goods-labeling?dateFrom=${dateFrom}&dateTo=${dateTo}`;
                try {
                    result = await wbGet(url, WB_TOKEN);
                } catch (e) {
                    console.warn('[wb-proxy] marking_goods_labeling error:', String(e));
                    result = [];
                }
                break;
            }

            // ── Финансы — отчёты о реализации / эквайринг / баланс ────────────
            case 'finance_balance': {
                // GET /api/v1/account/balance — баланс продавца (currentRUB, для вывода).
                try {
                    result = await wbGet('https://finance-api.wildberries.ru/api/v1/account/balance', WB_TOKEN);
                } catch (e) {
                    console.warn('[wb-proxy] finance_balance error:', String(e));
                    return json({ error: `WB finance balance error: ${String(e)}` }, (e as { status?: number })?.status || 502);
                }
                break;
            }
            case 'finance_sales_reports_list': {
                // POST /api/finance/v1/sales-reports/list — список отчётов о
                // реализации за период (для журнала операций ДДС).
                const dateFrom = String(params.dateFrom || '').split('T')[0];
                const dateTo = String(params.dateTo || '').split('T')[0];
                if (!dateFrom || !dateTo) return json({ error: 'dateFrom, dateTo required' }, 400);
                try {
                    result = await wbPost(
                        'https://finance-api.wildberries.ru/api/finance/v1/sales-reports/list',
                        WB_TOKEN,
                        { dateFrom, dateTo },
                    );
                } catch (e) {
                    console.warn('[wb-proxy] finance_sales_reports_list error:', String(e));
                    result = [];
                }
                break;
            }
            case 'finance_sales_report_detailed': {
                // POST /api/finance/v1/sales-reports/detailed/{reportId} — построчная
                // детализация конкретного отчёта (ppvzSalesCommission, acquiringFee,
                // paidStorage, deduction, penalty, forPay и т.д.)
                const reportId = String(params.reportId || '').trim();
                if (!reportId) return json({ error: 'reportId required' }, 400);
                try {
                    result = await wbPost(
                        `https://finance-api.wildberries.ru/api/finance/v1/sales-reports/detailed/${encodeURIComponent(reportId)}`,
                        WB_TOKEN, {},
                    );
                } catch (e) {
                    console.warn('[wb-proxy] finance_sales_report_detailed error:', String(e));
                    return json({ error: `WB sales-report detailed error: ${String(e)}` }, (e as { status?: number })?.status || 502);
                }
                break;
            }
            case 'finance_acquiring_list': {
                // POST /api/finance/v1/acquiring/list — список отчётов по эквайрингу.
                const dateFrom = String(params.dateFrom || '').split('T')[0];
                const dateTo = String(params.dateTo || '').split('T')[0];
                if (!dateFrom || !dateTo) return json({ error: 'dateFrom, dateTo required' }, 400);
                try {
                    result = await wbPost(
                        'https://finance-api.wildberries.ru/api/finance/v1/acquiring/list',
                        WB_TOKEN,
                        { dateFrom, dateTo },
                    );
                } catch (e) {
                    console.warn('[wb-proxy] finance_acquiring_list error:', String(e));
                    result = [];
                }
                break;
            }
            case 'finance_acquiring_detailed': {
                // POST /api/finance/v1/acquiring/detailed/{reportId}
                const reportId = String(params.reportId || '').trim();
                if (!reportId) return json({ error: 'reportId required' }, 400);
                try {
                    result = await wbPost(
                        `https://finance-api.wildberries.ru/api/finance/v1/acquiring/detailed/${encodeURIComponent(reportId)}`,
                        WB_TOKEN, {},
                    );
                } catch (e) {
                    console.warn('[wb-proxy] finance_acquiring_detailed error:', String(e));
                    return json({ error: `WB acquiring detailed error: ${String(e)}` }, (e as { status?: number })?.status || 502);
                }
                break;
            }

            // ── Товары — новая аналитика остатков + тарифы комиссии WB ────────
            case 'goods_stocks_groups': {
                // POST /api/v2/stocks-report/products/groups — остатки с разбивкой
                // по складам WB/продавца, с фильтрами по бренду/предмету/тегу.
                try {
                    result = await wbPost(
                        'https://seller-analytics-api.wildberries.ru/api/v2/stocks-report/products/groups',
                        WB_TOKEN,
                        {
                            currentPeriod: { start: params.dateFrom, end: params.dateTo },
                            stockType: params.stockType || '',
                            skipDeletedNm: params.skipDeletedNm !== false,
                            availabilityFilters: params.availabilityFilters || ['deficient', 'actual', 'balanced', 'nonActual', 'nonLiquid', 'invalidData'],
                            groupBy: params.groupBy || 'imtId',
                            limit: params.limit || 1000,
                            offset: params.offset || 0,
                        },
                    );
                } catch (e) {
                    console.warn('[wb-proxy] goods_stocks_groups error:', String(e));
                    result = { groups: [] };
                }
                break;
            }
            case 'tariffs_commission': {
                // GET common-api /api/v1/tariffs/commission — комиссия WB по категориям
                // (для точного расчёта маржи вместо приближённой внутренней формулы).
                const locale = String(params.locale || 'ru');
                try {
                    result = await wbGet(`https://common-api.wildberries.ru/api/v1/tariffs/commission?locale=${locale}`, WB_TOKEN);
                } catch (e) {
                    console.warn('[wb-proxy] tariffs_commission error:', String(e));
                    result = { report: [] };
                }
                break;
            }

            // ── Агенты: топ WB-ручек ─────────────────────────────────────────
            case 'users_invite': {
                const phone = normalizeWbInvitePhone(String(params.phone || ''));
                if (!phone) return json({ error: 'Укажите телефон с кодом страны: 79…, 996…, 375…' }, 400);
                const position = String(params.position || 'Сотрудник').slice(0, 150);
                const preset = resolveAccessPreset(params.preset);
                const access = accessPresetItems(preset);
                const body: Record<string, unknown> = { invite: { phoneNumber: phone.phone, position } };
                if (access?.length) body.access = access;
                const res = await wbSend(`${USERS_API}/api/v1/invite`, WB_TOKEN, 'POST', body);
                if (!res.ok) {
                    const err = wbError(res);
                    if (isAlreadyAddedInviteError(err)) {
                        const changed = await changeExistingUserAccess(WB_TOKEN, phone.phone, preset);
                        if (!changed.ok) return json({ error: changed.error }, changed.status);
                        result = {
                            ok: true,
                            updated: true,
                            userId: changed.userId,
                            phone: phone.phone,
                            countryName: phone.countryName,
                            preset,
                            label: changed.label,
                        };
                        break;
                    }
                    return json({ error: err }, res.status >= 500 ? 502 : 400);
                }
                const data = (res.data || {}) as Record<string, unknown>;
                result = {
                    ok: data.isSuccess !== false,
                    updated: false,
                    inviteUrl: data.inviteUrl || data.invite_url || null,
                    inviteID: data.inviteID || data.inviteId || null,
                    expiredAt: data.expiredAt || null,
                    phone: phone.phone,
                    countryName: phone.countryName,
                    preset,
                    label: accessPresetLabel(preset),
                };
                break;
            }
            case 'users_access': {
                const preset = resolveAccessPreset(params.preset || params.access);
                const userId = Number(params.userId || 0);
                if (userId) {
                    const access = accessItemsForExistingUser(preset);
                    const upd = await updateWbUserAccess(WB_TOKEN, userId, access);
                    if (!upd.ok) return json({ error: wbError(upd) }, upd.status >= 500 ? 502 : 400);
                    result = { ok: true, updated: true, userId, preset, label: accessPresetLabel(preset) };
                    break;
                }
                const phone = normalizeWbInvitePhone(String(params.phone || ''));
                if (!phone) return json({ error: 'Укажите userId или телефон' }, 400);
                const changed = await changeExistingUserAccess(WB_TOKEN, phone.phone, preset);
                if (!changed.ok) return json({ error: changed.error }, changed.status);
                result = { ...changed, updated: true, countryName: phone.countryName };
                break;
            }
            case 'users_list': {
                const inviteOnly = Boolean(params.inviteOnly);
                const q = `limit=100&offset=0${inviteOnly ? '&isInviteOnly=true' : ''}`;
                const res = await wbSend(`${USERS_API}/api/v1/users?${q}`, WB_TOKEN);
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'users_delete': {
                const userId = Number(params.userId || 0);
                if (!userId) return json({ error: 'userId required' }, 400);
                const res = await wbSend(`${USERS_API}/api/v1/user?deletedUserID=${userId}`, WB_TOKEN, 'DELETE');
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = { ok: true, userId };
                break;
            }
            case 'prices_list': {
                const limit = Math.min(200, Number(params.limit) || 50);
                const offset = Number(params.offset) || 0;
                const res = await wbSend(`${PRICES_API}/api/v2/list/goods/filter?limit=${limit}&offset=${offset}`, WB_TOKEN);
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            // Цены карточки: цена до скидки, скидка продавца и цена со скидкой по каждому nmID.
            case 'prices_get': {
                const nmList = [...new Set(((params.nmIds as unknown[]) || []).map(Number).filter(Boolean))].slice(0, 200);
                if (!nmList.length) return json({ error: 'nmIds обязательны' }, 400);
                const res = await wbSend(`${PRICES_API}/api/v2/list/goods/filter`, WB_TOKEN, 'POST', { nmList });
                if (!res.ok) return json({ error: wbError(res), status: res.status }, res.status >= 500 ? 502 : 400);
                const list = ((res.data as Record<string, any>)?.data?.listGoods || []) as Record<string, any>[];
                result = {
                    currency: ({ KGS: 'сом', RUB: '₽', KZT: '₸', BYN: 'BYN', UZS: 'сум' } as Record<string, string>)[String(list[0]?.currencyIsoCode4217 || '')] || String(list[0]?.currencyIsoCode4217 || 'сом'),
                    items: list.map((g) => {
                        const sz = (g.sizes || [])[0] || {};
                        return {
                            nmID: Number(g.nmID),
                            vendorCode: g.vendorCode || '',
                            price: Number(sz.price ?? 0),
                            discount: Number(g.discount ?? 0),
                            discounted: Number(sz.discountedPrice ?? 0),
                            editableSizePrice: g.editableSizePrice === true,
                        };
                    }),
                };
                break;
            }
            // Поднять или снизить цену: items = [{nmID, price, discount}] (цена до скидки, скидка в %).
            case 'prices_set': {
                const items = ((params.items as Record<string, unknown>[]) || [])
                    .map((i) => ({ nmID: Number(i.nmID), price: Math.round(Number(i.price)), discount: i.discount != null ? Math.round(Number(i.discount)) : undefined }))
                    .filter((i) => i.nmID && i.price > 0 && i.price < 10_000_000 && (i.discount == null || (i.discount >= 0 && i.discount <= 99)));
                if (!items.length || items.length > 200) return json({ error: 'Нужны цены для 1–200 товаров' }, 400);
                const old = (params.old as Record<string, { price?: number; discount?: number; delta?: number }>) || {};
                // Защита: оценка снижения по ТЕКУЩИМ ценам WB; у сотрудников крупное снижение уходит в WB только с кодом из Telegram.
                const guard = await guardPriceChange({
                    cabinetId: cabinet_id, cabName: String(cab.name || ''), userId: user.id,
                    email: String(user.email || ''), staff: allCabinets, items: items as PriceItem[], confirm: params.confirm as { id?: string; code?: string } | undefined,
                }, { admin, currentPrices: (nm) => wbCurrentPrices(WB_TOKEN, nm), sendAdmin, json });
                if (guard.response) return guard.response;
                const res = await wbSend(`${PRICES_API}/api/v2/upload/task`, WB_TOKEN, 'POST', { data: items });
                if (!res.ok) return json({ error: wbError(res), status: res.status }, res.status >= 500 ? 502 : 400);
                // Владелец видит каждую смену цен сразу (кто, где, на сколько); сбой уведомления не мешает смене цен
                try { await notifyPriceChange({ email: String(user.email || ''), cabName: String(cab.name || ''), staff: allCabinets, confirmed: guard.confirmed, assessment: guard.assessment }, sendAdmin); } catch (e) { console.warn('[wb-proxy] price notify:', String(e)); }
                const up = ((res.data as Record<string, any>)?.data || {}) as Record<string, any>;
                try {
                    await admin.from('price_changes').insert(items.map((i) => ({
                        cabinet_id,
                        nm_id: i.nmID,
                        user_id: user.id,
                        old_price: old[i.nmID]?.price ?? null,
                        old_discount: old[i.nmID]?.discount ?? null,
                        new_price: i.price,
                        new_discount: i.discount ?? null,
                        seller_delta: old[i.nmID]?.delta ?? null,
                        upload_id: up.id ?? null,
                    })));
                } catch (e) { console.warn('[wb-proxy] price_changes log:', String(e)); }
                // Комментарий в РНП на каждом артикуле: на сколько подняли/снизили цену со скидкой.
                try {
                    const noteDate = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10); // Бишкек, UTC+6
                    const after = (p: number, d?: number | null) => Math.round(p * (1 - (d ?? 0) / 100));
                    const rows: Record<string, unknown>[] = [];
                    for (const i of items) {
                        const o = old[i.nmID];
                        const next = after(i.price, i.discount);
                        const prev = o?.price != null ? after(o.price, o.discount) : null;
                        const diff = prev != null ? next - prev : (o?.delta != null ? Number(o.delta) : null);
                        if (diff == null || !Number.isFinite(diff) || diff === 0) continue;
                        const fmt = (n: number) => Math.abs(n).toLocaleString('ru-RU').replace(/ /g, ' ');
                        const tail = prev != null ? ` (цена со скидкой ${fmt(prev)} → ${fmt(next)} сом)` : '';
                        rows.push({
                            cabinet_id,
                            nm_id: i.nmID,
                            note_date: noteDate,
                            note: `Цена ${diff > 0 ? 'поднята' : 'снижена'} на ${fmt(diff)} сом${tail}`,
                            author: String(user.email || ''),
                        });
                    }
                    if (rows.length) await admin.from('rnp_date_notes').insert(rows);
                } catch (e) { console.warn('[wb-proxy] price note:', String(e)); }
                result = { uploadId: up.id ?? null, alreadyExists: up.alreadyExists === true, count: items.length };
                break;
            }
            // Статус загрузки цен: 3 — применено, 5/6 — есть ошибки, остальное — ещё в обработке.
            case 'prices_status': {
                const uploadID = Number(params.uploadId || 0);
                if (!uploadID) return json({ error: 'uploadId обязателен' }, 400);
                const res = await wbSend(`${PRICES_API}/api/v2/history/tasks?uploadID=${uploadID}`, WB_TOKEN);
                const data = ((res.data as Record<string, any>)?.data || null) as Record<string, any> | null;
                let errors: unknown[] = [];
                if (data && (data.status === 5 || data.status === 6)) {
                    const det = await wbSend(`${PRICES_API}/api/v2/history/goods/task?limit=50&uploadID=${uploadID}`, WB_TOKEN);
                    const goods = ((det.data as Record<string, any>)?.data?.historyGoods || []) as Record<string, any>[];
                    errors = goods.filter((g) => g.errorText).map((g) => ({ nmID: g.nmID, text: g.errorText }));
                }
                result = { status: data?.status ?? null, errors };
                break;
            }
            // Перенос карточек между склейками WB: targetIMT — куда присоединить, без него карточки отделяются. До 30 артикулов за раз.
            case 'cards_move': {
                const nmIDs = [...new Set(((params.nmIDs as unknown[]) || []).map(Number).filter((n) => n > 0))].slice(0, 30);
                if (!nmIDs.length) return json({ error: 'nmIDs обязательны' }, 400);
                const targetIMT = Number(params.targetIMT || 0);
                const res = await wbSend('https://content-api.wildberries.ru/content/v2/cards/moveNm', WB_CONTENT_TOKEN, 'POST', targetIMT ? { targetIMT, nmIDs } : { nmIDs });
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                const rr = (res.data || {}) as Record<string, any>;
                if (rr.error) return json({ error: String(rr.errorText || 'WB не принял перенос') }, 400);
                // обновляем номера склеек у себя, чтобы страница «Цены» сразу показала новый состав
                let synced = 0;
                for (const nm of nmIDs) {
                    try {
                        const cr = await wbSend('https://content-api.wildberries.ru/content/v2/get/cards/list', WB_CONTENT_TOKEN, 'POST', { settings: { cursor: { limit: 10 }, filter: { textSearch: String(nm), withPhoto: -1 } } });
                        const card = (((cr.data as Record<string, any>)?.cards || []) as Record<string, any>[]).find((c) => Number(c.nmID) === nm);
                        const imt = Number(card?.imtID || 0);
                        if (imt) { await admin.from('rnp_articles').update({ imt_id: imt }).eq('cabinet_id', cabinet_id).eq('nm_id', nm); synced++; }
                    } catch (e) { console.warn('[wb-proxy] cards_move sync:', String(e)); }
                }
                result = { ok: true, moved: nmIDs.length, synced };
                break;
            }
            // Группы РНП как в карточке WB: imtID, название карточки и предмет по каждому артикулу.
            case 'rnp_sync_cards': {
                const cards: Record<string, any>[] = [];
                let curNm = 0;
                let curAt = '';
                for (let page = 0; page < 40; page++) {
                    const pageRes = await wbPost('https://content-api.wildberries.ru/content/v2/get/cards/list', WB_TOKEN, {
                        settings: {
                            sort: { ascending: false },
                            filter: { textSearch: '', withPhoto: -1 },
                            cursor: { limit: 100, ...(curNm ? { nmID: curNm } : {}), ...(curAt ? { updatedAt: curAt } : {}) },
                        },
                    }) as Record<string, any>;
                    const pc = (pageRes?.cards || pageRes?.data?.cards || []) as Record<string, any>[];
                    cards.push(...pc);
                    const cur = pageRes?.cursor || {};
                    curNm = Number(cur.nmID || cur.nmId || 0);
                    curAt = String(cur.updatedAt || '');
                    if (!pc.length || pc.length < 100 || !curNm) break;
                }
                let updated = 0;
                for (let i = 0; i < cards.length; i += 10) {
                    await Promise.all(cards.slice(i, i + 10).map(async (c) => {
                        const nm = Number(c.nmID || c.nmId || 0);
                        const imt = Number(c.imtID || c.imtId || 0);
                        if (!nm || !imt) return;
                        const { error } = await admin.from('rnp_articles').update({
                            imt_id: imt,
                            card_title: String(c.title || c.vendorCode || '').slice(0, 200) || null,
                            subject_name: String(c.subjectName || c.object || '').slice(0, 120) || null,
                        }).eq('cabinet_id', cabinet_id).eq('nm_id', nm);
                        if (!error) updated++;
                    }));
                }
                result = { cards: cards.length, updated };
                break;
            }
            case 'feedbacks_list': {
                const answered = params.isAnswered === true;
                const take = Math.min(100, Number(params.take) || 30);
                const res = await wbSend(
                    `${FEEDBACKS_API}/api/v1/feedbacks?isAnswered=${answered}&take=${take}&skip=0&order=dateDesc`,
                    WB_TOKEN,
                );
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'feedbacks_by_nm': {
                // Отзывы за период (только чтение): отвеченные и без ответа. С nmId один артикул (до 1000 каждых), с all=true весь кабинет (до 10 000 каждых).
                const all = params.all === true;
                const nmId = Number(params.nmId) || 0;
                if (!all && nmId <= 0) return json({ error: 'Нужен артикул WB (nmId)' }, 400);
                const TAKE = all ? 1000 : 200, MAX_SKIP = all ? 10000 : 1000;
                const dateFrom = Number(params.dateFrom) || 0, dateTo = Number(params.dateTo) || 0;
                const items: Record<string, unknown>[] = [];
                for (const answered of [false, true]) {
                    for (let skip = 0; skip < MAX_SKIP; skip += TAKE) {
                        const q = `isAnswered=${answered}${nmId ? `&nmId=${nmId}` : ''}&take=${TAKE}&skip=${skip}&order=dateDesc` + (dateFrom ? `&dateFrom=${dateFrom}` : '') + (dateTo ? `&dateTo=${dateTo}` : '');
                        const res = await wbSend(`${FEEDBACKS_API}/api/v1/feedbacks?${q}`, WB_TOKEN);
                        if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                        const list = (((res.data as Record<string, unknown>)?.data as Record<string, unknown>)?.feedbacks || []) as Record<string, unknown>[];
                        for (const f of list) {
                            const det = (f.productDetails || {}) as Record<string, unknown>;
                            const ans = (f.answer || null) as Record<string, unknown> | null;
                            const photos = ((f.photoLinks || []) as Record<string, unknown>[]).map((x) => String(x.miniSize || x.fullSize || '')).filter(Boolean);
                            items.push({
                                id: String(f.id || ''), nmId: Number(det.nmId || f.nmId || nmId), stars: Number(f.productValuation || 0),
                                text: String(f.text || ''), pros: String(f.pros || ''), cons: String(f.cons || ''),
                                at: String(f.createdDate || ''), size: String(det.size || ''), color: String(f.color || ''),
                                photos, video: !!f.video, answered: answered || !!ans, answerText: ans ? String(ans.text || '') : '',
                            });
                        }
                        if (list.length < TAKE) break;
                        await new Promise((r) => setTimeout(r, 400));
                    }
                }
                result = { feedbacks: items };
                break;
            }
            case 'feedbacks_answer': {
                const id = String(params.id || '');
                const text = String(params.text || '').trim();
                if (!id || !text) return json({ error: 'id и текст ответа обязательны' }, 400);
                const res = await wbSend(`${FEEDBACKS_API}/api/v1/feedbacks/answer`, WB_TOKEN, 'POST', { id, text });
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = { ok: true };
                break;
            }
            case 'questions_list': {
                const answered = params.isAnswered === true;
                const take = Math.min(100, Number(params.take) || 30);
                const res = await wbSend(
                    `${FEEDBACKS_API}/api/v1/questions?isAnswered=${answered}&take=${take}&skip=0`,
                    WB_TOKEN,
                );
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'questions_answer': {
                const id = String(params.id || '');
                const text = String(params.text || '').trim();
                if (!id || !text) return json({ error: 'id и текст ответа обязательны' }, 400);
                const now = new Date().toISOString();
                await admin.from('wb_restock_questions').update({
                    wb_answer: text,
                    when_text: text.slice(0, 120),
                    error_text: null,
                    updated_at: now,
                }).eq('cabinet_id', cabinet_id).eq('question_id', id);
                const res = await answerWbQuestion(WB_TOKEN, id, text);
                if (!res.ok) {
                    const err = wbError(res);
                    await admin.from('wb_restock_questions').update({
                        error_text: err,
                        updated_at: new Date().toISOString(),
                    }).eq('cabinet_id', cabinet_id).eq('question_id', id);
                    return json({ error: err }, res.status >= 500 ? 502 : 400);
                }
                await admin.from('wb_restock_questions').update({
                    status: 'answered',
                    wb_answer: text,
                    error_text: null,
                    answered_at: now,
                    updated_at: now,
                }).eq('cabinet_id', cabinet_id).eq('question_id', id);
                result = { ok: true };
                break;
            }
            case 'orders_fbs_new': {
                const res = await wbSend(`${MARKET_API}/api/v3/orders/new`, WB_TOKEN);
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'passes_offices': {
                const res = await wbSend(`${MARKET_API}/api/v3/passes/offices`, WB_TOKEN);
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'passes_list': {
                const res = await wbSend(`${MARKET_API}/api/v3/passes`, WB_TOKEN);
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'passes_create': {
                const firstName = String(params.firstName || '').trim();
                const lastName = String(params.lastName || '').trim();
                const officeId = Number(params.officeId || 0);
                if (!firstName || !lastName || !officeId) {
                    return json({ error: 'Имя, фамилия и склад обязательны' }, 400);
                }
                const body = {
                    firstName,
                    lastName,
                    carModel: String(params.carModel || '').trim() || undefined,
                    carNumber: String(params.carNumber || '').trim() || undefined,
                    officeId,
                };
                const res = await wbSend(`${MARKET_API}/api/v3/passes`, WB_TOKEN, 'POST', body);
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'buyer_chats': {
                const res = await wbSend(`${CHAT_API}/api/v1/seller/chats`, WB_TOKEN);
                if (!res.ok) return json({ error: wbError(res) }, res.status >= 500 ? 502 : 400);
                result = res.data;
                break;
            }
            case 'seller_balance': {
                const [fin, adv] = await Promise.all([
                    wbSend(`${FINANCE_API}/api/v1/account/balance`, WB_TOKEN),
                    wbSend(`${ADVERT_API}/adv/v1/balance`, WB_TOKEN),
                ]);
                result = {
                    finance: fin.ok ? fin.data : { error: wbError(fin) },
                    advertising: adv.ok ? adv.data : { error: wbError(adv) },
                };
                break;
            }

            default:
                return json({ error: `Unknown action: ${action}` }, 400);
        }

        return json(result);

    } catch (err) {
        console.error('[wb-proxy] error:', JSON.stringify(ctx), err);
        let status = (err as { status?: number })?.status;
        // Fallback: код из текста — "WB API 429: ..." или "…: HTTP 401 …".
        if (!status) {
            const m = String(err).match(/WB API (\d{3})/) || String(err).match(/HTTP (\d{3})/);
            if (m) status = Number(m[1]);
        }
        const httpStatus = status && status >= 400 && status < 500 ? status : 500;
        return json({ error: String(err), wb_status: status || null, request_id: ctx.rid }, httpStatus);
    }
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Уведомление в Telegram о паузе/старте РК с сайта (кто нажал кнопку).
async function notifyCampaignAction(
    admin: ReturnType<typeof createClient>,
    opts: {
        cabinetId: string;
        cabinetName: string;
        campaignId: number;
        campaignName: string;
        action: 'start' | 'pause';
        userId: string;
        email: string;
        metaName: string;
        newStatus: number;
    },
): Promise<void> {
    const tgToken = getTelegramToken();
    const tgChatId = getTelegramChatId('ads');
    if (!tgToken || !tgChatId) return;
    const gate = await shouldSendTelegram(admin, { channel: 'ads', cabinetId: opts.cabinetId });
    if (!gate.ok) return;

    const eventType = opts.action === 'pause' ? 'campaign_paused' : 'campaign_started';
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: dupes } = await admin
        .from('notification_log')
        .select('id')
        .eq('cabinet_id', opts.cabinetId)
        .eq('campaign_id', opts.campaignId)
        .eq('event_type', eventType)
        .gte('sent_at', since)
        .limit(1);
    if (dupes?.length) return;

    const actor = await resolveActorLabel(admin, opts.userId, opts.email, opts.metaName);
    const icon = opts.action === 'pause' ? '⏸' : '▶';
    const verb = opts.action === 'pause' ? 'пауза' : 'старт';
    const text = [
        `${icon} ${verb} · <b>${tgEscape(opts.cabinetName)}</b> · «${tgEscape(opts.campaignName)}»`,
        actor,
    ].join('\n');

    const res = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: tgChatId, text, parse_mode: 'HTML' }),
    });
    if (!res.ok) {
        console.warn('[wb-proxy] TG notify failed:', res.status, await res.text());
        return;
    }

    await admin.from('notification_log').insert({
        cabinet_id: opts.cabinetId,
        campaign_id: opts.campaignId,
        event_type: eventType,
        message_text: text.replace(/<[^>]+>/g, ''),
    });
    await admin.from('campaign_states').upsert({
        cabinet_id: opts.cabinetId,
        campaign_id: opts.campaignId,
        last_status: opts.newStatus,
        last_checked_at: new Date().toISOString(),
    }, { onConflict: 'cabinet_id,campaign_id' });
}

async function resolveActorLabel(
    admin: ReturnType<typeof createClient>,
    userId: string,
    email: string,
    metaName: string,
): Promise<string> {
    let name = metaName.trim();
    let mail = email.trim();

    try {
        const { data: space } = await admin
            .from('spaces')
            .select('full_name, first_name, last_name, email')
            .eq('user_id', userId)
            .maybeSingle();
        if (space) {
            const spaceName = String(space.full_name || '').trim()
                || [space.first_name, space.last_name].filter(Boolean).join(' ').trim();
            if (spaceName) name = spaceName;
            if (!mail && space.email) mail = String(space.email).trim();
        }
    } catch { /* spaces optional */ }

    if (name && mail && name.toLowerCase() !== mail.toLowerCase()) {
        return `${tgEscape(name)} · ${tgEscape(mail)}`;
    }
    if (mail) return tgEscape(mail);
    if (name) return tgEscape(name);
    return tgEscape(userId.slice(0, 8));
}

function tgEscape(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// WB shards product media across ~60+ basket-XX.wbbasket.ru hosts by `vol`
// (nmId / 100000), but there's no public host-range table anymore (old ranges
// like basket-01..14 only cover very old/low nmIds). We resolve the current
// host by probing the small card.json file across a wide range of basket
// numbers, done fully server-side so failed DNS lookups never surface as
// console errors in the user's browser.
const MAX_BASKET = 60;
const BASKET_PROBE_BATCH = 12;

async function probeBasketHost(vol: number, part: number, nm: number): Promise<number | null> {
    for (let start = 1; start <= MAX_BASKET; start += BASKET_PROBE_BATCH) {
        const batch = Array.from(
            { length: Math.min(BASKET_PROBE_BATCH, MAX_BASKET - start + 1) },
            (_, i) => start + i
        );
        const results = await Promise.all(batch.map(async (b) => {
            const bStr = String(b).padStart(2, '0');
            const url = `https://basket-${bStr}.wbbasket.ru/vol${vol}/part${part}/${nm}/info/ru/card.json`;
            try {
                const res = await fetch(url);
                return res.ok ? b : null;
            } catch {
                return null;
            }
        }));
        const found = results.find((r) => r != null);
        if (found != null) return found;
    }
    return null;
}

// Once the basket host is known, verify which numbered images actually exist
// (WB always uses .webp for current uploads) and return only working URLs.
async function verifyPhotoUrls(basket: number, vol: number, part: number, nm: number): Promise<string[]> {
    const bStr = String(basket).padStart(2, '0');
    const base = `https://basket-${bStr}.wbbasket.ru/vol${vol}/part${part}/${nm}/images/big`;
    const indices = Array.from({ length: 12 }, (_, i) => i + 1);
    const checks = await Promise.all(indices.map(async (i) => {
        const url = `${base}/${i}.webp`;
        try {
            const res = await fetch(url, { method: 'HEAD' });
            return res.ok ? { i, url } : null;
        } catch {
            return null;
        }
    }));
    return checks
        .filter((c): c is { i: number; url: string } => c != null)
        .sort((a, b) => a.i - b.i)
        .map((c) => c.url);
}

const adminChat = () => (Deno.env.get('TELEGRAM_CHAT_ADMIN') ?? '').trim() || getTelegramChatId('team');
const sendAdmin = async (text: string): Promise<boolean> => {
    const token = getTelegramToken(), chat = adminChat();
    return token && chat ? await sendTelegramMessage(token, chat, text) : false;
};
async function wbCurrentPrices(wbToken: string, nmList: number[]): Promise<Record<number, CurrentPrice>> {
    const out: Record<number, CurrentPrice> = {};
    const res = await wbSend(`${PRICES_API}/api/v2/list/goods/filter`, wbToken, 'POST', { nmList });
    if (res.ok) {
        for (const g of ((res.data as Record<string, any>)?.data?.listGoods || []) as Record<string, any>[]) {
            const sz = (g.sizes || [])[0] || {};
            out[Number(g.nmID)] = { price: Number(sz.price ?? 0), discount: Number(g.discount ?? 0), discounted: Number(sz.discountedPrice ?? 0) };
        }
    }
    return out;
}

function json(data: unknown, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...CORS, 'Content-Type': 'application/json' }
    });
}

function sanitizeWbToken(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    return raw.replace(/^\uFEFF/, '').replace(/\s+/g, '').trim();
}

function isValidWbToken(token: string): boolean {
    return token.length > 50 && /^[\x21-\x7E]+$/.test(token);
}

async function streamWbResponse(wbRes: Response): Promise<Response> {
    if (!wbRes.ok) {
        const text = await wbRes.text().catch(() => wbRes.statusText);
        return json({ error: `WB API ${wbRes.status}: ${text}` }, wbRes.status >= 400 ? wbRes.status : 502);
    }
    return new Response(wbRes.body, {
        status: wbRes.status,
        headers: {
            ...CORS,
            'Content-Type': wbRes.headers.get('Content-Type') || 'application/json',
            'Transfer-Encoding': 'chunked',
        },
    });
}

async function parseWbJson(res: Response): Promise<unknown> {
    const text = await res.text();
    if (!text) return null; // WB sometimes returns 200 with an empty body
    try {
        return JSON.parse(text);
    } catch {
        const err = new Error(`WB API ${res.status}: invalid JSON body: ${text.slice(0, 200)}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
    }
}

async function wbGet(url: string, token: string): Promise<unknown> {
    const res = await fetch(url, { headers: { Authorization: token } });
    if (!res.ok) {
        const text = await res.text().catch(() => res.statusText);
        const err = new Error(`WB API ${res.status}: ${text}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
    }
    return parseWbJson(res);
}

/**
 * Кластерные ручки WB часто отвечают 400/404 на молодых кампаниях и на типах,
 * где normquery не поддержан. Экран должен показать остальные колонки, поэтому
 * ошибку не бросаем, а возвращаем текстом.
 */
/** То же, что wbPostSafe, но для GET-ручек вроде bids/recommendations. */
async function wbGetSafe(
    url: string,
    token: string,
    label: string,
): Promise<{ data: unknown; error: string | null }> {
    try {
        const res = await fetch(url, { headers: { Authorization: token } });
        const text = await res.text();
        if (!res.ok) {
            console.warn(`[wb-proxy] ${label} ${res.status}: ${text.slice(0, 200)}`);
            return { data: null, error: `${label}: WB ${res.status}` };
        }
        return { data: text ? JSON.parse(text) : null, error: null };
    } catch (e) {
        console.warn(`[wb-proxy] ${label} error:`, String(e));
        return { data: null, error: `${label}: ${String(e).slice(0, 120)}` };
    }
}

async function wbPostSafe(
    url: string,
    token: string,
    body: unknown,
    label: string,
): Promise<{ data: unknown; error: string | null }> {
    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: { Authorization: token, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const text = await res.text();
        if (!res.ok) {
            console.warn(`[wb-proxy] ${label} ${res.status}: ${text.slice(0, 200)}`);
            return { data: null, error: `${label}: WB ${res.status}` };
        }
        return { data: text ? JSON.parse(text) : null, error: null };
    } catch (e) {
        console.warn(`[wb-proxy] ${label} error:`, String(e));
        return { data: null, error: `${label}: ${String(e).slice(0, 120)}` };
    }
}

// Отчёт позиций — 3 запроса в минуту на кабинет. Кэшируем каждую фразу
// отдельно, чтобы повторный запрос другого набора не ходил в WB заново.
const POSITION_CACHE = new Map<string, { ts: number; value: ClusterPosition }>();
const POSITION_TTL_MS = 30 * 60 * 1000;

function positionCacheKey(cabinetId: string, nmId: number, from: string, to: string, query: string): string {
    return `${cabinetId}|${nmId}|${from}|${to}|${query.toLowerCase()}`;
}

function readPositionCache(
    cabinetId: string, nmId: number, from: string, to: string, query: string,
): ClusterPosition | null {
    const hit = POSITION_CACHE.get(positionCacheKey(cabinetId, nmId, from, to, query));
    if (!hit || Date.now() - hit.ts > POSITION_TTL_MS) return null;
    return hit.value;
}

function writePositionCache(
    cabinetId: string, nmId: number, from: string, to: string, value: ClusterPosition,
): void {
    if (POSITION_CACHE.size > 4000) POSITION_CACHE.clear();
    POSITION_CACHE.set(positionCacheKey(cabinetId, nmId, from, to, value.query), { ts: Date.now(), value });
}

// GET /api/advert/v1/config — 1 запрос в минуту на кабинет, поэтому кэшируем.
const ADV_CONFIG_CACHE = new Map<string, { ts: number; config: WbAdvConfig | null }>();
const ADV_CONFIG_TTL_MS = 30 * 60 * 1000;

async function fetchAdvConfigCached(token: string, cabinetId: string): Promise<WbAdvConfig | null> {
    const hit = ADV_CONFIG_CACHE.get(cabinetId);
    if (hit && Date.now() - hit.ts < ADV_CONFIG_TTL_MS) return hit.config;
    let config: WbAdvConfig | null = null;
    try {
        const res = await fetch(`${ADVERT_API}/api/advert/v1/config`, { headers: { Authorization: token } });
        if (res.ok) {
            const text = await res.text();
            config = parseAdvConfig(text ? JSON.parse(text) : null);
        } else {
            console.warn('[wb-proxy] adv config', res.status);
        }
    } catch (e) {
        console.warn('[wb-proxy] adv config error:', String(e));
    }
    ADV_CONFIG_CACHE.set(cabinetId, { ts: Date.now(), config });
    return config;
}

async function wbPost(url: string, token: string, body: unknown): Promise<unknown> {
    const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (!res.ok) {
        const text = await res.text().catch(() => res.statusText);
        const err = new Error(`WB API ${res.status}: ${text}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
    }
    return parseWbJson(res);
}

async function fetchFbsStocksViaProxy(token: string, params: Record<string, unknown>): Promise<Record<string, unknown>[]> {
    const whs = await wbGet('https://marketplace-api.wildberries.ru/api/v3/warehouses', token);
    const warehouses = Array.isArray(whs) ? whs as Record<string, unknown>[] : [];
    const chrtIds = Array.isArray(params.chrtIds) ? (params.chrtIds as number[]).map(Number).filter(Boolean) : [];
    const skus = Array.isArray(params.skus) ? (params.skus as string[]).map(String).filter(Boolean) : [];

    if (!warehouses.length) return [];

    const out: Record<string, unknown>[] = [];
    for (const wh of warehouses) {
        const warehouseId = Number(wh.id || 0);
        if (!warehouseId) continue;
        const body = chrtIds.length
            ? { chrtIds: chrtIds.slice(0, 1000) }
            : skus.length
                ? { skus: skus.slice(0, 1000) }
                : { chrtIds: [] };
        if (!(body as { chrtIds?: number[]; skus?: string[] }).chrtIds?.length && !(body as { skus?: string[] }).skus?.length) {
            continue;
        }
        try {
            const payload = await wbPost(
                `https://marketplace-api.wildberries.ru/api/v3/stocks/${warehouseId}`,
                token,
                body,
            ) as { stocks?: Record<string, unknown>[] };
            for (const s of payload?.stocks || []) {
                const amount = Number(s.amount || 0);
                if (amount <= 0) continue;
                out.push({
                    nmId: 0,
                    chrtId: s.chrtId,
                    barcode: String(s.sku || s.chrtId || ''),
                    warehouseName: String(wh.name || 'FBS'),
                    quantity: amount,
                    inWayToClient: 0,
                    inWayFromClient: 0,
                    stockScheme: 'fbs',
                });
            }
        } catch (e) {
            console.warn('[wb-proxy] FBS warehouse', warehouseId, String(e));
        }
        await sleep(220);
    }
    return out;
}
