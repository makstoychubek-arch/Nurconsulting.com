/**
 * ПК, дашборд, «Вместе»: карточка «Баланс» показывает WB и Ozon (nr-dash-blocks.js). Высота карточки не меняется после прихода данных Ozon.
 * Запуск: node e2e/nr-bal-all.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    wb_balance_daily: [{ cabinet_id: CAB, date: day(1), current: 800000, for_withdraw: 100, currency: 'KGS' }],
    ozon_balance_daily: [{ cabinet_id: CAB, d: day(1), closing: 1000000, opening: 900000, currency: 'RUB' }],
    ozon_cashflow: [{ cabinet_id: CAB, period_begin: day(20), period_end: day(0), detail: { end_balance_amount: '500000' } }],
    exchange_rates: [{ pair: 'RUB_KGS', date: day(0), rate: 1.1 }],
    rnp_articles: [], rnp_daily_data: [], rnp_settings: [],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 250, tables, rpcs: { is_super_admin: true, rnp_cabinet_payouts: [] }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1400, height: 1000 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); NrMp.set('all'); });
        await page.waitForSelector('#nrdb-bal .r', { timeout: 10000 });
        const h0 = await page.evaluate(() => Math.round(document.getElementById('nrdb-bal').getBoundingClientRect().height));
        await page.waitForFunction(() => /Ozon/.test(document.getElementById('nrdb-bal').textContent) && !document.querySelector('#nrdb-bal [style*="blur"]'), null, { timeout: 12000 });
        const t = await page.evaluate(() => document.getElementById('nrdb-bal').textContent.replace(/\s+/g, ' '));
        const h1 = await page.evaluate(() => Math.round(document.getElementById('nrdb-bal').getBoundingClientRect().height));
        assert.strictEqual(h1, h0, 'высота карточки не меняется после прихода Ozon: ' + h0 + ' → ' + h1);
        assert.ok(/Баланс · вместе/.test(t), 'заголовок: ' + t);
        assert.ok(/800 000/.test(t) && /1 000 000/.test(t), 'WB 800 000 сом и Ozon 1 000 000 ₽: ' + t);
        assert.ok(/≈ 1 900 000/.test(t), 'итог в сомах 800 000 + 1 000 000 × 1,1: ' + t);
        if (process.env.SHOT) { await page.locator('#nrdb-bal').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT, clip: await page.evaluate(() => { const r = document.getElementById('nrdb-bal').getBoundingClientRect(); return { x: Math.max(0, r.x - 220), y: Math.max(0, r.y - 20), width: 900, height: r.height + 40 }; }) }); }
        await page.evaluate(() => NrMp.set('ozon'));
        await page.waitForTimeout(500);
        assert.ok(!/вместе/.test(await page.evaluate(() => document.getElementById('nrdb-bal').textContent)), 'режим Ozon: прежний вид');
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e баланс «Вместе» на ПК: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
