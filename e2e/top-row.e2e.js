/** Верхняя строка: на телефоне переключатель подраздела стоит в одной точке на всех страницах, название раздела в теле страницы не повторяется. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const PAGES = [
    ['Цены', "nrOpenRnp('prices')"], ['Юнит-экономика', "nrOpenRnp('unit')"], ['Заказ на производство', "nrOpenRnp('orders')"], ['Маркировка', "nrOpenRnp('gtin')"], ['Сезоны', "nrOpenRnp('seasons')"], ['План запусков', "nrOpenRnp('launch')"], ['Топ-50', "nrOpenRnp('top')"],
    ['Кампании', "NrNav.go('advertising', 'ads')", 'advertising'], ['Акции', "NrNav.go('advertising', 'promo')", 'advertising'], ['Раздачи', "NrNav.go('advertising', 'give')", 'advertising'],
    ['А/Б тесты', '0', 'ab-testing'], ['Агенты', '0', 'agents'], ['Задачи', '0', 'goods-groups'], ['ABC', "NrNav.go('analytics', 'abc')", 'analytics'], ['Сезонность', "NrNav.go('analytics', 'season')", 'analytics']
];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'a@b.c', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a1', cabinet_id: CAB, nm_id: 1001, seller_article: 'Свитер-айвори', name: 'Свитер-айвори', category: 'К1', is_active: true, cost_price: 1300 }]
};
const pill = () => {
    const p = [...document.querySelectorAll('.tab-content.active .nrp-pill, .tab-content.active #an2-tabs')].find((e) => e.getBoundingClientRect().height > 0);
    const r = p && p.getBoundingClientRect();
    return r ? [Math.round(r.x), Math.round(r.y)].join(',') : '';
};
const doubled = () => [...document.querySelectorAll('.tab-content.active :is(.gs-title h2:only-child, .fz-t, .pm-t)')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.textContent);

(async () => {
    const srv = await serve(), browser = await chromium.launch();
    let failed = 0;
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'a@b.c', latencyMs: 10, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        await page.evaluate(() => document.getElementById('nr-splash')?.remove());
        for (const [name, code, tab] of PAGES) {
            try {
                if (tab) await page.evaluate((t) => showTab(t), tab);
                await page.evaluate(code);
                await page.waitForTimeout(tab ? 500 : 900);
                assert.strictEqual(await page.evaluate(pill), '12,91', 'переключатель стоит не там');
                assert.deepStrictEqual(await page.evaluate(doubled), [], 'название раздела повторяется');
                console.log('ok   ' + name);
            } catch (e) { failed++; console.log('FAIL ' + name + ': ' + String(e.message).split('\n').slice(0, 4).join(' ')); }
        }
    } finally { await browser.close(); srv.close(); }
    process.exit(failed ? 1 : 0);
})();
