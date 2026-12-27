/** Таблица едет либо вверх-вниз, либо вбок: тачпад на ПК и палец на телефоне, все страницы с таблицами. node e2e/axis-lock.e2e.js (после npm run build) */
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10), nms = Array.from({ length: 40 }, (_, i) => 1001 + i);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М Т' }],
    cabinets: [{ id: CAB, name: 'Т', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: nms.map((nm, i) => ({ id: 'a' + nm, cabinet_id: CAB, nm_id: nm, name: 'Артикул-' + nm, category: 'К', is_active: true, cost_price: 100, sort_order: i })),
    rnp_daily_data: nms.flatMap((nm) => Array.from({ length: 28 }, (_, i) => ({ cabinet_id: CAB, nm_id: nm, date: day(-1 - i), orders_count: 10, orders_sum: 5000, sales_count: 5, sales_sum: 5000 }))),
};
const G = 'goods-groups', A = 'advertising', N = 'analytics';
const PAGES = [['РНП', 'rnp', 'rnp'], ['План/факт', 'rnp', 'planfact'], ['Планирование', 'rnp', 'planning'], ['Отчёт', 'rnp', 'finrep'], ['Товары', 'rnp', 'prices'], ['Производство', 'rnp', 'orders'], ['Маркировка', 'rnp', 'gtin'],
    ['ABC', N, 'abc'], ['Сезонность', N, 'season'], ['Цены', N, 'price'], ['Кампании', A, 'ads'], ['Акции', A, 'promo'], ['Раздачи', A, 'give'], ['Задачи', G, 'tasks'], ['Расходы', G, 'exp']];
// Самый большой видимый блок открытой вкладки, который едет в обе стороны или только вбок
const pick = () => { const a = [...document.querySelectorAll('.tab-content.active *, .main-content, #axis-probe')].filter((n) => { const c = getComputedStyle(n), r = n.getBoundingClientRect(); return /auto|scroll/.test(c.overflowX) && n.scrollWidth > n.clientWidth + 60 && r.width > 150 && r.height > 90 && r.top < innerHeight - 80; })
    .sort((x, y) => y.clientWidth * y.clientHeight - x.clientWidth * x.clientHeight)[0]; if (!a) return null; window.__ax = a; a.scrollLeft = 60; a.scrollTop = 0; const r = a.getBoundingClientRect();
    return { x: Math.round(Math.max(r.left, 0) + Math.min(r.width, innerWidth) * .6), y: Math.round(Math.max(r.top, 0) + Math.min(r.height, innerHeight - Math.max(r.top, 0) - 60) * .6), n: a.id || a.className.toString().slice(0, 40) }; };
const pos = () => { const v = []; for (let n = window.__ax; n && n.nodeType === 1; n = n.parentNode) if (n.scrollHeight > n.clientHeight + 1) v.push(n.scrollTop); return { l: Math.round(window.__ax.scrollLeft), t: Math.round(v.reduce((a, b) => a + b, 0)) }; };
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); let bad = 0, seen = 0;
    const t = (n, ok, x) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : ': ' + JSON.stringify(x))); };
    const side = async (phone, pages) => {
        const vp = phone ? { width: 390, height: 844 } : { width: 1200, height: 800 };
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) }, viewport: vp });
        await page.setViewportSize(vp); const cdp = await page.context().newCDPSession(page);
        const move = async (p, dx, dy) => {
            if (!phone) { await page.mouse.move(p.x, p.y); for (let i = 0; i < 10; i++) await page.mouse.wheel(dx, dy); await page.waitForTimeout(260); return; }
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
            for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x - dx * i, y: p.y - dy * i }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(500);
        };
        for (const [name, sec, sub] of pages) {
            const who = (phone ? 'телефон: ' : 'ПК: ') + name;
            await page.evaluate(([a, b]) => { document.getElementById('nr-splash')?.remove(); document.querySelectorAll('.nru-ov').forEach((e) => e.remove()); try { NrNav.go(a, b); } catch (e) { /* раздела нет */ } }, [sec, sub]);
            await page.waitForTimeout(2200);
            let p = await page.evaluate(pick);
            if (!p) { // на тестовых данных широкой таблицы нет: ставим на эту страницу пробный широкий блок
                await page.evaluate(() => { const d = document.createElement('div'); d.id = 'axis-probe'; d.style.cssText = 'position:fixed;left:20px;top:150px;width:340px;height:400px;overflow:auto;z-index:99999;background:#eee'; d.innerHTML = '<div style="width:1600px;height:2000px"></div>'; document.body.appendChild(d); });
                p = await page.evaluate(pick);
            }
            seen++; const s = phone ? 8 : 20;
            let a = await page.evaluate(pos); await move(p, s * .7, s); let b = await page.evaluate(pos);
            t(who + ' (' + p.n + '): наискосок вниз, вбок не едет', a.l === b.l, [a, b]);
            const q = await page.evaluate(pick); a = await page.evaluate(pos); await move(q, s, s * .7); b = await page.evaluate(pos);
            t(who + ': наискосок вбок, вниз не едет', a.t === b.t, [a, b]);
            await page.evaluate(() => document.getElementById('axis-probe')?.remove());
        }
        if (!phone && pages[0][2] === 'rnp') { // вбок и вниз по отдельности таблица по-прежнему едет
            await page.evaluate(() => NrNav.go('rnp', 'rnp')); await page.waitForTimeout(1200); const p = await page.evaluate(pick), a = await page.evaluate(pos);
            await move(p, 30, 4); const b = await page.evaluate(pos); await move(p, 4, 30); const c = await page.evaluate(pos);
            t('ПК: РНП едет вбок и вниз', b.l > a.l + 50 && c.t > b.t + 50, [a, b, c]);
        }
    };
    try { await Promise.all([false, true].flatMap((f) => [side(f, PAGES.slice(0, 7)), side(f, PAGES.slice(7))])); t('страниц с таблицами проверено', seen === PAGES.length * 2, seen); } catch (e) { bad++; console.error('FAIL', e.message); } finally { await browser.close(); srv.close(); }
    process.exit(bad ? 1 : 0);
})();
