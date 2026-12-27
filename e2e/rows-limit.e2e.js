/**
 * База отдаёт не больше 1000 строк за запрос. Остатки дашборда и разбивка расходов РНП читают все страницы;
 * «Акции» при смене кабинета во время загрузки загружают новый кабинет.
 * Запуск: node e2e/rows-limit.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 3 * 3600e3 - n * 864e5).toISOString().slice(0, 10), nms = Array.from({ length: 60 }, (_, i) => 1001 + i);
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({ success: true, data: { cards: [] }, cards: [] }) },
            tables: {
                spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
                cabinets: [{ id: CAB, name: 'К', wb_token_set: true, user_id: ADMIN_ID }],
                rnp_articles: nms.map((nm, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, name: 'Пижама ' + i, category: 'Пижамы', is_active: true, cost_price: 500, sort_order: i })),
                rnp_daily_data: nms.flatMap((nm) => Array.from({ length: 28 }, (_, d) => ({ id: nm * 100 + d, cabinet_id: CAB, nm_id: nm, date: day(d + 1), orders_count: 1, orders_sum: 5000, sales_count: 1, sales_sum: 5000 }))),
            },
        });
        // настоящий сервер: страница по offset/limit, но не больше 1000 строк
        const cut = (rows, asked) => (r) => { const u = new URL(r.request().url()), f = +(u.searchParams.get('offset') || 0), n = Math.min(1000, +(u.searchParams.get('limit') || 1e9)); asked.push(f); return r.fulfill({ json: rows.slice(f, f + n), headers: { 'content-range': '0-0/*' } }); };
        const a1 = [], a2 = [];
        await page.route(/\/rest\/v1\/wb_stocks\?/, cut(Array.from({ length: 2778 }, (_, i) => ({ id: i, nm_id: 1001, quantity: 1, stock_scheme: 'fbo', warehouse_name: 'Склад', tech_size: 'S' })), a1));
const spans = [], nmCalls = []; void a2;
        await page.route(/\/rpc\/rnp_fin_by_nm/, (r) => {
            const b = JSON.parse(r.request().postData() || '{}'); spans.push([b.p_from, b.p_to]);
            const rows = Array.from({ length: 90 }, (_, d) => day(90 - d)).filter((d) => d >= b.p_from && d <= b.p_to).flatMap((d) => nms.map((nm) => ({ d, nm_id: nm, acquiring: 10, compensation: 0, comm_base: 100, comm_true: 20, acceptance: 0 })));
            return cut(rows, a2)(r);
        });
        await page.route(/\/rpc\/cabinet_wb_nm_ids/, (r) => { nmCalls.push(1); return r.fulfill({ json: nms }); });
        await page.evaluate(() => localStorage.clear()); await page.evaluate(() => NrNav.go('dashboard')); await page.evaluate(() => document.dispatchEvent(new CustomEvent('cabinet-changed', { detail: {} })));
        const total = await page.waitForFunction((k) => { const m = Object.keys(localStorage).map((x) => { try { const o = JSON.parse(localStorage.getItem(x)); return o && o.stock && o.stock.fbo; } catch (e) { return 0; } }).filter(Boolean); return m[0]; }, 0, { timeout: 12000 }).then((h) => h.jsonValue());
        assert.strictEqual(total, 2778, 'остатки дашборда считают все строки'); console.log('ok   дашборд: остатки по всем 2778 строкам, а не по первой тысяче');

        await page.evaluate(() => NrMp.set('wb')); await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('nr_rnp_arts_next_')).forEach((k) => localStorage.removeItem(k)));
        await page.reload(); await page.waitForFunction(() => window.NrNav && window.RNP && typeof showTab === 'function'); await page.evaluate(() => showTab('rnp'));
        const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5 + 1;
        const total28 = () => [...new Set(spans.map(String))].map((x) => x.split(',')).reduce((n, w) => n + days(w[0], w[1]), 0);
        for (let i = 0; i < 60 && total28() < 28; i++) await page.waitForTimeout(200);
        assert.ok(total28() >= 28 && spans.every((w) => days(w[0], w[1]) <= 14), 'период прочитан целиком, кусками по 14 дней: ' + JSON.stringify(spans));
        assert.ok(a2.every((f) => f === 0), 'лишних страниц нет: ' + a2); console.log('ok   РНП: эквайринг и комиссия по артикулам за весь период, без лишних пересчётов в базе');

        const rowSum = (n) => page.evaluate((n) => { const r = [...document.querySelectorAll('#tab-rnp table tr')].find((x) => ((x.children[0] || {}).innerText || '').trim() === n); return r ? Number(r.querySelector('td:last-child').innerText.replace(/[^\d-]/g, '')) : null; }, n);
        for (let i = 0; i < 40 && !(await rowSum('Продажи − возврат')); i++) await page.waitForTimeout(200);
        // неполная сумма не мелькает: дозагрузка воронки раньше стирала финотчёт у части строк
        const seen = new Set(); for (let i = 0; i < 15; i++) { seen.add(await rowSum('Продажи − возврат')); await page.waitForTimeout(80); }
        assert.strictEqual(seen.size, 1, 'сумма не меняется после появления: ' + [...seen]);
        const gross = await rowSum('Сумма Продаж'), net = await rowSum('Продажи − возврат');
        assert.ok(gross > 0 && net === gross / 50, 'продажи минус возвраты: ' + net + ' при продажах ' + gross); console.log('ok   РНП: «Продажи − возврат» по финотчёту (' + net + ')');

        for (let i = 0; i < 50 && !nmCalls.length; i++) await page.waitForTimeout(200);
        const once = nmCalls.length; await page.waitForTimeout(500); await page.reload(); await page.waitForFunction(() => window.RNP && typeof showTab === 'function'); await page.evaluate(() => showTab('rnp')); await page.waitForTimeout(6000);
        assert.strictEqual(once, 1, 'первый заход ищет новые артикулы'); assert.strictEqual(nmCalls.length, 1, 'повторный заход не перечитывает все заказы кабинета'); console.log('ok   РНП: все заказы кабинета перечитываются раз в 6 часов, а не на каждом заходе');

        const promo = await page.evaluate(async () => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms)), host = document.createElement('div'); document.body.appendChild(host);
            const db = { functions: { invoke: async (n, o) => { const c = o.body.cabinet_id; await wait(c === 'А' ? 500 : 50); if (c === 'А') throw new Error('сеть'); return { data: { auto: [], promos: [{ id: 1, name: 'Акция Б', start: '2026-12-20', end: '2026-12-30', items: [{ nm_id: 5, price: 1000, plan_price: 900 }] }] } }; } },
                from: () => { const q = {}; ['select', 'eq', 'gte', 'lte', 'order', 'range', 'maybeSingle'].forEach((m) => { q[m] = () => q; }); q.then = (ok, no) => Promise.resolve({ data: [], error: null }).then(ok, no); return q; } };
            window.NrPromo.show({ host, supabase: db, cabinetId: 'А' }); await wait(50); window.NrPromo.show({ host, supabase: db, cabinetId: 'Б' }); await wait(900);
            host.querySelector('[data-f="all"]') && host.querySelector('[data-f="all"]').click(); return host.innerText;
        });
        assert.ok(/Акция Б/.test(promo) && !/Не получилось/.test(promo), 'акции нового кабинета: ' + promo.slice(0, 200)); console.log('ok   «Акции»: смена кабинета во время загрузки');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
