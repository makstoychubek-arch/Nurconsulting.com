/** Из любого раздела можно уйти в любой другой: каждый значок верхней строки под мышью нажимается (страница не накрывает переключатель),
 *  из «Финансового отчёта» и «Плана» есть путь в «Общий», на телефоне стрелкой назад. Наведение и нажатия не пересчитывают всю страницу. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [1, 2, 3].map((i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: 1000 + i, name: 'Товар ' + i, card_title: 'Товар', category: 'Товары', is_active: true, cost_price: 10, sort_order: i })), rnp_daily_data: [],
};
const ICONS = '.tab-content.active .nrp-b,.tab-content.active .rnp-vpill .rnp-sheet-tab,.tab-content.active .rnp-pin .rnp-sheet-tab';
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let failed = 0; const t = async (n, f) => { try { await f(); console.log('ok   ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message.slice(0, 400)); } };
    try {
        for (const phone of [false, true]) {
            const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
            await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-frame')?.remove(); });
            if (!phone) {
                await page.setViewportSize({ width: 1700, height: 950 });
                const tops = () => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [e.getAttribute('aria-label') || e.title, !!x && (x === e || e.contains(x))]; }), ICONS);
                for (const [sec, sub] of [['rnp', 'rnp'], ['rnp', 'planfact'], ['rnp', 'planning'], ['rnp', 'finrep'], ['rnp', 'prices'], ['rnp', 'gtin'], ['rnp', 'orders'], ['rnp', 'seasons'], ['rnp', 'launch'], ['rnp', 'top'], ['advertising', 'ads'], ['advertising', 'promo'], ['goods-groups', 'tasks'], ['goods-groups', 'exp']])
                    await t('ПК ' + sec + '/' + sub + ': все значки сверху нажимаются', async () => {
                        await page.evaluate(([a, b]) => { showTab(a); NrNav.go(a, b); }, [sec, sub]); await page.waitForTimeout(1100);
                        const l = await tops(); assert.ok(l.length >= 2, 'значков ' + l.length); assert.deepStrictEqual(l.filter((x) => !x[1]).map((x) => x[0]), [], 'накрыты');
                    });
                await t('ПК: из отчёта нажатием в «Общий» и обратно', async () => {
                    await page.evaluate(() => { showTab('rnp'); NrNav.go('rnp', 'finrep'); }); await page.waitForSelector('#tab-rnp-finrep.active');
                    await page.click('#tab-rnp-finrep .nrp-b[aria-label="Общий"]', { timeout: 4000 }); await page.waitForSelector('#tab-rnp.active', { timeout: 4000 });
                    assert.strictEqual(await page.evaluate(() => document.documentElement.getAttribute('data-nr-tab')), 'rnp');
                });
            } else {
              await t('телефон, дашборд: колокольчик и кабинет нажимаются', async () => {
                await page.evaluate(() => showTab('dashboard')); await page.waitForTimeout(900);
                const l = await page.evaluate(() => ['nr-notify-btn', 'cabinet-picker-btn'].map((i) => { const e = document.getElementById(i); if (!e || !e.offsetParent) return i + ': нет'; const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return x && (x === e || e.contains(x)) ? 'ок' : i + ' под ' + (x && (x.id || x.className)); }));
                assert.deepStrictEqual(l, ['ок', 'ок']);
              });
              await t('телефон: из отчёта, плана и планирования стрелка возвращает в РНП', async () => {
                for (const id of ['finrep', 'planfact', 'planning']) {
                    await page.evaluate((i) => nrOpenRnp(i), id); await page.waitForSelector('#tab-rnp-' + id + '.active', { timeout: 8000 }); await page.waitForTimeout(900);
                    await page.tap('#header-back-btn', { timeout: 4000 }); await page.waitForSelector('#tab-rnp.active', { timeout: 4000 });
                }
              });
            }
        }
    } finally { await browser.close(); srv.close(); }
    if (failed) { console.log('e2e «можно вернуться»: провалено ' + failed); process.exit(1); }
    console.log('e2e «можно вернуться»: все проверки прошли');
})();
