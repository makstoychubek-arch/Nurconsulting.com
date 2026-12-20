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

    async function recoverBrokenSession(client) {
        if (!client || !client.auth) return null;
        try {
            var res = await client.auth.getSession();
            if (res.error && isAuthTokenError(res.error)) {
                try { ss().setItem('nr_auth_why', String(res.error.message || res.error.code || 'token').slice(0, 60)); } catch (_) {}
                markAuthBroken();
                try { await client.auth.signOut({ scope: 'local' }); } catch (_) {}
                clearSupabaseAuthStorage();
                return null;
            }
            if (res.data && res.data.session) {
                clearAuthBroken();
                return res.data.session;
            }
            return null;
        } catch (e) {
            if (isAuthTokenError(e)) {
                try { ss().setItem('nr_auth_why', String(e.message || 'token').slice(0, 60)); } catch (_) {}
                markAuthBroken();
                try { await client.auth.signOut({ scope: 'local' }); } catch (_) {}
                clearSupabaseAuthStorage();
            }
            return null;
        }
    }

    function createClient(supabaseLib, url, key) {
        installPublicConsoleMute();
        prepareAuthStorage();
        return supabaseLib.createClient(url, key, {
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
        lastTrace: lastTrace,
        authKeyCount: authKeyCount,
        clearAuthBroken: clearAuthBroken
    };

    installPublicConsoleMute();
})(window);
