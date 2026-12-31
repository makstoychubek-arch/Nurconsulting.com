/** РНП → Заказ на производство: три даты заказа в одной строке со значками, таблицы как в PDF, фото цветов, ссылка на оригинал PDF. Запуск: node e2e/prodorders.e2e.js (RP_PHONE=1 телефон). */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [], rnp_daily_data: [], wb_stocks: [],
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: !!process.env.RP_PHONE, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true } });
        const { page } = env, errs = []; page.on('pageerror', (e) => errs.push(e.message));
        await page.evaluate(() => showTab('rnp'));
        await page.waitForSelector('#rnp-views [data-rv="orders"]', { state: 'attached', timeout: 10000 });
        await page.evaluate(() => document.querySelector('#rnp-views [data-rv="orders"]').click());
        await page.waitForSelector('.po-card', { timeout: 10000 });
        let z = await page.evaluate(() => ({ cards: document.querySelectorAll('.po-card').length, rows: document.querySelectorAll('.po-card tbody tr').length, big: [...document.querySelectorAll('.po-big')].map((e) => e.textContent.replace(/\s/g, '')), pdf: document.querySelector('.po-dl').getAttribute('href'), others: getComputedStyle(document.querySelector('#rnp-prices-pane')).display }));
        assert.strictEqual(z.cards, 4); assert.deepStrictEqual(z.big, ['10000ШТУК', '2000ШТУК', '15000ШТУК', '3000ШТУК']); assert.strictEqual(z.rows, 2 * (9 + 1 + 10 + 1), 'строки: ' + JSON.stringify(z)); assert.ok(/singapur-1/.test(z.pdf)); assert.strictEqual(z.others, 'none');
        const bar = await page.evaluate(() => { const r = (e) => e.getBoundingClientRect(), a = r(document.querySelector('#rnp-orders-pane .rp-subtabs')); return { chips: [...document.querySelectorAll('.po-chip')].map((e) => [e.textContent, Math.round(r(e).top - a.top), Math.round(r(e).height - a.height)]), on: document.querySelector('.po-chip.on').textContent }; });
        assert.deepStrictEqual(bar.chips.map((c) => c[0]), ['12 дек', '19 дек', '22 дек']); assert.strictEqual(bar.on, '12 дек');
        if (!process.env.RP_PHONE) assert.ok(bar.chips.every((c) => Math.abs(c[1]) <= 1 && Math.abs(c[2]) <= 1), 'даты на одной линии со значками: ' + JSON.stringify(bar));
        await page.screenshot({ path: '/tmp/po-1' + (process.env.RP_PHONE ? 'p' : '') + '.png' });
        await page.click('.po-chip[data-g="d22"]');
        await page.waitForFunction(() => [...document.querySelectorAll('.po-c1 img')].every((i) => i.complete), null, { timeout: 8000 });
        z = await page.evaluate(() => ({ t: [...document.querySelectorAll('.po-hd h3')].map((e) => e.textContent), th: [...document.querySelectorAll('.po-card')[0].querySelectorAll('thead th')].map((e) => e.textContent), imgs: [...document.querySelectorAll('.po-c1 img')].every((i) => i.complete && i.naturalWidth > 0) }));
        assert.deepStrictEqual(z.t, ['Лонгслив SKIMS', 'Оверсайз лонгслив']); assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('.po-big')].map((e) => e.textContent.replace(/\s/g, ''))), ['10000ШТУК', '7900ШТУК']); assert.ok(z.imgs, 'фото загрузились');
        await page.screenshot({ path: '/tmp/po-2.png' });
        await page.click('.po-chip[data-g="d19"]');
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('.po-hd h3')].map((e) => e.textContent).join() === 'Костюм-рубашка,Кимоно принт'));
        await page.evaluate(() => location.reload()); await page.waitForTimeout(1500);
        assert.strictEqual(errs.length, 0, 'ошибки страницы: ' + errs.join('; '));
        console.log('prodorders e2e: ok');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
