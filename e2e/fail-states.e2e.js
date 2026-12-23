/**
 * База не отвечает: страницы пишут «Не удалось загрузить» и дают «Повторить», а не «данных нет» и не вечные плашки.
 * После «Повторить» всё на месте; секундный сбой человек не видит вовсе.
 * Запуск: node e2e/fail-states.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [1001, 1002].map((nm, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, seller_article: 'пижама' + nm, name: 'пижама' + nm, category: 'К', is_active: true, cost_price: 1000, sort_order: i })),
    rnp_daily_data: [1001, 1002].flatMap((nm) => Array.from({ length: 14 }, (_, d) => ({ id: nm * 100 + d, cabinet_id: CAB, nm_id: nm, date: day(d), orders_count: 10, orders_sum: 50000, sales_count: 6, sales_sum: 30000 }))),
    gtin_codes: [{ cabinet_id: CAB, gtin: '04660000000001', brand: 'Z', name: 'Пижама', variant: 'чёрный' }],
    giveaway_sets: [{ id: 'g1', cabinet_id: CAB, name: 'Пижамы', articles: [], schedule: { blocks: [] }, settings: {}, created_at: '2026-12-01T00:00:00Z' }],
};
// страница, где искать сообщение, что появляется после повтора, чего не должно быть при сбое
const PAGES = [
    ['rnp', '', '#tab-rnp', '#tab-rnp .rnp-sheet-table', /Нет активных артикулов/],
    ['rnp', 'prices', '#rnp-prices-pane', '#rnp-prices-pane [data-nm]', /пока нет артикулов/],
    ['rnp', 'seasons', '#rnp-seasons-pane', '#rnp-seasons-pane .ss-card:not(.ss-sk), #rnp-seasons-pane .ss-empty', /пока нет моделей/],
    ['rnp', 'gtin', '#tab-rnp', '.mk-it[data-i] .mk-nm', /пока не загружены/],
    ['rnp', 'planfact', '#tab-rnp-planfact', '#rnp-pfp-host:not(.nr-failed) .pf-scroll', /нет данных/i],
    ['advertising', 'give', '#tab-advertising', '.gs-card[data-open="g1"]', /Раздач пока нет/],
    ['advertising', 'ads', '#tab-advertising', '.adp2-empty', /Кампаний по выбранному/],
];
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        await Promise.all([false, true].map(async (phone) => {
            const tag = phone ? 'телефон: ' : 'ПК: ';
            const { page, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
            let down = true;
            await page.route(/\/rest\/v1\//, (r) => (!down || /\/(spaces|cabinets)\?|is_super_admin|is_staff|has_paid|viewer_cab/.test(r.request().url()) ? r.fallback() : r.fulfill({ status: 500, json: { code: '57014', message: 'canceling statement due to statement timeout' } })));
            // Пустое устройство и база не отвечает: чистим память сайта (вход остаётся) и открываем заново
            const fresh = async () => {
                down = true;
                await page.evaluate(async () => {
                    Object.keys(localStorage).filter((k) => !/^sb-|^nr_welcome|^nr_date_range/.test(k)).forEach((k) => localStorage.removeItem(k));
                    if (window.caches) for (const k of await caches.keys()) await caches.delete(k); // готовые ответы базы (nr-auth.js, BOX)
                    for (const d of (indexedDB.databases ? await indexedDB.databases() : [])) indexedDB.deleteDatabase(d.name);
                });
                await page.reload(); await page.waitForFunction(() => typeof showTab === 'function' && window.NrNav);
                await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); });
            };
            await fresh();
            const h0 = await page.locator('#nr-ob').evaluate((e) => e.offsetHeight);
            await page.waitForSelector('#nr-ob.nr-failed > .nr-fail', { timeout: 20000 });
            assert.strictEqual(await page.locator('#nr-ob').evaluate((e) => e.offsetHeight), h0, tag + 'высота блока та же');
            down = false; await page.click('#nr-ob [data-nr-retry]');
            await page.waitForFunction(() => !document.querySelector('#nr-ob.nr-failed') && !document.querySelector('#nr-ob.nrob-loading'), null, { timeout: 10000 });
            for (const [tab, sub, root, ok, lie] of PAGES) {
                await fresh();
                await page.evaluate(([t, s]) => { if (s) NrNav.go(t, s); else showTab(t); }, [tab, sub]);
                await page.waitForSelector(root + ' .nr-fail:visible', { timeout: 25000 });
                if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + (phone ? '-ph-' : '-pc-') + tab + '-' + sub + '.png' });
                assert.ok(!lie.test(await page.locator(root).innerText()), tag + tab + ' ' + sub + ': сбой выдан за «данных нет»');
                const btn = await page.evaluate((r) => { const b = [...document.querySelectorAll(r + ' .nr-fail [data-nr-retry]')].find((x) => x.offsetParent); return !!b; }, root); assert.ok(btn, tag + tab + ': у сбоя есть «Повторить»');
                // нажимаем сразу; если сайт успел повторить сам (через 6 секунд), кнопки уже нет, и это тоже верно
                down = false; await page.evaluate((r) => [...document.querySelectorAll(r + ' .nr-fail [data-nr-retry]')].find((x) => x.offsetParent)?.click(), root);
                await page.waitForSelector(ok, { timeout: 20000 });
            }
            if (phone) for (const [t, id] of [['phone-fines', '#pp-fines'], ['phone-reviews', '#pp-reviews']]) {
                await fresh();
                await page.evaluate((x) => showTab(x), t); await page.waitForSelector(id + ' .nr-fail', { timeout: 15000 });
                down = false; await page.click(id + ' [data-nr-retry]'); await page.waitForFunction((x) => !document.querySelector(x + ' .nr-fail') && !document.querySelector(x + ' .pp-sk'), id, { timeout: 10000 });
            }
            assert.deepStrictEqual(errors.filter((e) => !/ipapi/.test(String(e))), [], tag + 'ошибок нет');
            console.log('ok   ' + tag + 'сбой честно назван, «Повторить» возвращает данные');
        }));
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
