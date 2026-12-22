/** Название страницы «Раздел – Подраздел»: меняется при выборе значка на всех вкладках, не мелькает, после F5 стоит сразу. Запуск: node e2e/page-title.e2e.js (RP_PHONE=1 телефон). */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const phone = !!process.env.RP_PHONE, NM = 1001;
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a0', cabinet_id: CAB, nm_id: NM, seller_article: 'x', name: 'x', category: 'К1', is_active: true, cost_price: 1300, sort_order: 0 }], rnp_daily_data: [], wb_stocks: [],
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    const bad = [];
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        const see = async (want, act, arg) => {
            await page.evaluate(act, arg); await page.waitForTimeout(500);
            const r = await page.evaluate(() => { const t = document.getElementById('page-title'); return { s: t.textContent.trim(), cut: t.offsetWidth > 0 && t.scrollWidth > t.clientWidth + 1 }; });
            if (r.s !== want || r.cut) bad.push('ждали «' + want + '», стоит «' + r.s + '»' + (r.cut ? ' (обрезано)' : ''));
        };
        const tab = (t) => showTab(t), click = (s) => document.querySelector(s).click();
        await see('РНП – Общий', () => NrNav.go('rnp', 'rnp')); await page.waitForSelector('#rnp-sheet-tabs .rnp-vpill', { state: 'attached' });
        await see('РНП – Логистика', click, '#rnp-sheet-tabs .rnp-tab-logi');
        await see('РНП – Общий', click, '#rnp-sheet-tabs .rnp-tab-general');
        if (!phone) {
            // подсказка сайта забирает title у значка при наведении: название не должно стать «null»
            await page.hover('#rnp-sheet-tabs .rnp-tab-general'); await page.waitForTimeout(400);
            await see('РНП – Общий', () => NrNav.refresh());
            await see('РНП – План/факт', click, '#rnp-sheet-tabs [onclick="RNP.openPlanFact()"]');
            await page.screenshot({ path: '/tmp/ttl-pf.png' });
            await see('РНП – Планирование', click, '#tab-rnp-planfact .nrp-b[title="Планирование"]');
            await page.screenshot({ path: '/tmp/ttl-pl.png' });
            await see('РНП – Логистика', click, '#tab-rnp-planning .nrp-b[title="Логистика"]');
            await see('РНП – Общий', click, '#rnp-sheet-tabs .rnp-tab-general');
            await page.screenshot({ path: '/tmp/ttl-g.png' });
            await page.hover('.rail-btn[data-tab="rnp"]'); await page.waitForTimeout(700);
            if (await page.evaluate(() => !!document.querySelector('#fly-rnp.visible') || document.body.classList.contains('flyout-expanded'))) bad.push('у РНП при наведении выходит список');
            await see('Товары – Юнит-экономика', () => NrNav.go('rnp', 'prices'));
            await page.click('.rail-btn[data-tab="rnp"]:not([data-go])');
            await see('РНП – Общий', () => 0);
        }
        await see('Товары – Юнит-экономика', () => NrNav.go('rnp', 'prices'));
        if (phone) await page.screenshot({ path: '/tmp/ttl-m.png' });
        await see('Товары – Маркировка', () => document.querySelector('#tab-rnp .rp-subtabs [data-vw="gtin"]').click());
        await see('Товары – Сезоны', () => [...document.querySelectorAll('#tab-rnp .rp-subtabs [data-vw="seasons"]')].filter((b) => b.offsetParent)[0].click());
        await see('Товары – Заказ на производство', () => [...document.querySelectorAll('#tab-rnp .rp-subtabs [data-vw="orders"]')].filter((b) => b.offsetParent)[0].click());
        await page.screenshot({ path: '/tmp/ttl-1' + (phone ? 'p' : '') + '.png' });
        await page.reload(); await page.waitForSelector('#page-title', { state: 'attached' });
        const seen = new Set(); for (let i = 0; i < 40; i++) { seen.add(await page.evaluate(() => (document.getElementById('page-title') || {}).textContent || '')); await page.waitForTimeout(60); }
        if ([...seen].join('|') !== 'Товары – Заказ на производство') bad.push('после F5 название мелькает: ' + [...seen].join(' > '));
        await see('Продвижение – Кампании', tab, 'advertising');
        await see('Продвижение – Акции', click, '.nrp-b[data-nrp="advertising:promo"]');
        await see('Продвижение – Раздачи', click, '.nrp-b[data-nrp="advertising:give"]');
        await see('Логистика – Задачи', tab, 'goods-groups');
        await see('Инструменты – А/Б тесты', tab, 'ab-testing');
        await see('Инструменты – Агенты', tab, 'agents');
        await see('Аналитика – ABC', tab, 'analytics');
        await see('Аналитика – Цены', click, '#an2-tabs [data-an="price"]');
        await see('РНП – Планирование', () => { showTab('rnp-planning'); });
        await see('Настройки – Аккаунт', tab, 'settings');
        await page.screenshot({ path: '/tmp/ttl-2' + (phone ? 'p' : '') + '.png' });
        await see('Настройки – Оплата', () => [...document.querySelectorAll('#settings-groups .nr-gt-g')].find((b) => /Оплата/.test(b.textContent)).click());
        await see('Дашборд', tab, 'dashboard');
        assert.deepStrictEqual(errs, [], 'ошибки страницы'); assert.deepStrictEqual(bad, []);
        console.log('ok: название страницы «Раздел – Подраздел» (' + (phone ? 'телефон' : 'ПК') + ')');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
