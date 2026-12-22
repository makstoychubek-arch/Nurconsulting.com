// Supabase Edge Function: client-error
//
// Принимает сообщения об ошибках из браузера (nr-monitor.js). Без входа: ошибки случаются и до входа.
// Защита от мусора: ограничения длины, одинаковые ошибки копятся в один счётчик, общий потолок записей в час.
// deno-lint-ignore-file no-explicit-any

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const HOURLY_CAP = 300;

const cut = (v: unknown, n: number) => String(v ?? '').slice(0, n);

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return new Response('method', { status: 405, headers: CORS });

    let body: any = null;
    try { body = JSON.parse(await req.text()); } catch { /* не json */ }
    const message = cut(body?.message, 400);
    if (!message) return new Response('bad', { status: 400, headers: CORS });

    // Столбцы те же, что у log_client_errors (nr-ui.js): page, msg, src, n, ts.
    const page = cut(body?.page, 200).split('?')[0].slice(0, 40);
    const line = Number(body?.line) || 0;
    const src = (cut(body?.source, 200).replace(/[?#].*$/, '') + (line ? ':' + line : '')).slice(-160);

    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    // Одинаковая ошибка за последний час копится в одной строке
    const { data: same } = await admin.from('client_errors').select('id, n')
        .eq('page', page).eq('msg', message).eq('src', src).is('user_id', null).gte('ts', hourAgo).limit(1);
    if (same?.length) {
        const { error } = await admin.from('client_errors').update({ n: Number(same[0].n) + 1 }).eq('id', same[0].id);
        if (error) console.error('[client-error] update:', error.message);
        return new Response('ok', { headers: CORS });
    }
    const { count } = await admin.from('client_errors').select('id', { count: 'exact', head: true }).gte('ts', hourAgo);
    if ((count ?? 0) >= HOURLY_CAP) return new Response('busy', { status: 429, headers: CORS });

    const { error } = await admin.from('client_errors').insert({ page, msg: message, src });
    if (error) { console.error('[client-error] insert:', error.message); return new Response('error', { status: 500, headers: CORS }); }
    return new Response('ok', { headers: CORS });
});
