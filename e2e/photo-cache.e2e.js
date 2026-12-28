/** Фото WB через сервис-воркер: первый показ сразу, повторный из памяти без сети. Запуск: node e2e/photo-cache.e2e.js */
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('./harness.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(async () => {
    const srv = http.createServer((q, r) => { const p = q.url.split('?')[0]; if (p === '/sw.js') { r.setHeader('content-type', 'application/javascript'); return r.end(fs.readFileSync(path.join(__dirname, '../sw.js'))); } r.setHeader('content-type', 'text/html'); r.end('<!doctype html><body>ok'); });
    await new Promise((r) => srv.listen(0, r));
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const ctx = await browser.newContext(), page = await ctx.newPage(); let n = 0;
        await ctx.route(/wbbasket\.ru/, (r) => { n++; return r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }); });
        await page.goto('http://localhost:' + srv.address().port + '/');
        await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => { navigator.serviceWorker.oncontrollerchange = r; }); });
        const show = () => page.evaluate(() => Promise.all(Array.from({ length: 60 }, (_, i) => new Promise((ok) => { const m = new Image(); m.onload = () => ok(m.naturalWidth); m.onerror = () => ok(0); m.src = 'https://basket-01.wbbasket.ru/vol1/images/c246x328/' + i + '.webp?x=' + Math.floor(i); document.body.appendChild(m); }))));
        assert.ok((await show()).every((w) => w === 1), 'все фото показаны'); assert.strictEqual(n, 60, 'по одному запросу на фото: ' + n);
        await page.waitForFunction(() => caches.open('nr-photos-v1').then((c) => c.keys()).then((k) => k.length === 60), null, { timeout: 8000 });
        await page.reload(); assert.ok((await show()).every((w) => w === 1), 'после обновления фото на месте'); assert.strictEqual(n, 60, 'второй раз сеть не нужна: ' + n);
        console.log('ok   фото WB: сразу с сети, потом из памяти без повторных запросов');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
