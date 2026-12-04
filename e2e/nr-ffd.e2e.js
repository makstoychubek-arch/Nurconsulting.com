/** Дашборд: блок «Долг ФФ» (nr-ff.js). Запуск: node e2e/nr-ffd.e2e.js (после npm run build) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const yIso = () => new Date(Date.now() + 6 * 3600e3 - 864e5).toISOString().slice(0, 10);
const addD = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const start = addD(yIso(), -3);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina', wb_token_set: true, user_id: ADMIN_ID }],
    ff_ledger: [{ id: 'a1', cabinet_id: CAB, d: start, kind: 'start', amount: 464166, comment: 'Расчёт Амана', created_at: start + 'T00:00:00Z' }],
};
const fbs = [{ nm_id: 1, d: addD(start, 1), orders_fbs: 10, sales_fbs: 0 }, { nm_id: 1, d: yIso(), orders_fbs: 25, sales_fbs: 0 }];
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const base = 'http://127.0.0.1:' + srv.address().port;
        const env = await openApp(browser, base, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true, rnp_fbs_split: fbs }, functions: { 'wb-proxy': async () => ({}) } });
        const page = env.page, errs = [];
        page.on('pageerror', (e) => errs.push(String(e)));
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); });
        await page.waitForFunction(() => { const h = document.getElementById('nr-ffd'); return h && !h.hidden && /\d/.test(h.textContent); }, null, { timeout: 8000 });
        const txt = await page.evaluate(() => document.getElementById('nr-ffd').textContent.replace(/\s+/g, ' '));
        assert.ok(txt.includes('465 916'), 'долг = 464 166 + 35 × 50: ' + txt);
        assert.ok(txt.includes('Вчера +1 250'), 'вчера 25 × 50: ' + txt);
        // оплата: строка и долг меняются сразу
        console.log(await page.evaluate(() => { const e = document.querySelector('#nr-ffd'); const c = getComputedStyle(e); const p = e.parentElement; return [c.display, c.visibility, e.getBoundingClientRect().height, p.id, getComputedStyle(p).display, document.querySelector('#nr-ffd [data-ff]') && getComputedStyle(document.querySelector('#nr-ffd [data-ff]')).display]; })); await page.click('#nr-ffd [data-ff="payment"]', {timeout: 3000});
        await page.fill('#nrfd-a', '100000'); await page.fill('#nrfd-c', 'Перевод');
        const blur = await page.evaluate(() => getComputedStyle(document.getElementById('nrfd-sh')).backdropFilter);
        assert.ok(/blur/.test(blur), 'фон окна размыт: ' + blur);
        await page.click('#nrfd-sh [data-ok]');
        const t2 = await page.evaluate(() => document.getElementById('nr-ffd').textContent.replace(/\s+/g, ' '));
        assert.ok(t2.includes('365 916') && t2.includes('Перевод'), 'после оплаты: ' + t2);
        assert.deepStrictEqual(errs, [], 'нет ошибок в консоли');
        console.log('e2e блок «Долг ФФ»: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
