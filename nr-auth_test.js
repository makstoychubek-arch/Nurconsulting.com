/**
 * Node smoke-test for nr-auth.js (jsdom-less: stub window/localStorage).
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const store = new Map();
const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] || null,
};
const sessionStorage = new Map();
const sessionStore = {
    getItem: (k) => (sessionStorage.has(k) ? sessionStorage.get(k) : null),
    setItem: (k, v) => { sessionStorage.set(k, String(v)); },
    removeItem: (k) => { sessionStorage.delete(k); },
};

const windowStub = {
    location: { search: '', pathname: '/' },
    localStorage: localStorage,
    sessionStorage: sessionStore,
    addEventListener: function () {},
};
global.window = windowStub;
global.localStorage = localStorage;
global.sessionStorage = sessionStore;
global.console = console;

const src = fs.readFileSync(path.join(__dirname, 'nr-auth.js'), 'utf8');
eval(src);

const NrAuth = windowStub.NrAuth;
assert.ok(NrAuth, 'NrAuth exported');

assert.strictEqual(NrAuth.isAuthTokenError({ message: 'Invalid Refresh Token' }), true);
assert.strictEqual(NrAuth.isAuthTokenError({ message: 'AuthSessionMissingError' }), true);
assert.strictEqual(NrAuth.isAuthTokenError({ message: 'network timeout' }), false);

assert.strictEqual(NrAuth.isWbTokenError('WB token not configured for this cabinet'), true);
assert.strictEqual(NrAuth.isWbTokenError('invalid_token'), true);
assert.strictEqual(NrAuth.isWbTokenError('rate limit'), false);

localStorage.setItem('sb-fiukyfyhotctvfdidktx-auth-token', '{"access_token":"dead"}');
localStorage.setItem('nr_auth_broken', '1');
NrAuth.prepareAuthStorage();
assert.strictEqual(localStorage.getItem('sb-fiukyfyhotctvfdidktx-auth-token'), null, 'broken auth storage cleared');

// Зависание входа (26 ноября 2026): флаг nr_auth_broken оставался навсегда и чистил хранилище при каждом заходе, в том числе при возврате из Google (стирал code-verifier).
localStorage.setItem('nr_auth_broken', '1');
localStorage.setItem('sb-fiukyfyhotctvfdidktx-auth-token-code-verifier', 'verifier');
windowStub.location = { search: '?code=abc123', hash: '', pathname: '/login' };
NrAuth.prepareAuthStorage();
assert.strictEqual(localStorage.getItem('sb-fiukyfyhotctvfdidktx-auth-token-code-verifier'), 'verifier', 'при возврате из Google verifier не стирается');
assert.strictEqual(localStorage.getItem('nr_auth_broken'), null, 'флаг сломанной сессии сброшен при возврате из входа');
windowStub.location = { search: '', hash: '#access_token=x&refresh_token=y', pathname: '/login' };
localStorage.setItem('nr_auth_broken', '1');
localStorage.setItem('sb-fiukyfyhotctvfdidktx-auth-token', '{"a":1}');
NrAuth.prepareAuthStorage();
assert.notStrictEqual(localStorage.getItem('sb-fiukyfyhotctvfdidktx-auth-token'), null, 'токены в адресе: хранилище не чистим');
// обычный заход с флагом: чистим один раз и флаг гасим
windowStub.location = { search: '', hash: '', pathname: '/login' };
localStorage.setItem('nr_auth_broken', '1');
NrAuth.prepareAuthStorage();
assert.strictEqual(localStorage.getItem('sb-fiukyfyhotctvfdidktx-auth-token'), null, 'сломанная сессия очищена');
assert.strictEqual(localStorage.getItem('nr_auth_broken'), null, 'флаг гасится после чистки, а не живёт вечно');
windowStub.location = { search: '', pathname: '/' };

async function runRecover() {
    const fakeClient = {
        auth: {
            async getSession() {
                return { data: { session: null }, error: { message: 'Invalid Refresh Token' } };
            },
            async signOut() { this.signedOut = true; },
        },
    };
    localStorage.setItem('sb-fiukyfyhotctvfdidktx-auth-token', '{"refresh_token":"x"}');
    const session = await NrAuth.recoverBrokenSession(fakeClient);
    assert.strictEqual(session, null);
    assert.strictEqual(fakeClient.auth.signedOut, true);
    assert.strictEqual(localStorage.getItem('sb-fiukyfyhotctvfdidktx-auth-token'), null);
    assert.strictEqual(localStorage.getItem('nr_auth_broken'), '1');
}

async function runTransient() {
    NrAuth.retryMs = 1;
    const KEY = 'sb-fiukyfyhotctvfdidktx-auth-token';
    // 1) Сессия в хранилище, getSession молча пуст, но обновление токена проходит: человека не выбрасываем.
    localStorage.setItem(KEY, '{"refresh_token":"x","expires_at":1}');
    let refreshed = 0;
    const ok = await NrAuth.recoverBrokenSession({ auth: { async getSession() { return { data: { session: null }, error: null }; }, async refreshSession() { refreshed++; return refreshed < 3 ? { data: { session: null }, error: { message: 'Failed to fetch' } } : { data: { session: { user: { id: 'u' } } }, error: null }; }, async signOut() {} } });
    assert.ok(ok && ok.user.id === 'u' && refreshed === 3, 'обновление токена повторяется при сбое сети: ' + refreshed);
    assert.ok(localStorage.getItem(KEY), 'сессия не стёрта');
    // 2) Сети нет совсем: вход не стираем, ставим offline
    const off = await NrAuth.recoverBrokenSession({ auth: { async getSession() { return { data: { session: null }, error: null }; }, async refreshSession() { return { data: { session: null }, error: { message: 'Failed to fetch' } }; }, async signOut() {} } });
    assert.strictEqual(off, null); assert.strictEqual(NrAuth.offline, true, 'нет связи: offline'); assert.ok(localStorage.getItem(KEY), 'вход сохранён');
    // 3) Сервер явно отказал: вход стирается
    let so = false;
    const dead = await NrAuth.recoverBrokenSession({ auth: { async getSession() { return { data: { session: null }, error: null }; }, async refreshSession() { return { data: { session: null }, error: { message: 'Invalid Refresh Token: Already Used' } }; }, async signOut() { so = true; } } });
    assert.strictEqual(dead, null); assert.strictEqual(NrAuth.offline, false); assert.ok(so && !localStorage.getItem(KEY), 'явный отказ стирает вход');
    // 4) Нет сохранённой сессии: один запрос, без ожидания
    let c2 = 0;
    const none = await NrAuth.recoverBrokenSession({ auth: { async getSession() { c2++; return { data: { session: null }, error: null }; } } });
    assert.strictEqual(none, null); assert.strictEqual(c2, 1, 'без сохранённой сессии один запрос'); assert.strictEqual(NrAuth.offline, false);
}

runRecover().then(runTransient).then(() => {
    assert.strictEqual(console.__nrPublicMuted, undefined, 'node/test must not mute console');

    const origLog = console.log;
    const origError = console.error;
    windowStub.document = {};
    windowStub.location.pathname = '/';
    NrAuth.installPublicConsoleMute();
    assert.strictEqual(console.__nrPublicMuted, true);
    assert.notStrictEqual(console.log, origLog);
    console.log('secret should stay hidden');
    console.error('token leak should stay hidden');
    console.log = origLog;
    console.error = origError;
    delete console.__nrPublicMuted;

    windowStub.location.pathname = '/space';
    NrAuth.installPublicConsoleMute();
    assert.strictEqual(console.__nrPublicMuted, undefined, '/space must keep console for dashboard errors');
    assert.strictEqual(NrAuth.isAppShellPath(), true);

    windowStub.location.pathname = '/ab-testing';
    assert.strictEqual(NrAuth.isAppShellPath(), true);
    windowStub.location.pathname = '/rnp';
    assert.strictEqual(NrAuth.isAppShellPath(), true);
    windowStub.location.pathname = '/goods';
    assert.strictEqual(NrAuth.isAppShellPath(), true);
    windowStub.location.pathname = '/reports';
    assert.strictEqual(NrAuth.isAppShellPath(), true);
    windowStub.location.pathname = '/';
    assert.strictEqual(NrAuth.isAppShellPath(), false);

    localStorage.setItem('nr_debug', '1');
    assert.strictEqual(NrAuth.isDebugOn(), true);
    localStorage.removeItem('nr_debug');

    origLog('nr-auth_test: ok');
}).catch((e) => {
    console.error(e);
    process.exit(1);
});
