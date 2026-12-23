/**
 * Сохранение не прошло (база занята, связь прервалась): человек это видит, прежнее значение возвращается, английского текста нет.
 * Запуск: node e2e/save-fail.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) },
            tables: {
                spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
                cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }],
                rnp_articles: [{ id: 'a1', cabinet_id: CAB, nm_id: 1001, name: 'пижама', category: 'К', is_active: true, cost_price: 1000, sort_order: 0 }],
                rnp_daily_data: Array.from({ length: 14 }, (_, d) => ({ id: d + 1, cabinet_id: CAB, nm_id: 1001, date: day(d), orders_count: 10, orders_sum: 50000, sales_count: 6, sales_sum: 30000 })),
                giveaway_sets: [{ id: 'g1', cabinet_id: CAB, name: 'Пижамы', articles: [], schedule: { blocks: [] }, settings: {}, created_at: '2026-12-01T00:00:00Z' }],
            },
        });
        await page.route(/\/rest\/v1\//, (r) => (/PATCH|DELETE/.test(r.request().method()) || (r.request().method() === 'POST' && !/\/rpc\//.test(r.request().url()))
            ? r.fulfill({ status: 500, json: { code: '57014', message: 'canceling statement due to statement timeout' } }) : r.fallback()));
        await page.evaluate(() => document.getElementById('nr-splash')?.remove());
        const toasts = () => page.evaluate(() => [...document.querySelectorAll('.nru-toast')].map((t) => t.innerText).join(' / '));
        const seen = async (re, what) => {
            await page.waitForFunction((s) => [...document.querySelectorAll('.nru-toast')].some((t) => new RegExp(s).test(t.innerText)), re.source, { timeout: 8000 }).catch(async () => { throw new Error(what + ': человек не узнал о сбое, видно «' + await toasts() + '»'); });
            const t = await toasts(); assert.ok(!/[A-Za-z]{4,} [A-Za-z]{2,}/.test(t), what + ': английский текст: ' + t);
            await page.evaluate(() => document.querySelectorAll('.nru-toast').forEach((x) => x.remove()));
        };
        await page.evaluate(() => NrUi.alert('Не удалось записать: canceling statement due to statement timeout')); await seen(/Не удалось записать/, 'общий тост');
        await page.evaluate(() => NrUi.toast('error', 'Не удалось обновить', 'timeout')); assert.ok(!/обновить/.test(await toasts()), 'сбой фонового чтения по-прежнему скрыт');

        await page.evaluate(() => showTab('rnp')); await page.waitForSelector('#tab-rnp .rnp-sheet-table', { timeout: 20000 });
        // «15 000» и «1,5» в клетке плана: раньше в базу уходило 15 и 1
        const plan = async (v) => { const rq = page.waitForRequest((q) => /rnp_plans/.test(q.url()) && q.method() === 'POST'); await page.evaluate(([d, x]) => RNP.savePlan(1001, 'plan_orders', d, x), [day(1), v]); return [].concat(JSON.parse((await rq).postData()))[0]; };
        const n = async (v) => Object.values(await plan(v)).filter((x) => typeof x === 'number' && x !== 1001)[0];
        assert.strictEqual(await n('15 000'), 15000, 'план с пробелом'); assert.strictEqual(await n('1\u00a0200,5'), 1200.5, 'план с запятой');
        await page.evaluate(() => document.querySelectorAll('.nru-toast').forEach((x) => x.remove()));
        await page.evaluate((d) => RNP.savePlan(1001, 'plan_orders', d, '77'), day(1)); await seen(/План не записан/, 'план в РНП');

        await page.evaluate(() => NrNav.go('advertising', 'give')); await page.click('.gs-card[data-open="g1"]');
        await page.evaluate(() => { const b = document.createElement('button'); b.setAttribute('data-act', 'del'); document.querySelector('.gs-card, [class^="gs-"]').parentElement.appendChild(b); b.click(); });
        await seen(/Раздача не удалена/, 'удаление раздачи');
        assert.strictEqual(await page.locator('.gs-card[data-open="g1"]').count(), 1, 'раздача вернулась на место');
        console.log('ok   сорванное сохранение видно, прежнее возвращается');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
