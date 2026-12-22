/** Одинаковое чтение базы уходит один раз, после любой записи читаем свежее (dedupFetch в nr-auth.js). */
const fs = require('fs'), path = require('path'), assert = require('assert');
const st = { getItem: () => null, setItem() {}, removeItem() {}, length: 0, key: () => null };
let sent = [], reply = () => new Response('[1]', { status: 200 });
const w = { location: { search: '', pathname: '/' }, localStorage: st, sessionStorage: st, addEventListener() {}, fetch: async (u, i) => { sent.push(((i && i.method) || 'GET') + ' ' + u); await new Promise((r) => setTimeout(r, 5)); return reply(u); } };
global.window = w;
eval(fs.readFileSync(path.join(__dirname, 'nr-auth.js'), 'utf8'));
let f = null;
w.setTimeout = setTimeout;
w.NrAuth.createClient({ createClient: (u, k, o) => { f = o.global.fetch; return {}; } }, 'https://x', 'k');
const B = 'https://x/rest/v1/', H = { headers: { authorization: 'a' } };
const rpc = (n, body, h) => f(B + 'rpc/' + n, Object.assign({ method: 'POST', body: JSON.stringify(body || {}) }, h || H));
const took = async (fn) => { sent = []; await fn(); return sent.length; };
const real = Date.now;
(async () => {
    assert.strictEqual(await took(async () => { const r = await Promise.all([1, 2, 3].map(() => rpc('rnp_cabinet_totals', { c: 1 }))); for (const x of r) assert.deepStrictEqual(await x.json(), [1], 'каждому свой ответ'); }), 1, 'одновременные');
    assert.strictEqual(await took(() => rpc('rnp_cabinet_totals', { c: 1 })), 0, 'сразу следом из памяти');
    assert.strictEqual(await took(() => rpc('rnp_cabinet_totals', { c: 2 })), 1, 'другой кабинет отдельно');
    assert.strictEqual(await took(() => rpc('rnp_cabinet_totals', { c: 1 }, { headers: { authorization: 'b' } })), 1, 'другой человек отдельно');
    // запись обнуляет память
    await f(B + 'rnp_articles', { method: 'PATCH', body: '{}' });
    assert.strictEqual(await took(() => rpc('rnp_cabinet_totals', { c: 1 })), 1, 'после записи свежее');
    await f('https://x/functions/v1/auto-sync', { method: 'POST', body: '{}' });
    assert.strictEqual(await took(() => rpc('rnp_cabinet_totals', { c: 1 })), 1, 'после синхронизации свежее');
    await f(B + 'user_sessions', { method: 'POST', body: '{}' });
    assert.strictEqual(await took(() => rpc('rnp_cabinet_totals', { c: 1 })), 0, 'служебная запись не мешает');
    // чтение, начатое до записи, не отдаём тому, кто спросил после неё
    assert.strictEqual(await took(async () => { const old = f(B + 'a?x=1', H); const wr = f(B + 'a', { method: 'POST', body: '{}' }); await wr; await f(B + 'a?x=1', H); await old; }), 3);
    // срок памяти
    Date.now = () => real() + 9000; assert.strictEqual(await took(() => rpc('rnp_cabinet_totals', { c: 1 })), 1, 'через 9 секунд заново'); Date.now = real;
    // пишущие функции и ошибки не склеиваем и не помним
    assert.strictEqual(await took(() => Promise.all([rpc('leak_scan'), rpc('leak_scan')])), 2, 'leak_scan пишет');
    reply = () => new Response('{}', { status: 500 });
    assert.strictEqual(await took(async () => { await rpc('dashboard_summary', { c: 5 }); await rpc('dashboard_summary', { c: 5 }); }), 4, 'ошибку не запоминаем, каждое чтение пробуем дважды');
    let n = 0; reply = () => (n++ ? new Response('[7]', { status: 200 }) : new Response('{}', { status: 500 }));
    assert.deepStrictEqual(await (await rpc('dashboard_summary', { c: 6 })).json(), [7], 'секундный сбой не виден');
    reply = () => new Response('{}', { status: 500 }); assert.strictEqual(await took(() => f(B + 'rnp_articles', { method: 'PATCH', body: '{}' })), 1, 'запись сами не повторяем');
    reply = () => new Response('{}', { status: 400 }); assert.strictEqual(await took(() => rpc('dashboard_summary', { c: 7 })), 1, 'отказ по правам не повторяем');
    console.log('nr-dedup: ok');
})().catch((e) => { console.error(e); process.exit(1); });
