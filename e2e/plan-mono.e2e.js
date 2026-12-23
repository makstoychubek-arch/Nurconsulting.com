/**
 * План/факт и Планирование в «Минимализме»: цветных заливок нет, текст виден на своём фоне (светлая и тёмная тема).
 * Запуск: node e2e/plan-mono.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const arts = [1, 2, 3].map((i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: 1000 + i, name: 'Артикул ' + i, is_active: true }));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }], rnp_articles: arts,
};
// цвет фона и текста через холст: color-mix приходит в разном виде; фон складываем по предкам
const probe = (root) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d', { willReadFrequently: true });
    const bgOf = (e) => { const st = []; for (let q = e; q; q = q.parentElement) st.push(getComputedStyle(q).backgroundColor); x.fillStyle = '#fff'; x.fillRect(0, 0, 1, 1); st.reverse().forEach((c) => { x.fillStyle = c; x.fillRect(0, 0, 1, 1); }); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const fgOf = (e) => { x.clearRect(0, 0, 1, 1); x.fillStyle = getComputedStyle(e).color; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const color = [], dim = []; let n = 0;
    document.querySelectorAll(root + ' :is(th, td)').forEach((e) => {
        if (!e.offsetParent) return; n++;
        const bg = bgOf(e), t = e.textContent.trim(), good = /ps-bg[pn]/.test(e.className) || /--(red|green)/.test(e.getAttribute('style') || '');
        if (!good && Math.max(...bg) - Math.min(...bg) > 14) color.push(e.className + ' ' + t.slice(0, 20) + ' ' + bg);
        if (t && !e.children.length) { const a = lum(bg), b = lum(fgOf(e)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (k < 2.8) dim.push(e.className + ' «' + t.slice(0, 20) + '» ' + k.toFixed(1)); }
    });
    return { n, color: color.slice(0, 5), dim: dim.slice(0, 5) };
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        for (const theme of ['ios', 'neon']) {
            const { page, ctx } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
            await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.documentElement.setAttribute('data-theme', t); NrNav.go('rnp', 'planfact'); }, theme);
            // Блик один на таблицу: отдельная анимация в каждой клетке занимала браузер на секунды
            const an = await page.evaluate(() => document.getAnimations().filter((x) => x.animationName === 'nrs-sh' && x.effect.target.closest('#tab-rnp-planfact')).length);
            if (an > 40) throw new Error('анимаций в скелетоне: ' + an);
            await page.waitForSelector('#tab-rnp-planfact .pf-sheet:not(.is-loading) tbody td.pf-b', { timeout: 20000 });
            const pf = await page.evaluate(probe, '#tab-rnp-planfact .pf-sheet');
            await page.evaluate(() => NrNav.go('rnp', 'planning'));
            await page.waitForSelector('#tab-rnp-planning .ps-wtab .ps-totrow', { state: 'attached', timeout: 20000 });
            const pl = await page.evaluate(probe, '#tab-rnp-planning');
            if (theme === 'ios') { // «План для РНП»: сохранение одной недели не стирает набранное в следующей
                await page.click('#tab-rnp-planning [data-view="rnp"]');
                const c = (w) => `.rnp-plan-cell input[data-nm="1001"][data-w="${w}"]`;
                await page.route(/rest\/v1\/rnp_plans/, async (r) => { if (r.request().method() === 'POST') await new Promise((d) => setTimeout(d, 500)); return r.fallback(); });
                await page.waitForTimeout(400); await page.click(c(1)); await page.keyboard.type('5'); await page.keyboard.press('Tab');
                await page.click(c(2)); await page.keyboard.type('7'); await page.waitForTimeout(900);
                const got = await page.evaluate((q) => [document.querySelector(q[0]).value, document.querySelector(q[1]).value, document.activeElement === document.querySelector(q[1])], [c(1), c(2)]);
                assert.deepStrictEqual(got, ['5', '7', true], 'набранное в соседней неделе: ' + JSON.stringify(got));
                await page.click('#tab-rnp-planning [data-view="sales"]');
            }
            for (const [name, r] of [['План/факт', pf], ['Планирование', pl]]) {
                assert.ok(r.n > 20, name + ': таблица нарисована, ячеек ' + r.n);
                assert.deepStrictEqual(r.color, [], theme + ', ' + name + ': цветная заливка: ' + r.color.join(' | '));
                assert.deepStrictEqual(r.dim, [], theme + ', ' + name + ': текст не виден: ' + r.dim.join(' | '));
                console.log('ok   ' + theme + ': ' + name + ' цвет только зелёный и красный, текст виден (' + r.n + ' ячеек)');
            }
            await ctx.close();
        }
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
