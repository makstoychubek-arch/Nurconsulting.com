const assert = require('assert');
const S = require('./nr-snap.js');

const cols = ['id', 'cabinet_id', 'nm_id', 'date', 'orders_count'];
let rows, calls;
function fakeDb() {
    return {
        rpc(name, args) {
            calls.push(name);
            if (name === 'nr_pack_version') return Promise.resolve({ data: { n: rows.length, h: String(rows.length) + ':' + rows.map(r => r[4]).join(',') }, error: null });
            return Promise.resolve({ data: { cols, rows: rows.map(r => r.slice()), n: rows.length, h: String(rows.length) + ':' + rows.map(r => r[4]).join(',') }, error: null });
        },
    };
}
const F = [
    { op: 'eq', column: 'cabinet_id', value: 'c1' },
    { op: 'gte', column: 'date', value: '2026-10-01' },
    { op: 'lte', column: 'date', value: '2026-10-31' },
];

(async () => {
    // план: период уходит на сервер, остальное фильтруется локально; чужие столбцы/операции — отказ
    assert.deepStrictEqual(S.plan('rnp_daily_data', F, '*').key, 'rnp_daily_data|c1|2026-10-01|2026-10-31');
    assert.strictEqual(S.plan('users', F, '*'), null);
    assert.deepStrictEqual(S.plan('rnp_daily_data', F, 'id, date').proj, ['id', 'date']);
    assert.strictEqual(S.plan('rnp_daily_data', F, 'id,sum(date)'), null);
    assert.strictEqual(S.plan('rnp_daily_data', [{ op: 'gte', column: 'date', value: 'x' }], '*'), null);
    assert.strictEqual(S.plan('rnp_daily_data', F.concat([{ op: 'like', column: 'x', value: 1 }]), '*'), null);

    // 1) первая загрузка — одна упакованная выгрузка
    rows = [[1, 'c1', 100, '2026-10-01', 5], [2, 'c1', 101, '2026-10-02', 7]];
    calls = [];
    const db = fakeDb();
    let got = await S.fetchRows(db, 'rnp_daily_data', F, '*');
    assert.deepStrictEqual(calls, ['nr_pack_rows']);
    assert.deepStrictEqual(got.map(r => r.orders_count), [5, 7]);
    assert.strictEqual(got[0].nm_id, 100);

    // 2) данные не менялись — только маленькая проверка подписи, строки из кэша
    calls = [];
    got = await S.fetchRows(db, 'rnp_daily_data', F, '*');
    assert.deepStrictEqual(calls, ['nr_pack_version']);
    assert.strictEqual(got.length, 2);

    // 3) вызывающий код правит строки — кэш не портится
    got[0].orders_count = 999;
    calls = [];
    got = await S.fetchRows(db, 'rnp_daily_data', F, '*');
    assert.strictEqual(got[0].orders_count, 5);

    // 4) данные поменялись — качаем свежую выгрузку
    rows[0][4] = 6;
    calls = [];
    got = await S.fetchRows(db, 'rnp_daily_data', F, '*');
    assert.deepStrictEqual(calls, ['nr_pack_version', 'nr_pack_rows']);
    assert.strictEqual(got[0].orders_count, 6);

    // 5) запрос по одному артикулу берёт кэш кабинета и фильтрует локально
    calls = [];
    got = await S.fetchRows(db, 'rnp_daily_data', F.concat([{ op: 'eq', column: 'nm_id', value: 101 }]), '*');
    assert.deepStrictEqual(got.map(r => r.id), [2]);

    // 5b) проекция колонок
    got = await S.fetchRows(db, 'rnp_daily_data', F, 'nm_id,orders_count');
    assert.deepStrictEqual(Object.keys(got[0]), ['nm_id', 'orders_count']);

    // 6) по одному артикулу без кэша кабинета выгрузку не запускаем
    S._reset();
    calls = [];
    assert.strictEqual(await S.fetchRows(db, 'rnp_daily_data', F.concat([{ op: 'eq', column: 'nm_id', value: 101 }]), '*'), null);
    assert.deepStrictEqual(calls, []);

    // 7) сервер ответил ошибкой — null, дальше старый путь; «нет функции» отключает механизм
    S._reset();
    const bad = { rpc: () => Promise.resolve({ data: null, error: { message: 'Could not find the function public.nr_pack_rows' } }) };
    assert.strictEqual(await S.fetchRows(bad, 'rnp_daily_data', F, '*'), null);
    calls = [];
    assert.strictEqual(await S.fetchRows(db, 'rnp_daily_data', F, '*'), null);
    assert.deepStrictEqual(calls, []);

    // 8) ответ базы обрезан на 1000 строк: all() дочитывает до конца в порядке cols, ошибка любой страницы это ошибка всего
    const big = Array.from({ length: 4321 }, (_, i) => ({ id: i })), seen = [];
    const mk = (n, bad) => () => { const q = { order: (c) => { seen.push(c); return q; }, range: (f, t) => Promise.resolve(bad === f ? { error: { message: 'x' } } : { data: big.slice(0, n).slice(f, Math.min(t, f + 999) + 1), error: null }) }; return q; };
    for (const n of [0, 5, 999, 1000, 1001, 4000, 4321]) assert.deepStrictEqual((await S.all(mk(n))).data.map((x) => x.id), big.slice(0, n).map((x) => x.id), 'строк ' + n);
    assert.strictEqual((await S.all(mk(4321, 2000))).data, null);
    seen.length = 0; await S.all(mk(3), ['d', 'nm_id']); assert.deepStrictEqual(seen, ['d', 'nm_id']);

    // 9) период кусками по 14 дней: без дыр и повторов, ошибка куска это ошибка всего
    const wins = [], byD = (bad) => (a, b) => { wins.push(a + '..' + b); const q = { order: () => q, range: () => Promise.resolve(bad === a ? { error: { message: 'x' } } : { data: [a, b], error: null }) }; return q; };
    assert.deepStrictEqual((await S.byDays(byD(), '2026-10-21', '2026-12-21', ['d'])).data.length, 10);
    assert.deepStrictEqual(wins, ['2026-10-21..2026-11-03', '2026-11-04..2026-11-17', '2026-11-18..2026-12-01', '2026-12-02..2026-12-15', '2026-12-16..2026-12-21']);
    wins.length = 0; await S.byDays(byD(), '2026-12-21', '2026-12-21', ['d']); assert.deepStrictEqual(wins, ['2026-12-21..2026-12-21']);
    assert.ok((await S.byDays(byD('2026-12-15'), '2026-12-01', '2026-12-28', ['d'])).error);

    console.log('nr-snap_test: ok');
})().catch(e => { console.error(e); process.exit(1); });

// Длинный список номеров (сотни кампаний) в одном адресе база отклоняет: fetchAllRows читает частями и ничего не теряет.
(async () => {
    const html = require('fs').readFileSync(__dirname + '/dashboard.html', 'utf8');
    const src = html.slice(html.indexOf('async function fetchAllRows('), html.indexOf("let currentUserEmail = ''"));
    const sizes = []; let bad = -1;
    const q = () => { const o = { order: () => o, range: (a) => { o.a = a; return o; }, gte: (c, v) => { o.g = v; return o; }, in: (c, v) => { o.v = v; sizes.push(v.length); return o; }, then: (ok) => ok(o.v.includes(bad) ? { data: null, error: { message: 'сбой' } } : { data: o.g === 'd' ? o.v.map((id) => ({ id })) : [], error: null }) }; return o; };
    const f = new Function('supabase', 'window', 'PAGE_ORDER', 'console', src + '; return fetchAllRows;')({ from: () => ({ select: q }) }, {}, {}, { error() {} });
    const ids = Array.from({ length: 731 }, (_, i) => i), F = [{ op: 'in', column: 'campaign_id', value: ids }, { op: 'gte', column: 'date', value: 'd' }];
    const got = await f('adv_daily_stats', F);
    assert.deepStrictEqual(got.map((r) => r.id), ids); assert.ok(Math.max(...sizes) <= 200 && !got.failed);
    bad = 450; assert.strictEqual((await f('adv_daily_stats', F)).failed, true, 'сбой части это сбой всей выгрузки');
    console.log('ok   длинный список номеров читается частями');
})().catch((e) => { console.error(e); process.exit(1); });
