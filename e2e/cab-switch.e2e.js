/**
 * Смена кабинета на открытой странице: данных прежнего кабинета на экране нет, новые появились сами.
 * Прежний кабинет отвечает медленно (1,2 с), новый быстро: опоздавший ответ не должен вернуться на экран.
 * Запуск: node e2e/cab-switch.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB: A } = require('./harness.js');
const B = 'bbbbbbbb-1111-4222-8333-444444444444';
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const make = (c, L, k, base) => {
    const nms = [base + 1, base + 2];
    return {
        rnp_articles: nms.map((nm, i) => ({ id: L + i, cabinet_id: c, nm_id: nm, name: L + ' пижама ' + i, card_title: L + ' пижама', category: L, is_active: true, cost_price: 500, sort_order: i })),
        rnp_daily_data: nms.flatMap((nm) => Array.from({ length: 40 }, (_, d) => ({ id: nm * 100 + d, cabinet_id: c, nm_id: nm, date: day(d), orders_count: 10 * k, funnel_orders: 10 * k, orders_sum: 50000, sales_count: 6, sales_sum: 30000 }))),
        top_sales: nms.map((nm) => ({ nm_id: nm, name: L + ' топ', n: 5 * k, r: 0, s: 100, p: 1 })),
        gtin_codes: [{ cabinet_id: c, gtin: '0466000000000' + k, brand: L, name: L + ' пижама', variant: 'ч' }],
        giveaway_sets: [{ id: 'g' + k, cabinet_id: c, name: L + ' раздача', articles: [], schedule: { blocks: [] }, settings: {}, created_at: '2026-12-01T00:00:00Z' }],
        cabinets: [{ id: c, name: L + ' кабинет', wb_token_set: true, created_at: '2026-01-01T00:00:00Z' }],
        review_reply_log: [{ feedback_id: 'f' + k, rating: 5, review_text: L + ' отзыв', reply_text: '', status: 'new', created_at: day(1) + 'T00:00:00Z' }],
        raw_finance_report: [{ rrd_id: k, rr_dt: day(2), supplier_oper_name: 'Штраф', bonus_type_name: L + ' штраф', penalty: 100 }],
        task_columns: [{ id: 'c' + k, cabinet_id: c, title: L + ' новые', pos: 1 }],
        ab_tests: [{ id: 'ab' + k, cabinet_id: c, nm_id: String(base + 1), product_name: L + ' тест', marketplace: 'wb', status: 'active', created_at: day(1) + 'T00:00:00Z' }],
    };
};
const DATA = { [A]: make(A, 'АЛЬФА', 1, 1000), [B]: make(B, 'БЕТА', 3, 2000) };
const PAGES = [['rnp', ''], ['rnp', 'prices'], ['rnp', 'seasons'], ['rnp', 'top'], ['rnp', 'gtin'], ['rnp', 'planning'], ['rnp', 'planfact'], ['advertising', 'give'], ['ab-testing', ''], ['goods-groups', 'tasks'], ['analytics', 'abc'], ['settings', ''], ['phone-fines', ''], ['phone-reviews', '']];
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        await Promise.all([false, true].map(async (phone) => {
            const tag = phone ? 'телефон: ' : 'ПК: ';
            const { page, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
                phone, userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) },
                tables: {
                    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
                    cabinets: [{ id: A, name: 'Первый', wb_token_set: true, user_id: ADMIN_ID }, { id: B, name: 'Второй', wb_token_set: true, user_id: ADMIN_ID }],
                },
            });
            await page.route(/\/rest\/v1\//, async (r) => {
                const url = new URL(r.request().url()), t = url.pathname.split('/').pop();
                const hay = decodeURIComponent(url.href) + (r.request().postData() || ''), c = hay.includes(B) ? B : hay.includes(A) ? A : null;
                if (!c || t === 'spaces') return r.fallback();
                await new Promise((ok) => setTimeout(ok, c === A ? 1200 : 40));
                if (r.request().method() !== 'GET' && !/\/rpc\//.test(url.pathname)) return r.fulfill({ status: 204, body: '' }).catch(() => {});
                const rows = /\/rpc\/(?!top_sales)/.test(url.pathname) || Number(url.searchParams.get('offset') || 0) ? [] : (DATA[c][t] || []);
                return r.fulfill({ json: /pgrst.object/.test(r.request().headers().accept || '') ? (rows[0] || null) : rows }).catch(() => {});
            });
            await page.reload(); await page.waitForFunction(() => typeof showTab === 'function' && window.NrNav && document.getElementById('cabinet-select-header')?.options.length > 1);
            await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); localStorage.setItem('nr_season_cur', JSON.stringify({ s: 'Всесезонные', at: ['Зима', 'Весна', 'Лето', 'Осень'][Math.floor((new Date().getMonth() + 1) % 12 / 3)] })); });
            for (const [tab, sub] of PAGES) {
                const name = tag + tab + (sub ? '/' + sub : '');
                await page.evaluate((a) => selectCabinet(a), A); await page.waitForTimeout(100);
                await page.evaluate(([t, s]) => { if (s) NrNav.go(t, s); else showTab(t); }, [tab, sub]);
                await page.waitForTimeout(500);
                await page.evaluate((b) => selectCabinet(b), B);
                await page.evaluate(() => { window.__txt = () => { const p = document.querySelector('.tab-content.active'); return p.innerText + ' ' + [...p.querySelectorAll('[title],[aria-label],[alt]')].filter((e) => e.getClientRects().length).map((e) => (e.title || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.alt || '')).join(' '); }; }); // группы в полосе без надписей: имя в подсказке
                const text = () => page.evaluate(() => __txt());
                await page.waitForFunction(() => /БЕТА/.test(__txt()), null, { timeout: 12000 }).catch(async () => { throw new Error(name + ': данные нового кабинета не появились: ' + (await text()).slice(0, 200)); });
                await page.waitForTimeout(1400); // опоздавшие ответы прежнего кабинета
                const t = await text(); assert.ok(!/АЛЬФА/.test(t), name + ': на экране данные прежнего кабинета: ' + (t.match(/.{0,40}АЛЬФА.{0,40}/) || [])[0]);
                assert.ok(/БЕТА/.test(t), name + ': данные нового кабинета пропали');
            }
            assert.deepStrictEqual(errors.filter((e) => !/ipapi/.test(String(e))), [], tag + 'ошибок нет');
            console.log('ok   ' + tag + 'смена кабинета на ' + PAGES.length + ' страницах: чужих данных нет');
        }));
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
