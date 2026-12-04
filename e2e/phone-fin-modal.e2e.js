/**
 * Телефон (5 декабря 2026): «Финансы» коротким блоком, по нажатию окно по центру; окна одного размера; красные технические ошибки скрыты.
 * Запуск: node e2e/phone-fin-modal.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a0', cabinet_id: CAB, nm_id: 1001, seller_article: 'a', name: 'a', category: 'К', is_active: true, cost_price: 100, other_costs_unit: 0, sort_order: 0 }],
    rnp_daily_data: Array.from({ length: 5 }, (_, d) => ({ cabinet_id: CAB, nm_id: 1001, date: day(d + 1), sales_count: 10, returns_count: 0 })),
    rnp_settings: [],
};
const totals = Array.from({ length: 3 }, (_, d) => ({ d: day(d + 1), realization: 1000, to_transfer: 700, delivery: 100, storage: 5, penalty: 0, deduction: 50, acceptance: 0, ad_spend: 30, acquiring: 0, compensation: 0, additional: 0 }));
const ozfin = Array.from({ length: 3 }, (_, d) => ({ date: day(d + 1), nm_id: 77, realization: 500, to_transfer: 390, delivery_sum: 60, storage_sum: 2, penalty_sum: 0, deduction_sum: 30, ad_charged: 20, sales_count: 4, returns_count: 0 }));
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 100, tables, rpcs: { is_super_admin: true, rnp_cabinet_totals: totals, rnp_cabinet_fin_split: [{ d: day(1), ded_adv: 20 }], ozon_finance_daily: ozfin, ozon_rnp_articles: [{ nm_id: 77, cost_price: 50 }] }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); });
        const geo = () => page.evaluate(() => { const r = document.getElementById('nr-fin').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; });
        await page.waitForSelector('#nr-fin', { timeout: 8000 });
        await page.waitForTimeout(150);
        const g0 = await geo();
        await page.waitForSelector('#nr-fin .nrfc', { timeout: 15000 });
        const g1 = await geo();
        assert.deepStrictEqual(g1, g0, 'блок «Финансы» не двигается и не меняет высоту: ' + JSON.stringify([g0, g1]));
        assert.ok(g1[1] <= 230, 'блок короткий: ' + g1[1]);
        const t = await page.evaluate(() => document.getElementById('nr-fin').textContent.replace(/\s+/g, ' '));
        assert.ok(/3 000/.test(t) && /1 500/.test(t) && /Опер\. прибыль/.test(t), 'реализация WB 3 000 и Ozon 1 500, прибыль: ' + t);
        if (process.env.SHOT) { await page.evaluate(() => document.getElementById('nr-fin').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT + '-a.png' }); }
        // окно по нажатию
        await page.click('#nr-fin');
        await page.waitForSelector('#nrf-ov .nrx-sh', { timeout: 2000 });
        const m = await page.evaluate(() => { const r = document.querySelector('#nrf-ov .nrx-sh').getBoundingClientRect(); return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight, rows: document.querySelectorAll('#nrf-modal .nrf-row').length, blur: document.getElementById('nrf-ov').hasAttribute('data-nr-blur') }; });
        assert.ok(Math.abs(m.cx - m.vw / 2) <= 2 && Math.abs(m.cy - m.vh / 2) <= 6, 'окно по центру: ' + JSON.stringify(m));
        assert.ok(m.rows >= 8, 'в окне вся таблица: ' + m.rows);
        assert.ok(m.blur, 'у окна фон размывается');
        if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT + '-b.png' }); }
        await page.click('#nrf-ov [data-nrf="close"]');
        assert.ok(await page.evaluate(() => !document.getElementById('nrf-ov')), 'окно закрывается');
        // красные технические ошибки скрыты
        await page.evaluate(() => { showPremiumModal('error', 'Ошибка соединения', 'Таймаут 30 с (advert_balance)'); });
        await page.waitForTimeout(300);
        assert.ok(await page.evaluate(() => !document.querySelector('.nru-toast')), 'таймаут красным не показан');
        await page.evaluate(() => { showPremiumModal('error', 'Укажите сумму', 'Поле не заполнено'); });
        await page.waitForTimeout(300);
        assert.ok(await page.evaluate(() => !!document.querySelector('.nru-toast')), 'обычная ошибка проверки остаётся');
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e телефон: «Финансы» коротко, окно по центру, ошибки скрыты — все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
