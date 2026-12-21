/**
 * Первый заход на новом устройстве при медленной сети: платный клиент остаётся на дашборде (раньше на секунды попадал в «Настройки/Тарифы»),
 * бесплатный после ответа базы уходит на тарифы. Запуск: node e2e/paywall-slow.e2e.js
 */
const assert = require('assert');
const { serve, openApp, chromium, CAB } = require('./harness.js');
const UID = '33333333-3333-3333-3333-333333333333';
(async () => {
    const srv = await serve(); const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    const base = 'http://127.0.0.1:' + srv.address().port;
    const tables = { spaces: [{ id: 's1', user_id: UID, email: 'client@example.test', status: 'active', tariff_plan: 'pro' }], cabinets: [{ id: CAB, name: 'К1', wb_token_set: true, user_id: UID }] };
    try {
        for (const paid of [true, false]) {
            const a = await openApp(browser, base, { userId: UID, email: 'client@example.test', latencyMs: 700, tables, rpcs: { is_staff: false, has_paid_access: paid, is_super_admin: false } });
            const seen = [];
            for (let i = 0; i < 12; i++) { await a.page.waitForTimeout(400); seen.push(await a.page.evaluate(() => [...document.querySelectorAll('.tab-content.active')].map((e) => e.id).join(','))); }
            if (paid) assert.ok(seen.every((t) => t === 'tab-dashboard' || t === ''), 'платный: только дашборд ' + JSON.stringify(seen));
            else assert.ok(/settings|tariffs|akylai/.test(seen[seen.length - 1]), 'бесплатный: в итоге тарифы ' + JSON.stringify(seen));
            console.log('ok   ' + (paid ? 'платный остаётся на дашборде' : 'бесплатный уходит на тарифы'));
            await a.ctx.close();
        }
        console.log('e2e медленный вход и тариф: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
