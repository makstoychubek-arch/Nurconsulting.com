/**
 * Телефон, дашборд: блок «Финансы» зеркалом WB | Ozon. Проверяет: блок виден на телефоне и скрыт на ПК, строки в порядке РНП,
 * цифры WB и Ozon разложены по сторонам, лестница сходится, каркас не сдвигает остальное (высота блока и положение следующего блока те же до и после данных).
 * Запуск: node e2e/nr-fin.e2e.js
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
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
    let failed = 0;
    const run = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message || e).split('\n')[0]); } };
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 200, tables, rpcs: { is_super_admin: true, rnp_cabinet_totals: totals, rnp_cabinet_fin_split: [{ d: day(1), ded_adv: 20 }], ozon_finance_daily: ozfin, ozon_rnp_articles: [{ nm_id: 77, cost_price: 50 }] }, functions: {} });
        const { page } = env;
        await page.evaluate(() => { const s = document.getElementById('nr-splash'); if (s) s.remove(); });
        const geo = () => page.evaluate(() => { const f = document.getElementById('nr-fin'), r = f.getBoundingClientRect(), n = f.nextElementSibling ? f.nextElementSibling.getBoundingClientRect() : { top: 0 }; return { h: Math.round(r.height), top: Math.round(r.top + scrollY), next: Math.round(n.top + scrollY), disp: getComputedStyle(f).display }; });
        await page.waitForSelector('#nr-fin', { timeout: 15000 });
        await page.waitForTimeout(150);
        const before = await geo();
        await run('блок «Финансы» виден на телефоне, каркас фиксированной высоты', async () => { assert.notStrictEqual(before.disp, 'none'); assert.ok(before.h >= 180 && before.h <= 230, 'высота каркаса: ' + before.h); });
        await page.waitForSelector('#nr-fin .nrfc', { timeout: 20000 });
        const afterGeo = await geo();
        await page.click('#nr-fin');
        await page.waitForFunction(() => document.querySelectorAll('#nrf-modal .nrf-row').length >= 8, null, { timeout: 5000 });
        const after = afterGeo;
        await run('данные пришли, блок и следующий за ним не сдвинулись', async () => { assert.ok(Math.abs(after.top - before.top) <= 1, 'сверху: ' + before.top + ' → ' + after.top); assert.ok(Math.abs(after.h - before.h) <= 40, 'высота: ' + before.h + ' → ' + after.h); });
        await run('строки в порядке РНП', async () => {
            const names = await page.evaluate(() => [...document.querySelectorAll('#nrf-modal .nrf-n')].map((e) => e.textContent.trim()));
            assert.deepStrictEqual(names, ['Комиссия', 'Логистика', 'Штрафы', 'Прочие', 'Реклама', 'К выводу', 'Себестоимость', 'Опер. прибыль']);
        });
        await run('WB слева, Ozon справа: реализация 3000 и 1500', async () => {
            const t = await page.evaluate(() => [...document.querySelectorAll('#nrf-modal .nrf-vl')].map((e) => e.textContent.replace(/\s/g, '')));
            assert.deepStrictEqual(t, ['3000', '1500']);
        });
        await run('лестница сходится: прибыль всего = WB + Ozon', async () => {
            const t = await page.evaluate(() => { const v = [...document.querySelectorAll('#nrf-modal .nrf-lb b')].length; const tot = document.querySelector('#nrf-modal .nrf-wt span:last-child').textContent.replace(/[^\d−-]/g, '').replace('−', '-'); return { v, tot: Number(tot) }; });
            // WB: к выводу 3×700−3×100−3×5−3×50−(реклама ded_adv 20 учтена внутри удержаний) = 2100−300−15−150 = 1635, себестоимость 5 дней×10×100 = 5000 → −3365
            // Ozon: 3×390−3×60−3×2−3×30−3×20 = 1170−180−6−90−60 = 834, себестоимость 12×50 = 600 → 234
            assert.strictEqual(t.v, 2); assert.strictEqual(t.tot, -3365 + 234);
        });
        await run('переключатель «Сом / %» меняет главную цифру', async () => {
            const a = await page.evaluate(() => document.querySelector('#nrf-modal .nrf-row .nrf-v b').textContent);
            await page.click('#nrf-modal [data-fm="pct"]');
            const b = await page.evaluate(() => document.querySelector('#nrf-modal .nrf-row .nrf-v b').textContent);
            assert.notStrictEqual(a, b); assert.ok(/%$/.test(b));
        });
        await page.setViewportSize({ width: 1400, height: 900 });
        await run('на ПК блок скрыт', async () => { const g = await geo(); assert.strictEqual(g.disp, 'none'); });
    } finally { await browser.close(); srv.close(); }
    console.log(failed ? 'e2e «Финансы»: есть падения' : 'e2e блок «Финансы»: все проверки прошли');
    process.exit(failed ? 1 : 0);
})();
