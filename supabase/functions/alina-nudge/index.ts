import { canRemindOrder, HUMAN_PAUSE_MS, ORDER_DEADLINE, ORDER_DEADLINE_MIN, orderReminderDue } from '../_shared/alina-booking-policy.ts';
import { colLetter, normTg, parseRazdachiSheet } from '../_shared/alina-razdachi.ts';
// Напоминания перед дедлайном заказа. После дедлайна освобождаем места без заказа и сообщаем менеджерам.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isServiceAuthorized } from '../_shared/service-auth.ts';
import { managerGroupId } from '../_shared/alina-manager.ts';
import { googleAccessToken } from '../_shared/alina-google-auth.ts';
import { secretOrEnv } from '../_shared/integration-secrets.ts';
import { dayApproved } from '../_shared/alina-dayplan.ts';

const SHEET_ID = '1ZSdNfnflgwOQZFSm1qcvfOB94bnfipZu5fB3pDodrik';
const TAB = 'Раздачи Пижам';

/** Освободить строку клиента на сегодня (очистить логин в колонке C): только его строка на сегодняшнюю дату. */
async function releaseRow(token: string, username: string, dayKey: string): Promise<number | null> {
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const res = await fetch(`${base}/${encodeURIComponent(`'${TAB}'!A1:AZ2000`)}?valueRenderOption=FORMATTED_VALUE`, { headers, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!res?.ok) return null;
    const sheet = parseRazdachiSheet((await res.json().catch(() => null))?.values || []);
    if (!sheet || sheet.col.price == null) return null;
    const hit = sheet.rows.filter((row) => row.date === dayKey && row.tg === normTg(username) && !String(row.cells[sheet.col.price] || '').trim());
    if (hit.length !== 1) return null;
    const row = hit[0].row;
    const data = ['tg', 'review_date', 'payout_plan', 'status'].filter((key) => sheet.col[key] != null).map((key) => ({
        range: `'${TAB}'!${colLetter(sheet.col[key])}${row}`, values: [['']],
    }));
    const write = await fetch(`${base}:batchUpdate`, {
        method: 'POST', headers, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }),
    }).catch(() => null);
    return write?.ok ? row : null;
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const WAITING = ['tz_sent', 'key_sent', 'wait_product', 'wait_cart', 'wait_order'];
const STEP: Record<string, string> = { tz_sent: 'ваше согласие с условиями', key_sent: 'скрин поиска', wait_product: 'скрин поиска', wait_cart: 'скрин корзины', wait_order: 'скрин заказа' };

Deno.serve(async (req) => {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!await isServiceAuthorized(req, serviceKey)) return json({ ok: false, error: 'Unauthorized' }, 401);
    const body = await req.json().catch(() => ({} as Record<string, unknown>));
    const dry = body.dry_run === true;
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey);
    // Бот на паузе (telegram_bots.is_enabled = false, владелец, 26 ноября 2026): сами клиентам не пишем.
    { const { data: bp } = await admin.from('telegram_bots').select('is_enabled').eq('id', 'alina').maybeSingle(); if (bp && bp.is_enabled === false) return json({ ok: true, paused: true, sent: [] }); }
    const token = (Deno.env.get('ALINA_BOT_TOKEN') || '').trim();
    const now = Date.now();
    const msk = new Date(now + 3 * 3600_000);
    const hm = msk.getUTCHours() * 60 + msk.getUTCMinutes();
    const day = msk.toISOString().slice(0, 10);

    const { data: q } = await admin.from('alina_manager_questions').select('business_connection_id').not('business_connection_id', 'is', null)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
    const conn = String((q as { business_connection_id?: string } | null)?.business_connection_id || '');
    if (!conn || !token) return json({ ok: false, error: 'нет business_connection_id или токена' });

    const { data: leadsRaw } = await admin.from('alina_selfbuy_leads').select('id, chat_id, username, status, updated_at, order_received_at')
        .is('order_received_at', null).in('status', WAITING).gt('updated_at', new Date(now - 30 * 3600_000).toISOString()).limit(60);
    const leads = (leadsRaw || []) as Array<{ id: string; chat_id: number; username: string | null; status: string; updated_at: string; order_received_at: string | null }>;

    const done = async (chatId: number, kind: string) => {
        const { data } = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', chatId).eq('event_type', 'nudge')
            .eq('payload->>kind', kind).eq('payload->>day', day).limit(1);
        return Boolean(data && data.length);
    };
    const send = async (chatId: number, text: string) => {
        const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
            body: JSON.stringify({ chat_id: chatId, business_connection_id: conn, text }),
        }).catch(() => null);
        return Boolean(r?.ok);
    };
    const log = (chatId: number, kind: string, text: string) => admin.from('alina_selfbuy_events').insert([
        { event_type: 'nudge', chat_id: chatId, payload: { kind, day } },
        { event_type: 'chat_log', chat_id: chatId, payload: { dir: 'alina', text, kind: 'nudge' } },
    ]);

    // Кого не трогаем (ведёт владелец вручную или тест): alina_settings.nudgeSkip, список логинов
    const { data: skipRow } = await admin.from('alina_settings').select('value').eq('key', 'nudgeSkip').maybeSingle();
    const skip = new Set(((skipRow as { value?: unknown } | null)?.value as string[] | undefined || []).map((x) => String(x).replace(/^@/, '').toLowerCase()));
    const sent: string[] = [];
    const missed: string[] = [];
    const released: string[] = [];
    let sheetToken = '';
    const dayKey = `${String(msk.getUTCDate()).padStart(2, '0')}.${String(msk.getUTCMonth() + 1).padStart(2, '0')}.${msk.getUTCFullYear()}`;
    // Напоминаем об истечении срока и освобождаем место только для строк на сегодня.
    let todayTg: Set<string> | null = null;
    try {
        if (!sheetToken) sheetToken = await googleAccessToken((await secretOrEnv('GOOGLE_SERVICE_ACCOUNT_JSON')) || '').catch(() => '');
        const rs = sheetToken ? await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(`'${TAB}'!A1:D1500`)}?valueRenderOption=FORMATTED_VALUE`, { headers: { Authorization: `Bearer ${sheetToken}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null) : null;
        if (rs?.ok) {
            const vals = ((await rs.json().catch(() => null))?.values || []) as string[][];
            todayTg = new Set(vals.filter((r) => String(r[3] || '').trim().replace(/^(\d{2}\.\d{2})$/, `$1.${msk.getUTCFullYear()}`) === dayKey && String(r[2] || '').trim())
                .map((r) => String(r[2]).replace(/^https?:\/\/t\.me\//, '').replace(/^@/, '').trim().toLowerCase()));
        }
    } catch { todayTg = null; }
    for (const l of leads) {
        if (!canRemindOrder(l)) continue;
        if (sent.length >= 10) break;
        if (!todayTg || !l.username || !todayTg.has(normTg(l.username))) continue;
        if (l.username && skip.has(l.username?.toLowerCase() || '')) continue;
        // человек сейчас ведёт чат сам (последние 30 минут) или зовёт менеджера: не вмешиваемся
        const since30 = new Date(now - 30 * 60_000).toISOString();
        const { data: owner } = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', l.chat_id).eq('event_type', 'chat_log')
            .eq('payload->>dir', 'owner').gt('created_at', since30).limit(1);
        if (owner && owner.length) continue;
        const handoff = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', l.chat_id)
            .eq('event_type', 'human_requested').gt('created_at', new Date(now - HUMAN_PAUSE_MS).toISOString()).limit(1);
        if (handoff.error || handoff.data?.length) continue;
        // Клиент отказался или предлагает другие условия («не готова», «не буду», «не подходит»): не напоминаем, решает менеджер
        const { data: lastTexts } = await admin.from('alina_selfbuy_events').select('payload').eq('chat_id', l.chat_id).eq('event_type', 'chat_log')
            .eq('payload->>dir', 'client').order('created_at', { ascending: false }).limit(4);
        if (((lastTexts || []) as Array<{ payload: { text?: string } }>).some((x) => /не\s+готов\S*|не\s+буд\S+|не\s+хочу|откаж\S*|не\s+подходит|не\s+согласн\S*|к\s+сожалению\s+я\s+не/i.test(String(x.payload?.text || '')))) continue;
        const { data: lastClient } = await admin.from('alina_selfbuy_events').select('created_at,payload').eq('chat_id', l.chat_id).eq('event_type', 'chat_log')
            .eq('payload->>dir', 'client').order('created_at', { ascending: false }).limit(1).maybeSingle();
        const idleMs = now - Date.parse(String(lastClient?.created_at || l.updated_at));
        if (idleMs < (hm >= ORDER_DEADLINE_MIN ? 2 : 10) * 60_000) continue;
        if (String(lastClient?.payload?.text || '').includes('?')) {
            const replied = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', l.chat_id)
                .eq('event_type', 'chat_log').in('payload->>dir', ['owner', 'alina']).gt('created_at', lastClient!.created_at).limit(1);
            if (replied.error || !replied.data?.length) continue;
        }
        const current = await admin.from('alina_selfbuy_leads').select('status,order_received_at,updated_at').eq('id', l.id).maybeSingle();
        if (current.error || !current.data || current.data.updated_at !== l.updated_at || !canRemindOrder(current.data)) continue;
        const step = STEP[l.status] || 'скрин';

        if (hm >= ORDER_DEADLINE_MIN) {
            // Дедлайн прошёл, заказа нет: освобождаем только его строку на сегодня (условие ТЗ: заявка аннулируется и отдаётся другому блогеру)
            const who = l.username ? '@' + l.username : String(l.chat_id);
            if (await done(l.chat_id, 'released')) continue;
            if (dry) { missed.push(`${who} (${step}) → освободить`); continue; }
            if (!sheetToken) sheetToken = await googleAccessToken((await secretOrEnv('GOOGLE_SERVICE_ACCOUNT_JSON')) || '').catch(() => '');
            const row = sheetToken && l.username ? await releaseRow(sheetToken, l.username, dayKey) : null;
            if (!row) { missed.push(`${who} (${step}, не смогла освободить)`); continue; }
            const unlock = await admin.from('alina_sheet_reservations').delete().eq('lead_id', l.id)
                .eq('sheet_target', `razdachi|${TAB}|${dayKey}`).eq('sheet_row', row);
            if (unlock.error) { missed.push(`${who} (строка освобождена, проверьте запись брони)`); continue; }
            await admin.from('alina_selfbuy_leads').update({ status: 'closed', sheet_row: null, updated_at: new Date().toISOString() })
                .eq('id', l.id).eq('updated_at', l.updated_at).is('order_received_at', null);
            const text = `Время на заказ вышло (до ${ORDER_DEADLINE} МСК), место освободила 🙏 Могу проверить ближайшую дату, если ещё актуально.`;
            if (await send(l.chat_id, text)) await log(l.chat_id, 'released', text); else await admin.from('alina_selfbuy_events').insert({ event_type: 'nudge', chat_id: l.chat_id, payload: { kind: 'released', day } });
            released.push(`${who} (${step})`);
            continue;
        }
        if (orderReminderDue(hm)) {
            const previous = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', l.chat_id).eq('event_type', 'nudge')
                .eq('payload->>day', day).in('payload->>kind', ['lastcall', 'deadline', 'ping1', 'idle', 'start_ask']).limit(1);
            if (previous.error || previous.data?.length) continue;
            const text = `Заказ можно оформить до ${ORDER_DEADLINE} МСК. Жду ${step} 🙌`;
            if (dry) sent.push(`lastcall ${l.username}`);
            else if (await send(l.chat_id, text)) { await log(l.chat_id, 'lastcall', text); sent.push(`lastcall ${l.username}`); }
        }
    }
    // Заказ должен был прийти (примерная дата забора = заказ + 3 дня): раз в день днём спрашиваем «забрали?» у тех, кто ждёт получения.
    // Пока владелец не согласовал план на день (ответ «ок» в группе менеджеров), клиентам сами не пишем: план мог измениться (25 ноября 2026).
    const planOk = await dayApproved(admin);
    if (false && planOk && hm >= 11 * 60 && hm < 19 * 60) { // отключено: после заказа и даты интеграции клиентов ведут люди (26 ноября 2026)
        const { data: pk } = await admin.from('alina_selfbuy_leads').select('id, chat_id, username, sheet_target, updated_at').eq('status', 'wait_pickup').limit(60);
        for (const l of (pk || []) as Array<{ id: string; chat_id: number; username: string | null; sheet_target: string | null }>) {
            if (l.username && skip.has(l.username?.toLowerCase() || '')) continue;
            const ds = String(l.sheet_target || '').split('|')[2] || '';
            const m = ds.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
            if (!m) continue;
            const due = Date.UTC(Number(m?.[3]), Number(m?.[2]) - 1, Number(m?.[1])) + 3 * 86400_000;
            if (due > Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate())) continue;
            if (await done(l.chat_id, 'pickup_ask')) continue;
            const { data: ownerNow } = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', l.chat_id).eq('event_type', 'chat_log').eq('payload->>dir', 'owner').gt('created_at', new Date(now - 30 * 60_000).toISOString()).limit(1);
            if (ownerNow?.length) continue;
            const text = 'Здравствуйте! Заказ уже должен быть в пункте выдачи. Вы его забрали? 🙌';
            if (dry) { sent.push(`pickup_ask ${l.username}`); continue; }
            if (await send(l.chat_id, text)) { await log(l.chat_id, 'pickup_ask', text); sent.push(`pickup_ask ${l.username}`); }
        }
    }
    // Утреннее приглашение начать: у клиента закреплено место на сегодня (бронь с прошлых дней), но он ещё не писал. Один раз за день с 10:00 до 14:00 по Москве.
    if (planOk && hm >= 10 * 60 && hm < 20 * 60 && !dry) {
        if (!sheetToken) sheetToken = await googleAccessToken((await secretOrEnv('GOOGLE_SERVICE_ACCOUNT_JSON')) || '').catch(() => '');
        const sr = sheetToken ? await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(`'${TAB}'!A1:E700`)}?valueRenderOption=FORMATTED_VALUE`, { headers: { Authorization: `Bearer ${sheetToken}` }, signal: AbortSignal.timeout(20_000) }).catch(() => null) : null;
        const rows0 = ((await sr?.json().catch(() => null))?.values || []) as string[][];
        let started = 0;
        for (const r0 of rows0.slice(1)) {
            if (started >= 8) break;
            if (String(r0[3] || '').trim() !== dayKey || !String(r0[2] || '').trim() || String(r0[4] || '').trim()) continue;
            const un = String(r0[2]).replace(/^@/, '').trim();
            if (skip.has(un.toLowerCase())) continue;
            const { data: ld } = await admin.from('alina_selfbuy_leads').select('chat_id, status, order_received_at').is('order_received_at', null).ilike('username', un).order('updated_at', { ascending: false }).limit(1).maybeSingle();
            const chat = (ld as { chat_id?: number; status?: string } | null);
            if (!chat?.chat_id || !['closed', 'new', 'ask_ad'].includes(String(chat.status))) continue;
            if (await done(chat.chat_id, 'start_ask')) continue;
            const { data: today0 } = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', chat.chat_id).eq('event_type', 'chat_log').gt('created_at', new Date(now - 90 * 60_000).toISOString()).limit(1);
            if (today0 && today0.length) continue; // клиент или менеджер общались в последние 1,5 часа
            const model = String(r0[0] || '').replace(/^Пижама\s+/i, '');
            const text = `Доброе утро! Сегодня ваше место на «${model}». Начинаем? Заказать нужно до ${ORDER_DEADLINE} по Москве. Напишите «да», и пришлю условия 🙌`;
            if (await send(chat.chat_id, text)) { await log(chat.chat_id, 'start_ask', text); await admin.from('alina_selfbuy_events').insert({ event_type: 'expect', chat_id: chat.chat_id, payload: { kind: 'start_deal', model: String(r0[0] || '').trim() } }); sent.push(`start_ask ${un}`); started++; }
        }
    }
    // 2 этап: клиент не прислал ШК или черновик отзыва больше суток, напоминаем раз в день днём; отзыв отправлен менеджеру, а ответа нет 3 часа: напоминаем в группу.
    if (false && planOk && hm >= 11 * 60 && hm < 19 * 60 && !dry) { // отключено: 2 этап ведут люди
        const { data: st2 } = await admin.from('alina_selfbuy_leads').select('id, chat_id, username, status, updated_at, product_name').in('status', ['wait_shk', 'wait_review']).limit(60);
        for (const l of (st2 || []) as Array<{ id: string; chat_id: number; username: string | null; status: string; updated_at: string }>) {
            if (l.username && skip.has(l.username?.toLowerCase() || '')) continue;
            if (now - Date.parse(l.updated_at) < 24 * 3600_000) continue;
            const kind = l.status === 'wait_shk' ? 'shk_ask' : 'review_ask';
            if (await done(l.chat_id, kind)) continue;
            const text = l.status === 'wait_shk' ? 'Напоминаю: жду фото с разрезанными штрихкодами WB 🙌' : 'Напоминаю: жду черновик отзыва, фото и текст. Публиковать сразу не нужно 🙌';
            if (await send(l.chat_id, text)) { await log(l.chat_id, kind, text); sent.push(`${kind} ${l.username}`); }
        }
        const group2 = await managerGroupId();
        if (group2) {
            const { data: rv } = await admin.from('alina_selfbuy_events').select('chat_id, created_at').eq('event_type', 'review').lt('created_at', new Date(now - 3 * 3600_000).toISOString()).gt('created_at', new Date(now - 30 * 3600_000).toISOString()).limit(40);
            for (const e of (rv || []) as Array<{ chat_id: number; created_at: string }>) {
                if (await done(e.chat_id, 'review_remind')) continue;
                const { data: ans } = await admin.from('alina_selfbuy_events').select('id').eq('chat_id', e.chat_id).eq('event_type', 'chat_log').eq('payload->>dir', 'owner').gt('created_at', e.created_at).limit(1);
                if (ans?.length) continue;
                const { data: ld } = await admin.from('alina_selfbuy_leads').select('username').eq('chat_id', e.chat_id).order('updated_at', { ascending: false }).limit(1).maybeSingle();
                const who = (ld as { username?: string } | null)?.username ? '@' + (ld as { username: string }).username : String(e.chat_id);
                const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000), body: JSON.stringify({ chat_id: group2, text: `Отзыв от ${who} уже больше 3 часов ждёт согласования.` }) }).catch(() => null);
                if (r?.ok) await admin.from('alina_selfbuy_events').insert({ event_type: 'nudge', chat_id: e.chat_id, payload: { kind: 'review_remind', day } });
            }
        }
    }
    // После дедлайна: список не приславших заказ в группу менеджеров (один раз за день)
    let groupSent = false;
    if ((missed.length || released.length) && !dry) {
        const group = await managerGroupId();
        const { data: mark } = await admin.from('alina_selfbuy_events').select('id').eq('event_type', 'nudge').eq('payload->>kind', 'missed_list').eq('payload->>day', day).limit(1);
        if (group && !(mark && mark.length)) {
            const text = [released.length ? `Не прислали заказ до ${ORDER_DEADLINE}, места освободила: ${released.join(', ')}.` : '', missed.length ? `Не смогла освободить (проверьте вручную): ${missed.join(', ')}.` : ''].filter(Boolean).join(' ');
            const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
                body: JSON.stringify({ chat_id: group, text }),
            }).catch(() => null);
            groupSent = Boolean(r?.ok);
            if (groupSent) await admin.from('alina_selfbuy_events').insert({ event_type: 'nudge', chat_id: 0, payload: { kind: 'missed_list', day } });
        }
    }
    return json({ ok: true, dry_run: dry, msk: msk.toISOString().slice(11, 16), waiting: leads.length, sent, missed, released, groupSent });
});
