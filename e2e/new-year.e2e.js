/**
 * Граница года: сайт открыт 1 и 4 января 2027. Периоды календаря, недели финансового отчёта (режутся на стыке года) и ошибки консоли.
 * Запуск: node e2e/new-year.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const real = Date.now.bind(Date);
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        for (const [at, month, year] of [['2027-01-01T05:00:00Z', ['2026-12-01', '2026-12-31'], ['2026-01-01', '2026-12-31']], ['2027-01-04T05:00:00Z', ['2027-01-01', '2027-01-03'], ['2027-01-01', '2027-01-03']]]) {
            const shift = Date.parse(at) - real(); Date.now = () => real() + shift; // сессия заглушки тоже живёт в этом дне
            const { page, errors, ctx } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
                userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) },
                initScript: `(() => { const R = Date, n = () => R.now() + ${shift}; window.Date = new Proxy(R, { construct: (t, a) => (a.length ? new R(...a) : new R(n())), apply: () => new R(n()).toString(), get: (t, k) => (k === 'now' ? n : t[k]) }); })()`,
                tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }], cabinets: [{ id: CAB, name: 'A', wb_token_set: true, user_id: ADMIN_ID }],
                    rnp_articles: [{ id: 'a', cabinet_id: CAB, nm_id: 1001, name: 'a', category: 'К', is_active: true, cost_price: 100, sort_order: 0 }], fin_weeks: [], fin_expenses: [], dash_fin_daily: [], fin_sales_daily: [] },
            });
            await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); NrMp.set('wb'); });
            const pick = (m) => page.evaluate((k) => { setQuickPicker(0, k); return [activeDateFrom, activeDateTo]; }, m);
            assert.deepStrictEqual(await pick('month'), month, at + ': «Текущий месяц»');
            assert.deepStrictEqual(await pick('year'), year, at + ': «С начала года»');
            // Без своего периода РНП и реклама открываются на месяце последнего готового дня: 1 января это весь декабрь, а не один день
            for (const [sec, sub] of [['rnp', 'rnp'], ['advertising', 'ads']]) {
                await page.evaluate(([a, b]) => { localStorage.removeItem('nr_date_range_by_tab_v1'); localStorage.removeItem('nr_date_range'); NrNav.go(a, b); }, [sec, sub]);
                const f14 = new Date(Date.parse(month[1] + 'T00:00:00Z') - 13 * 864e5).toISOString().slice(0, 10), want = sec === 'advertising' && f14 < month[0] ? [f14, month[1]] : month; // реклама: не меньше 14 дней
                await page.waitForFunction((m) => activeDateFrom === m[0] && activeDateTo === m[1], want, { timeout: 5000 }).catch(async () => assert.fail(at + ' ' + sec + ': период ' + await page.evaluate(() => activeDateFrom + '…' + activeDateTo)));
            }
            await page.evaluate(() => NrNav.go('rnp', 'finrep'));
            await page.waitForFunction(() => /01\.01–03\.01/.test((document.getElementById('tab-rnp-finrep') || {}).innerText || ''), null, { timeout: 10000 });
            assert.deepStrictEqual(errors, [], 'в консоли нет ошибок');
            await ctx.close(); console.log('ok   ' + at.slice(0, 10) + ': периоды и недели отчёта верные');
        }
    } finally { Date.now = real; await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
