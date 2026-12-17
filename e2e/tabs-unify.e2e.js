/**
 * Единые вкладки-таблетки у Продвижения, Логистики и РНП: стоят в первом кадре (статичная разметка),
 * у выбранной подпись, нажатие открывает подраздел, на 390 страница не уезжает вбок, старые полоски скрыты.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let failed = 0;
    const t = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } };
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1500, height: 900 });
        for (const [tab, bar, count] of [['advertising', 'advertising', 4], ['goods-groups', 'goods-groups', 6], ['rnp', 'rnp', 5]]) {
            await t('«' + tab + '»: таблетка стоит, выбранная с подписью', async () => {
                await page.evaluate((x) => showTab(x), tab);
                await page.waitForTimeout(700);
                const r = await page.evaluate((b) => {
                    const el = document.querySelector('.nrp-bar[data-nrp-bar="' + b + '"]');
                    const vis = [...el.querySelectorAll('.nrp-b')].filter((x) => x.offsetParent);
                    const on = el.querySelector('.nrp-b.on');
                    const old = ['#nr-ads-tabs', '#rnp-views', '.gg-views'].map((s) => document.querySelector(s)).filter((x) => x && x.offsetParent).length;
                    return { shown: !!el.offsetParent, n: vis.length, on: on ? on.querySelector('span').offsetWidth > 0 : false, old };
                }, bar);
                assert.ok(r.shown, 'таблетки нет на экране');
                assert.strictEqual(r.n, count, 'кнопок ' + r.n);
                assert.ok(r.on, 'у выбранной нет подписи');
                assert.strictEqual(r.old, 0, 'старая полоска видна');
            });
        }
        await t('нажатие «Замороженные» открывает подраздел и подсвечивается', async () => {
            await page.evaluate(() => showTab('goods-groups'));
            await page.waitForTimeout(500);
            await page.click('.nrp-bar[data-nrp-bar="goods-groups"] [data-nrp="goods-groups:frozen"]');
            await page.waitForTimeout(500);
            const r = await page.evaluate(() => ({ on: document.querySelector('.nrp-bar[data-nrp-bar="goods-groups"] .nrp-b.on').getAttribute('data-nrp'), frozen: !!document.querySelector('#gg-view-frozen-btn.is-on') }));
            assert.deepStrictEqual(r, { on: 'goods-groups:frozen', frozen: true });
        });
        await t('на 390 страница не уезжает вбок', async () => {
            await page.setViewportSize({ width: 390, height: 800 });
            for (const tab of ['advertising', 'goods-groups', 'rnp']) {
                await page.evaluate((x) => showTab(x), tab); await page.waitForTimeout(400);
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tab + ' уезжает вбок');
            }
        });
        await t('нет ошибок в консоли', async () => assert.deepStrictEqual(errs, []));
    } finally { await browser.close(); srv.close(); }
    if (failed) { console.log('e2e вкладок: провалено ' + failed); process.exit(1); }
    console.log('e2e вкладок: все проверки прошли');
})();
