/**
 * Общая обработка сессии NR Space.
 * Битый refresh-токен в localStorage даёт AuthApiError на каждом заходе —
 * чистим его до createClient и после неудачного getSession.
 * В проде глушим console.* для посетителей; отладка: ?debug=1 или localStorage.nr_debug=1.
 */
(function (global) {
    var AUTH_KEY_RE = /^sb-.*-auth-token/;
    var BROKEN_RE = /refresh token|invalid jwt|jwt expired|session not found|AuthSessionMissing|Invalid Refresh Token|invalid claim/i;
    var WB_TOKEN_RE = /wb token|invalid token|invalid_token|token not configured|token contains invalid|некорректн\w* токен|проверьте токен/i;

    function isAuthTokenError(err) {
        if (!err) return false;
        var msg = err.message || err.error_description || err.code || String(err);
        return BROKEN_RE.test(msg);
    }

    function isWbTokenError(err) {
        if (!err) return false;
        var msg = typeof err === 'string' ? err : (err.message || err.error || String(err));
        return WB_TOKEN_RE.test(msg);
    }

    function isDebugOn() {
        try {
            var q = new URLSearchParams(global.location.search);
            if (q.get('debug') === '1' || q.get('nr_debug') === '1') return true;
            var storage = ls();
            if (storage && storage.getItem('nr_debug') === '1') return true;
        } catch (_) {}
        return false;
    }

    // Лендинг/логин глушим; в кабинете (/space, А/Б, РК…) ошибки должны быть видны.
    function isAppShellPath() {
        try {
            var p = String((global.location && global.location.pathname) || '').replace(/\/$/, '');
            if (!p) p = '/';
            if (p === '/space' || p === '/dashboard' || /\/dashboard\.html$/i.test(p)) return true;
            if (p === '/ab-testing' || p === '/advertising' || p === '/seo' || p === '/marking' || p === '/logistics' || p === '/rnp' || p === '/goods' || p === '/content' || p === '/reports') return true;
            if (p.indexOf('/rnp-app') === 0) return true;
        } catch (_) {}
        return false;
    }

    function installPublicConsoleMute() {
        if (console.__nrPublicMuted) return;
        if (!global.document) return;
        if (isDebugOn()) return;
        if (isAppShellPath()) return;
        console.__nrPublicMuted = true;
        var noop = function () {};
        ['log', 'info', 'debug', 'warn', 'error', 'table', 'dir', 'dirxml', 'trace', 'group', 'groupCollapsed', 'groupEnd'].forEach(function (name) {
            try { console[name] = noop; } catch (_) {}
        });
        if (global.addEventListener && !global.__nrRejectionMuted) {
            global.__nrRejectionMuted = true;
            global.addEventListener('unhandledrejection', function (e) {
                if (isDebugOn()) return;
                var reason = e && e.reason;
                var text = '';
                try {
                    text = (reason && (reason.message || reason.error_description || reason.code)) || String(reason || '');
                } catch (_) {}
                if (isAuthTokenError({ message: text }) || isWbTokenError(text) || /AuthApiError|GoTrueClient|supabase/i.test(text)) {
                    e.preventDefault();
                }
            });
        }
    }

    function ls() {
        try { return global.localStorage || localStorage; } catch (_) { return null; }
    }

    function ss() {
        try { return global.sessionStorage || sessionStorage; } catch (_) { return null; }
    }

    /** След входа: что и когда чистило сессию (хранится в localStorage, держит последние 6 записей). Показывается в ?why= при возврате на заглушку. */
    function trace(msg) {
        try {
            var st = ls(); if (!st) return;
            var a = JSON.parse(st.getItem('nr_auth_trace') || '[]');
            a.push(new Date().toISOString().slice(5, 16).replace('T', ' ') + ' ' + String(msg).slice(0, 40));
            st.setItem('nr_auth_trace', JSON.stringify(a.slice(-6)));
        } catch (_) {}
    }
    function lastTrace() {
        try { var st = ls(); return st ? (JSON.parse(st.getItem('nr_auth_trace') || '[]').slice(-3).join(' ; ')) : ''; } catch (_) { return ''; }
    }
    function authKeyCount() {
        var n = 0, st = ls(); if (!st) return 0;
        try { for (var i = 0; i < st.length; i++) { var k = st.key(i); if (k && AUTH_KEY_RE.test(k)) n++; } } catch (_) {}
        return n;
    }

    function clearSupabaseAuthStorage() {
        wipeBox();
        var storage = ls();
        if (!storage) return;
        try { trace('clear ' + String(global.location.pathname).slice(0, 12) + ' ' + (String(new Error().stack || '').split('\n')[2] || '').replace(/.*at /, '').replace(/https?:\/\/[^/]+/, '').trim().slice(0, 22)); } catch (_) {}
        try {
            var keys = [];
            for (var i = 0; i < storage.length; i++) {
                var k = storage.key(i);
                if (k && AUTH_KEY_RE.test(k)) keys.push(k);
            }
            keys.forEach(function (k) { storage.removeItem(k); });
        } catch (_) {}
    }

    /** Возврат после входа через Google/почту: в адресе код (?code=) или токены (#access_token=). Тут хранилище чистить нельзя: в нём ключ PKCE (code-verifier), без него вход не завершится. */
    function isOAuthReturn() {
        try {
            var q = new URLSearchParams(global.location.search);
            if (q.get('code') || q.get('error_description')) return true;
            var h = String(global.location.hash || '');
            if (/access_token=|refresh_token=|error_description=/.test(h)) return true;
        } catch (_) {}
        return false;
    }

    function shouldPurgeBeforeInit() {
        try {
            // Возврат после входа: не чистим, иначе зависает вход (стёрт verifier) и человека возвращает на форму входа по кругу.
            if (isOAuthReturn()) {
                var st0 = ls();
                if (st0) st0.removeItem('nr_auth_broken');
                var ss0 = ss();
                if (ss0) ss0.removeItem('nr_logged_out');
                return false;
            }
            var session = ss();
            var storage = ls();
            if (session && session.getItem('nr_logged_out') === '1') return true;
            if (storage && storage.getItem('nr_auth_broken') === '1') return true;
            var params = new URLSearchParams(global.location.search);
            if (params.get('logged_out') === '1') return true;
        } catch (_) {}
        return false;
    }

    function markAuthBroken() {
        trace('broken ' + String(global.location.pathname).slice(0, 12));
        try { var storage = ls(); if (storage) storage.setItem('nr_auth_broken', '1'); } catch (_) {}
    }

    function clearAuthBroken() {
        try { var storage = ls(); if (storage) storage.removeItem('nr_auth_broken'); } catch (_) {}
    }

    function prepareAuthStorage() {
        if (shouldPurgeBeforeInit()) {
            clearSupabaseAuthStorage();
            // Флаг «сломанной сессии» гасим сразу после чистки: иначе он остаётся навсегда и чистит хранилище при каждом заходе, в том числе при входе через Google.
            clearAuthBroken();
        }
    }

    var SESSION_KEY = 'sb-fiukyfyhotctvfdidktx-auth-token';
    /** Есть ли в хранилище сохранённая сессия (с refresh-токеном) и сколько секунд ей осталось. Значения токенов не читаем наружу. */
    function storedSession() {
        try {
            var st = ls(); var raw = st && st.getItem(SESSION_KEY); if (!raw) return null;
            var o = JSON.parse(raw);
            if (!o || !o.refresh_token) return null;
            return { exp: o.expires_at ? Math.round(o.expires_at - Date.now() / 1000) : null };
        } catch (_) { return null; }
    }
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function errText(e) { return String((e && (e.message || e.code)) || e || '').slice(0, 40); }

    function storedRefresh() {
        try { var st = ls(); var o = JSON.parse(st.getItem(SESSION_KEY) || 'null'); return o && o.refresh_token || ''; } catch (_) { return ''; }
    }

    /** Читает сессию. Если она лежит в хранилище, а чтение не удалось (после сна ноутбука сеть поднимается не сразу, вкладки спорят за блокировку), не считаем человека вышедшим:
     *  сами обновляем токен до 6 раз с паузами. Только явный отказ сервера («токен не найден/уже использован») стирает вход. Нет связи: NrAuth.offline = true, страница остаётся и повторяет. */
    async function recoverBrokenSession(client) {
        if (!client || !client.auth) return null;
        global.NrAuth && (global.NrAuth.offline = false);
        var lastErr = '';
        for (var attempt = 0; attempt < 6; attempt++) {
            var res = null, thrown = null;
            try { res = await client.auth.getSession(); } catch (e) { thrown = e; }
            var err = thrown || (res && res.error);
            if (res && res.data && res.data.session) { clearAuthBroken(); return res.data.session; }
            if (err && isAuthTokenError(err)) {
                return await killSession(client, err);
            } else {
                lastErr = err ? errText(err) : 'null';
            }
            var sd0 = storedSession();
            if (!sd0) break;
            // сессия есть, но getSession её не отдал: обновляем токен сами
            var used = storedRefresh();
            try {
                var rr = await client.auth.refreshSession({ refresh_token: used });
                if (rr && rr.data && rr.data.session) { clearAuthBroken(); trace('revived a' + attempt); return rr.data.session; }
                if (rr && rr.error) {
                    if (isAuthTokenError(rr.error)) {
                        if (storedRefresh() && storedRefresh() !== used) continue; // другая вкладка уже обновила, читаем заново
                        return await killSession(client, rr.error);
                    }
                    lastErr = errText(rr.error);
                }
            } catch (e2) {
                if (isAuthTokenError(e2)) { if (storedRefresh() && storedRefresh() !== used) continue; return await killSession(client, e2); }
                lastErr = errText(e2);
            }
            await sleep(global.NrAuth && global.NrAuth.retryMs != null ? global.NrAuth.retryMs * (attempt + 1) : 700 * (attempt + 1));
        }
        var sd = storedSession();
        trace('nosess ' + lastErr + (sd ? ' stored exp=' + sd.exp : ' none'));
        try { if (sd) ss().setItem('nr_auth_why', 'read:' + lastErr + ':exp=' + sd.exp); } catch (_) {}
        if (sd && global.NrAuth) global.NrAuth.offline = true;
        return null;
    }

    async function killSession(client, err) {
        try { ss().setItem('nr_auth_why', errText(err)); } catch (_) {}
        markAuthBroken();
        try { await client.auth.signOut({ scope: 'local' }); } catch (_) {}
        clearSupabaseAuthStorage();
        return null;
    }

    // Одинаковое чтение базы (разные модули просят те же таблицы и расчёты) отправляем один раз, остальным отдаём копию ответа.
    // READ_RPC это функции базы, которые только читают (stable). Тяжёлые расчёты HEAVY_RPC помним ещё 8 секунд, настройки и таблицы 2 секунды.
    // Любая запись или работа серверной функции обнуляет память: после своей правки человек всегда читает свежее.
    var READ_RPC = /\/rpc\/(rnp_(cabinet_\w+|fbs_split|fin_by_nm|log_split_by_nm|logistics_\w+|orders_daily)|dashboard_\w+|ozon_(finance_daily|orders_daily|logistics_by_art|rnp_articles|stock_rows|unit_rows|dashboard_summary)|cabinet_wb_nm_ids|cabinets_hub|nr_pack_(rows|version)|analytics_\w+)(\?|$)/;
    var HEAVY_RPC = /\/rpc\/(rnp_cabinet_|rnp_fbs_split|rnp_logistics_split|dashboard_|cabinet_wb_nm_ids|cabinets_hub)/;
    var SERVICE = /\/(log_client_errors|user_sessions|nr_user_prefs)(\?|$)/; // служебные записи на цифры не влияют
    var reads = {}, epoch = 0;
    function headKey(h) {
        if (!h) return '';
        if (typeof h.forEach !== 'function' || Array.isArray(h)) return JSON.stringify(h);
        var o = []; h.forEach(function (v, k) { o.push(k + '=' + v); }); return o.sort().join('&');
    }
    // Чтение при секундном сбое (база занята, моргнула сеть) повторяем один раз сами: человек сбоя не видит.
    function readTwice(f, input, init) {
        // Долгий отказ (база сняла запрос через 8 секунд) сразу не повторяем: иначе занятая база получила бы двойную нагрузку.
        var t0 = Date.now(), again = function () { return new Promise(function (ok) { setTimeout(ok, dedupFetch.pause + Math.random() * dedupFetch.pause); }).then(function () { return f(input, init); }); };
        return f(input, init).then(function (r) { return r.status >= 500 && Date.now() - t0 < 2500 ? again().catch(function () { return r; }) : r; }, function (e) {
            if ((init && init.signal && init.signal.aborted) || Date.now() - t0 >= 2500) throw e; // запрос отменили сами или сеть долго не отвечала
            return again();
        });
    }
    // Тяжёлые чтения идут по очереди: не больше LANE.rpc расчётов и LANE.tab выгрузок сразу. Открытие РНП просит их десяток, у базы
    // два ядра: все разом они делили процессор, каждое упиралось в восемь секунд и падало, и вместе с ними вставали фоновые задания.
    // Ожидание в очереди браузера в эти восемь секунд не входит, а общее время то же. Запись и лёгкие запросы идут мимо.
    // Очереди отдельные: выгрузка не держит расчёты, а запросы прошлого кабинета не задерживают новый.
    var LANE = { rpc: 4, tab: 3 }, LANE_HOLD = 15000, lanes = {};
    var LANE_RPC = /\/rpc\/(rnp_|dashboard_|ozon_|cabinet_wb_nm_ids|cabinets_hub|nr_pack_rows|analytics_)/, LANE_TAB = /\/rest\/v1\/(rnp_daily_data|raw_finance_report|advertising_daily_stats)\?/;
    function laneOf(u, body) {
        var k = LANE_RPC.test(u) ? 'rpc' : LANE_TAB.test(u) ? 'tab' : ''; if (!k) return null;
        var m = /[0-9a-f]{8}-[0-9a-f-]{27}/i.exec(u.split('?')[1] || '') || /[0-9a-f]{8}-[0-9a-f-]{27}/i.exec(body || ''), key = k + (m ? m[0] : '');
        return lanes[key] || (lanes[key] = { max: LANE[k], busy: 0, line: [] });
    }
    function inLane(q, run) {
        return new Promise(function (ok, no) {
            q.line.push(function () {
                q.busy++;
                // зависший запрос держит место не дольше LANE_HOLD, остальных он не останавливает
                var open = true, free = function () { if (!open) return; open = false; clearTimeout(t); q.busy--; next(q); }, t = setTimeout(free, LANE_HOLD);
                if (t && t.unref) t.unref();
                run().then(function (v) { free(); ok(v); }, function (e) { free(); no(e); });
            });
            next(q);
        });
    }
    function next(q) { while (q.busy < q.max && q.line.length) q.line.shift()(); }
    // Готовый тяжёлый ответ живёт на устройстве KEEP и переживает обновление страницы: раньше каждое F5 заставляло базу
    // считать всё с нуля, и один человек, листающий сайт, забирал весь процессор маленькой базы (22 декабря 2026).
    // Ключ с id человека, токен не пишем. Правка таблицы или синхронизация стирает всё сразу, во всех вкладках.
    var KEEP = 300000, BOX = 'nr-heavy-v1', KEEP_RPC = /\/rpc\/(rnp_|dashboard_|ozon_|cabinets_hub|cabinet_wb_nm_ids|analytics_)/, SYNC_FN = /\/functions\/v1\/[^?]*(sync|finance|import|backfill)/;
    var boxEpoch = 0, wiping = Promise.resolve(), swept = false;
    function wipeBox() { boxEpoch++; try { if (global.caches) wiping = global.caches.delete(BOX).catch(function () {}); } catch (_) {} return wiping; }
    function headOf(h, k) { try { return (h && (typeof h.get === 'function' ? h.get(k) : h[k] || h[k.toLowerCase()])) || ''; } catch (_) { return ''; } }
    function boxKey(method, u, body, h) {
        try {
            if (!global.caches || !(method === 'POST' ? KEEP_RPC : LANE_TAB).test(u)) return '';
            var who = JSON.parse(atob(headOf(h, 'Authorization').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; if (!who) return '';
            return 'https://box.invalid/?' + encodeURIComponent([who, u, body || '', headOf(h, 'Range'), headOf(h, 'Prefer'), headOf(h, 'Accept')].join('|'));
        } catch (_) { return ''; }
    }
    function fromBox(k) {
        return wiping.then(function () { return global.caches.open(BOX); }).then(function (c) { return c.match(k); }).then(function (r) {
            if (!r || Date.now() - Number(r.headers.get('x-nr-at')) > KEEP) return null;
            return r.text().then(function (t) { return new Response(t, { status: Number(r.headers.get('x-nr-st')) || 200, headers: r.headers }); });
        }).catch(function () { return null; });
    }
    function toBox(k, r, at) {
        r.clone().text().then(function (t) {
            if (at !== boxEpoch) return;
            var h = { 'x-nr-at': String(Date.now()), 'x-nr-st': String(r.status), 'content-type': r.headers.get('content-type') || 'application/json' }, cr = r.headers.get('content-range'); if (cr) h['content-range'] = cr;
            return global.caches.open(BOX).then(function (c) {
                return c.put(k, new Response(t, { headers: h })).then(function () {
                    if (at !== boxEpoch) return c.delete(k);
                    if (swept) return; swept = true;
                    return c.keys().then(function (l) { return Promise.all(l.map(function (q) { return c.match(q).then(function (x) { if (x && Date.now() - Number(x.headers.get('x-nr-at')) > KEEP) return c.delete(q); }); })); });
                });
            });
        }).catch(function () { /* места нет: просто не запомнили */ });
    }
    dedupFetch.pause = 700;
    function dedupFetch(input, init) {
        var f = global.fetch.bind(global), method, u, body, rest, rpc;
        try {
            method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
            u = typeof input === 'string' ? input : (input && input.url) || ''; body = init && init.body;
            rest = u.indexOf('/rest/v1/') >= 0; rpc = rest && method === 'POST' && typeof body === 'string' && READ_RPC.test(u);
        } catch (_) { return f(input, init); }
        if (!rpc && !(rest && method === 'GET')) {
            var p = f(input, init);
            // Функции-чтения базы, которых нет в READ_RPC, готовые цифры не меняют; стираем только при правке таблиц и синхронизации
            if ((rest && method !== 'HEAD' && !SERVICE.test(u) && u.indexOf('/rpc/') < 0) || SYNC_FN.test(u)) { wipeBox(); p.then(wipeBox, wipeBox); }
            if ((rest && method !== 'HEAD' && !SERVICE.test(u)) || u.indexOf('/functions/v1/') >= 0) { var bump = function () { epoch++; }; p.then(bump, bump); }
            return p;
        }
        if (init && init.signal) return f(input, init);
        var key = method + '|' + u + '|' + (rpc ? body : '') + '|' + headKey(init && init.headers), hit = reads[key];
        if (hit && hit.epoch === epoch && (!hit.till || hit.till > Date.now())) return hit.pr.then(function (r) { return r.clone(); });
        var rec = { epoch: epoch, till: 0, pr: null }, drop = function () { if (reads[key] === rec) delete reads[key]; };
        var send = function () { return readTwice(f, input, init); };
        var q = laneOf(u, rpc ? body : ''), ask = function () { return q ? inLane(q, send) : send(); }, bk = boxKey(method, u, rpc ? body : '', init && init.headers), be = boxEpoch;
        rec.pr = (bk ? fromBox(bk).then(function (r) { return r || ask().then(function (x) { if (x.ok) toBox(bk, x, be); return x; }); }) : ask()).then(function (r) {
            if (!r.ok) { drop(); return r; }
            var keep = rpc ? (HEAVY_RPC.test(u) ? 8000 : 0) : 2000;
            if (!keep) { drop(); return r; }
            rec.till = Date.now() + keep; var t = setTimeout(drop, keep); if (t && t.unref) t.unref();
            return r;
        }, function (e) { drop(); throw e; });
        reads[key] = rec;
        return rec.pr.then(function (r) { return r.clone(); });
    }

    function createClient(supabaseLib, url, key) {
        installPublicConsoleMute();
        prepareAuthStorage();
        return supabaseLib.createClient(url, key, {
            global: { fetch: dedupFetch },
            auth: {
                // Ключ сессии зафиксирован, чтобы смена адреса Supabase (auth.nurcon.kg)
                // не разлогинила людей: раньше он выводился из хоста.
                storageKey: 'sb-fiukyfyhotctvfdidktx-auth-token',
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true
            }
        });
    }

    global.NrAuth = {
        isAuthTokenError: isAuthTokenError,
        isWbTokenError: isWbTokenError,
        isDebugOn: isDebugOn,
        isAppShellPath: isAppShellPath,
        installPublicConsoleMute: installPublicConsoleMute,
        clearSupabaseAuthStorage: clearSupabaseAuthStorage,
        prepareAuthStorage: prepareAuthStorage,
        recoverBrokenSession: recoverBrokenSession,
        isOAuthReturn: isOAuthReturn,
        createClient: createClient,
        markAuthBroken: markAuthBroken,
        trace: trace,
        storedSession: storedSession,
        offline: false,
        retryMs: 700,
        lastTrace: lastTrace,
        authKeyCount: authKeyCount,
        clearAuthBroken: clearAuthBroken
    };

    installPublicConsoleMute();
})(window);
