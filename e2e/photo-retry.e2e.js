/** Фото WB не отдалось с первого раза: сайт пробует ещё дважды, а настоящую «пропажу» убирает как раньше. Запуск: node e2e/photo-retry.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID } = require('./harness.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, rpcs: { is_super_admin: true } });
        const n = {};
        await page.route(/wbbasket\.ru/, (r) => { const u = r.request().url(); n[u] = (n[u] || 0) + 1; return /flaky/.test(u) && n[u] > 1 ? r.fulfill({ contentType: 'image/png', body: PNG }) : r.abort(); });
        await page.evaluate(() => { const d = document.createElement('div'); d.id = 'pr'; d.innerHTML = '<img id="a" src="https://basket-01.wbbasket.ru/flaky.webp" onerror="this.remove()"><img id="b" src="https://basket-01.wbbasket.ru/none.webp" onerror="this.remove()">'; document.body.appendChild(d); });
        await page.waitForTimeout(300); assert.ok(await page.evaluate(() => [...document.querySelectorAll('#pr img')].every((i) => i.classList.contains('nr-img-bad'))), 'пока пробуем, значка битой картинки нет');
        await page.waitForFunction(() => { const a = document.getElementById('a'); return a && a.naturalWidth > 0; }, null, { timeout: 5000 });
        await page.waitForFunction(() => !document.getElementById('b'), null, { timeout: 9000 });
        const cnt = (k) => Object.entries(n).filter(([u]) => u.includes(k)).reduce((s, x) => s + x[1], 0);
        assert.strictEqual(cnt('none'), 3, 'пропавшее фото пробуем три раза: ' + cnt('none'));
        assert.ok(!(await page.evaluate(() => document.getElementById('a').classList.contains('nr-img-bad'))), 'фото видно');
        console.log('ok   фото WB: повтор после сбоя, пропавшее убирается');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
