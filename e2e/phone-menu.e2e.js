/**
 * Телефон: меню «Ещё» собрано из разделов левого меню ПК (РНП, Продвижение, Логистика, Аналитика), «Товары» открывает страницу с ценами,
 * без «Маркировка & ШК» и лишнего, шторка выше. Запуск: node e2e/phone-menu.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); });
        await page.waitForTimeout(1000);
        await page.evaluate(() => openBetaSheet());
        await page.waitForTimeout(500);
        const m = await page.evaluate(() => { const r = document.getElementById('nr-beta-sheet').getBoundingClientRect(); return { sec: [...document.querySelectorAll('#nr-beta-sheet-body .flyout-sec')].map((e) => e.textContent.trim()), items: [...document.querySelectorAll('#nr-beta-sheet-body .nav-item')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), top: Math.round(r.top), h: Math.round(r.height), vh: innerHeight }; });
        assert.deepStrictEqual(m.sec.slice(0, 5), ['Кабинет', 'РНП', 'Продвижение', 'Логистика', 'Аналитика'], 'разделы: ' + m.sec);
        assert.ok(m.items.includes('Товары') && m.items.includes('Раздачи') && m.items.includes('Остатки') && m.items.includes('FBS'), 'подразделы как на ПК: ' + m.items);
        assert.ok(!m.items.some((x) => /ШК|Маркировка|Сводный отчёт|Калькулятор|ДДС|Операции|Склады/.test(x)), 'лишнего нет: ' + m.items);
        assert.ok(m.h >= m.vh - 120 && m.top >= 40, 'шторка высокая и ниже строки состояния: ' + JSON.stringify({ top: m.top, h: m.h, vh: m.vh }));
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-a.png' });
        await page.click('#nr-beta-sheet-body [data-nrn="rnp:prices"]');
        await page.waitForTimeout(1200);
        const r = await page.evaluate(() => ({ tab: (document.querySelector('.tab-content.active') || {}).id, view: !!document.querySelector('#rnp-views [data-rv="prices"].is-on'), open: document.getElementById('nr-beta-sheet').classList.contains('is-open') }));
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-b.png' });
        assert.strictEqual(r.tab, 'tab-rnp', 'открылась вкладка РНП: ' + JSON.stringify(r));
        assert.ok(r.view, 'открыт вид «Товары» (цены): ' + JSON.stringify(r));
        assert.ok(!r.open, 'меню закрылось');
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e телефон: меню «Ещё» как на ПК, «Товары» открывают цены — все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
