/**
 * Текст виден на своём фоне на всех страницах (ПК тёмная тема, телефон светлая) + мелкие находки обхода 22 декабря 2026.
 * Запуск: node e2e/contrast.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_api_key_set: true, user_id: ADMIN_ID }],
};
const PAGES = [['dashboard'], ['rnp', 'prices'], ['rnp', 'orders'], ['rnp', 'seasons'], ['rnp', 'launch'], ['rnp', 'top'], ['advertising', 'ads'], ['advertising', 'promo'], ['advertising', 'give'], ['ab-testing'], ['agents'], ['logistics', 'tasks'], ['settings'], ['phone-fines'], ['phone-reviews'], ['analytics', 'abc']];
const probe = () => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d', { willReadFrequently: true });
    const paint = (list) => { list.forEach((c) => { x.fillStyle = c; x.fillRect(0, 0, 1, 1); }); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const bad = [];
    document.querySelectorAll('.tab-content.active *').forEach((e) => {
        if (!e.offsetParent || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return;
        const cs = getComputedStyle(e), st = []; if (cs.visibility === 'hidden' || cs.position === 'absolute') return;
        for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.backgroundImage !== 'none' || Number(c.opacity) < 0.6) return; st.push(c.backgroundColor); }
        const layers = ['#fff', ...st.reverse()], a = lum(paint(layers)), b = lum(paint([...layers, cs.color])), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (k < 2) bad.push(String(e.className).slice(0, 40) + ' «' + e.textContent.trim().slice(0, 20) + '» ' + k.toFixed(1));
    });
    return bad.slice(0, 5);
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        await Promise.all([[false, 'neon'], [true, 'ios']].map(async ([phone, theme]) => {
            const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
            let fail = true;
            await page.route(/\/rpc\/analytics_abc/, (q) => q.fulfill(fail ? { status: 500, json: { message: 'timeout' } } : { json: [] }));
            await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.documentElement.setAttribute('data-theme', t); }, theme);
            for (const [tab, sub] of PAGES) {
                await page.evaluate(([t, s]) => { if (s) NrNav.go(t, s); else showTab(t); }, [tab, sub]);
                await page.waitForTimeout(900);
                assert.deepStrictEqual(await page.evaluate(probe), [], theme + ' ' + tab + ' ' + (sub || '') + ': текст сливается с фоном');
                if (phone && tab === 'advertising') assert.strictEqual(await page.evaluate(() => getComputedStyle(document.getElementById('header-back-btn')).visibility), 'visible', 'телефон, Продвижение: стрелка «назад» есть');
                if (phone && tab === 'phone-fines') assert.strictEqual(await page.evaluate(() => new Set([...document.querySelectorAll('.pp-big')].map((e) => getComputedStyle(e).fontSize)).size), 1, 'Штрафы: цифры одного размера');
                if (tab === 'settings') assert.ok(await page.evaluate(() => { const c = document.getElementById('nrs-cab-card'); return getComputedStyle(c).boxShadow === 'none' && Math.abs(c.children[0].getBoundingClientRect().left - c.children[1].getBoundingClientRect().left) < 1 && getComputedStyle(c.children[0]).paddingLeft === '0px'; }), 'Настройки: карточка без тени, подпись по краю');
            }
            // первый ответ с ошибкой: сообщение и «Повторить» вместо вечных плашек, повтор показывает пустой ответ
            await page.waitForSelector('#an-abc .an2-retry', { timeout: 15000 }); fail = false;
            await page.click('#an-abc .an2-retry');
            await page.waitForFunction(() => /Продаж за 28 дней нет/.test((document.querySelector('#an-abc .an2-empty') || {}).textContent || ''), null, { timeout: 15000 });
            assert.strictEqual(await page.locator('#an-abc .an2-empty').first().evaluate((e) => e.parentElement.children.length), 1, 'ABC без продаж: только сообщение, без пустых строк');
            console.log('ok   ' + (phone ? 'телефон' : 'ПК') + ' ' + theme + ': ' + PAGES.length + ' страниц, текст виден');
        }));
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
