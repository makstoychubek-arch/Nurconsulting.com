'use strict';
/* Файлы сборки и шрифты второй раз с сервера не качаются, страница и обычные скрипты всегда свежие. */
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), hits = [];
const js = fs.readdirSync(path.join(ROOT, 'dist')).filter((f) => /\.min\.js$/.test(f))[0];
const srv = http.createServer((q, s) => {
    const p = q.url.split('?')[0]; hits.push(p);
    s.setHeader('cache-control', 'no-store');
    if (p === '/' || p === '/dist/lost.0123456789.min.js') { s.setHeader('content-type', 'text/html'); return s.end('<!doctype html><title>t</title>'); }
    const f = path.join(ROOT, p); if (!fs.existsSync(f)) { s.statusCode = 404; return s.end(); }
    s.setHeader('content-type', /js$/.test(p) ? 'text/javascript' : /woff2$/.test(p) ? 'font/woff2' : 'application/octet-stream'); s.end(fs.readFileSync(f));
}).listen(0, async () => {
    const b = await chromium.launch(); let code = 0;
    try {
        const page = await b.newPage(); await page.goto('http://localhost:' + srv.address().port + '/');
        await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r)); });
        const list = ['/dist/' + js, '/fonts/gf/Inter-400-latin.woff2', '/nr-auth.js', '/dist/lost.0123456789.min.js'];
        const get = () => page.evaluate(async (l) => { const o = []; for (const u of l) o.push((await (await fetch(u)).text()).length); await new Promise((r) => setTimeout(r, 300)); return o; }, list);
        const a = await get(); hits.length = 0; const c = await get();
        assert.deepStrictEqual(a, c, 'содержимое то же');
        assert.deepStrictEqual(hits, ['/nr-auth.js', '/dist/lost.0123456789.min.js'], 'с сервера только то, что хранить нельзя');
        console.log('asset-cache: ok');
    } catch (e) { console.error('FAIL', e); code = 1; }
    await b.close(); srv.close(); process.exit(code);
});
