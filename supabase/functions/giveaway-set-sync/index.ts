// Обмен раздачи (giveaway_sets) с листом Google раз в минуту и по кнопке «Обновить из таблицы».
// Подключение: giveaway_sets.settings.sheet = {sheet_id, tab, enabled}. Лист главный при одновременной правке.
// Тело: {set_id?, dry_run?, import?:true} (import: первичный разбор листа в график, ключи и пустую базу).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { googleAccessToken } from '../_shared/alina-google-auth.ts';
import { secretOrEnv } from '../_shared/integration-secrets.ts';
import { isServiceAuthorized } from '../_shared/service-auth.ts';
import { NCOLS, planSet, type DbRow, type SheetRow } from '../_shared/giveaway-set-sync.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const q = (t: string) => `'${t.replace(/'/g, "''")}'`;
const colName = (i: number) => { let n = i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const genId = () => 'gs' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

async function sheetsFetch(url: string, token: string, init?: RequestInit): Promise<Response | null> {
    for (let a = 0; a < 2; a++) {
        const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers || {}) } }).catch(() => null);
        if (res && res.status !== 429 && res.status < 500) return res;
        if (a === 0) await new Promise((r) => setTimeout(r, 1500));
    }
    return null;
}

type SetRow = { id: string; cabinet_id: string; settings: Record<string, any> | null };

async function syncSet(admin: any, token: string, set: SetRow, dryRun: boolean) {
    const sh = set.settings?.sheet;
    const tab = String(sh?.tab || 'Раздачи Пижам');
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${sh.sheet_id}/values`;
    const res = await sheetsFetch(`${base}/${encodeURIComponent(`${q(tab)}!A2:Z`)}?valueRenderOption=FORMATTED_VALUE`, token);
    if (!res?.ok) throw new Error('Лист не читается (доступ или название листа)');
    const values: string[][] = ((await res.json()).values || []) as string[][];
    const sheet: SheetRow[] = values.map((cells, i) => ({ row: i + 2, cells: cells.map((c) => String(c ?? '')) }));
    const { data: dbRows } = await admin.from('giveaway_set_rows').select('id,row_id,pos,data,sheet_hash,deleted_at').eq('set_id', set.id).limit(5000);
    const plan = planSet({ sheet, db: (dbRows || []) as DbRow[], genId });
    const stats = {
        insert: plan.insertDb.length, update: plan.updateDb.length, remove: plan.deleteDb.length, toSheet: plan.cellWrites.length, append: plan.append.length, conflicts: plan.conflicts.length,
    };
    if (dryRun) return { stats, plan: { ...plan, insertDb: plan.insertDb.slice(0, 3) } };

    // 1. записи в лист: правки ячеек, ID, очистка, дописывание в конец
    let nextRow = sheet.length ? sheet[sheet.length - 1].row + 1 : 2;
    const data: Array<{ range: string; values: string[][] }> = plan.cellWrites.map((w) => ({ range: `${q(tab)}!${colName(w.col)}${w.row}`, values: [[w.value]] }));
    for (const a of plan.append) { data.push({ range: `${q(tab)}!A${nextRow}:${colName(NCOLS - 1)}${nextRow}`, values: [a.cells] }); (a as any).row = nextRow++; }
    for (let i = 0; i < data.length; i += 400) {
        const r = await sheetsFetch(`${base}:batchUpdate`, token, { method: 'POST', body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data: data.slice(i, i + 400) }) });
        if (!r?.ok) throw new Error('Лист не принял запись');
    }

    // 2. база
    const now = new Date().toISOString();
    const rowsIn = plan.insertDb.map((r) => ({ set_id: set.id, cabinet_id: set.cabinet_id, pos: r.pos, data: r.data, row_id: r.row_id, sheet_hash: r.sheet_hash, synced_at: now }));
    for (let i = 0; i < rowsIn.length; i += 200) {
        const { error } = await admin.from('giveaway_set_rows').upsert(rowsIn.slice(i, i + 200), { onConflict: 'set_id,row_id', ignoreDuplicates: true });
        if (error) throw new Error('База не приняла строки: ' + error.message);
    }
    const ups: Array<() => PromiseLike<unknown>> = [
        ...plan.updateDb.map((u) => () => admin.from('giveaway_set_rows').update({ data: u.data, sheet_hash: u.sheet_hash, pos: u.pos, synced_at: now }).eq('id', u.id)),
        ...plan.stamp.map((u) => () => admin.from('giveaway_set_rows').update({ sheet_hash: u.sheet_hash, pos: u.pos, synced_at: now }).eq('id', u.id)),
        ...(plan.append as Array<any>).map((a) => () => admin.from('giveaway_set_rows').update({ row_id: a.rowId, pos: a.row, sheet_hash: null, synced_at: now }).eq('id', a.dbId)),
    ];
    for (let i = 0; i < ups.length; i += 20) await Promise.all(ups.slice(i, i + 20).map((f) => f()));
    if (plan.deleteDb.length) await admin.from('giveaway_set_rows').delete().in('id', plan.deleteDb);
    if (plan.conflicts.length) {
        await admin.from('giveaway_conflicts').insert(plan.conflicts.map((c) => ({ cabinet_id: set.cabinet_id, row_id: c.row_id, fields: c.fields }))).then(() => {}, () => {});
    }
    return { stats };
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const admin = createClient(url, serviceKey);
    const body = await req.json().catch(() => ({} as Record<string, unknown>));

    let allowed: string[] | null = null;
    if (!await isServiceAuthorized(req, serviceKey)) {
        const auth = req.headers.get('Authorization') ?? '';
        if (!auth.startsWith('Bearer ')) return json({ ok: false, error: 'Нужно войти в аккаунт' }, 401);
        const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: auth } } });
        const { data: mine } = await asUser.rpc('current_user_cabinet_ids');
        allowed = ((mine || []) as unknown[]).map((x) => String(typeof x === 'object' && x ? Object.values(x as Record<string, unknown>)[0] : x));
    }

    let query = admin.from('giveaway_sets').select('id,cabinet_id,settings').is('deleted_at', null);
    if (body.set_id) query = query.eq('id', String(body.set_id));
    const { data: sets } = await query;
    let list = ((sets || []) as SetRow[]).filter((s) => s.settings?.sheet?.enabled && s.settings.sheet.sheet_id);
    if (allowed) list = list.filter((s) => allowed!.includes(s.cabinet_id));
    if (!list.length) return json({ ok: true, synced: 0 });

    const sa = await secretOrEnv('GOOGLE_SERVICE_ACCOUNT_JSON');
    if (!sa) return json({ ok: false, error: 'Не подключён Google-аккаунт (Настройки → Боты и ключи)' }, 503);
    let token: string;
    try { token = await googleAccessToken(sa); } catch { return json({ ok: false, error: 'Google не принял ключ аккаунта' }, 503); }

    const out: Record<string, unknown> = {};
    for (const s of list) {
        // не два обмена одной раздачи сразу: метка занятости в settings.sheet.busy_at (до 2 минут)
        const busy = Date.parse(s.settings?.sheet?.busy_at || '') || 0;
        if (!body.dry_run && Date.now() - busy < 120000) { out[s.id] = { busy: true }; continue; }
        if (!body.dry_run) await admin.from('giveaway_sets').update({ settings: { ...s.settings, sheet: { ...s.settings!.sheet, busy_at: new Date().toISOString() } } }).eq('id', s.id);
        let result: any;
        try { result = await syncSet(admin, token, s, !!body.dry_run); result.ok = true; } catch (e) { result = { ok: false, error: String((e as Error).message || e) }; }
        if (!body.dry_run) {
            const { data: cur } = await admin.from('giveaway_sets').select('settings').eq('id', s.id).single();
            const st = (cur?.settings || s.settings || {}) as Record<string, any>;
            await admin.from('giveaway_sets').update({ settings: { ...st, sheet: { ...(st.sheet || {}), busy_at: null, last_sync_at: new Date().toISOString(), last_error: result.ok ? null : result.error } } }).eq('id', s.id);
        }
        out[s.id] = result;
    }
    return json({ ok: true, synced: list.length, sets: out });
});
