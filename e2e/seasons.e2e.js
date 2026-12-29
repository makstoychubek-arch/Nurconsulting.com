/** Товары → Сезоны: плитки по сезонам, одна строка названия, переход в РНП и «← Сезоны» назад. Запуск: node e2e/seasons.e2e.js (RP_PHONE=1 телефон). */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const ARTS = [[1, 'свитер а', 'Свитер оверсайз вязаный'], [2, 'свитер б', 'Свитер оверсайз вязаный'], [3, 'кимоно принт бежка короткий', 'Костюм кимоно'], [4, 'бомбер бежевый', 'Бомбер куртка'], [5, 'костюм_оверсайз_серый', 'Костюм брючный классический оверсайз']];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map((a, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: a[0], name: a[1], imt_id: 100 + i, card_title: a[2], subject_name: 'x', photo_url: null, is_active: true, sort_order: i, cost_price: 100 })),
    rnp_daily_data: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a[0], date: new Date(Date.now() - 86400e3).toISOString().slice(0, 10), funnel_orders: 3, sales_count: 1 })),
    wb_stocks: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a[0], quantity: 100 })),
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: !!process.env.RP_PHONE, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true } });
        const { page } = env, errs = []; page.on('pageerror', (e) => errs.push(e.message));
        await page.evaluate(() => localStorage.setItem('nr_season_cur', JSON.stringify({ s: 'Весна', at: ['Зима', 'Весна', 'Лето', 'Осень'][Math.floor((new Date().getMonth() + 1) % 12 / 3)] })));
        await page.evaluate(() => showTab('rnp'));
        await page.waitForSelector('#rnp-views [data-rv="seasons"]', { state: 'attached', timeout: 10000 });
        await page.evaluate(() => document.querySelector('#rnp-views [data-rv="seasons"]').click());
        await page.waitForSelector('.ss-sb', { timeout: 10000 });
        // Запомнен «Весна», а моделей в ней нет: открыт сезон, где они есть; выбранный руками пустой остаётся
        await page.waitForSelector('.ss-card[data-f]'); await page.click('.ss-sb[data-s="Весна"]'); await page.waitForSelector('.ss-empty');
        await page.click('.ss-sb[data-s="Зима"]');
        await page.waitForSelector('.ss-card[data-f="Свитер"]');
        const z = await page.evaluate(() => { const c = document.querySelector('.ss-card[data-f="Свитер"]'); return { n: c.querySelectorAll('.ss-cols img').length, st: c.querySelector('.ss-st').textContent, one: c.querySelector('.ss-cn').scrollWidth <= c.querySelector('.ss-cn').clientWidth, h: c.querySelector('.ss-cn').getBoundingClientRect().height }; });
        assert.strictEqual(z.n, 2, 'два цвета: ' + JSON.stringify(z)); assert.ok(/200/.test(z.st.replace(/\s/g, '')), 'остаток группы 200: ' + z.st); assert.ok(z.one && z.h < 24, 'название в одну строку');
        await page.click('.ss-sb[data-s="Лето"]');
        assert.ok(await page.evaluate(() => !!document.querySelector('.ss-card[data-f="Кимоно принт, короткое"]')), 'кимоно летом');
        await page.screenshot({ path: '/tmp/seasons.png' });
        await page.click('.ss-card[data-f="Кимоно принт, короткое"]');
        await page.waitForSelector('#ss-back', { timeout: 5000 });
        assert.ok(await page.evaluate(() => !document.querySelector('#tab-rnp').classList.contains('ss-on')), 'ушли в РНП');
        await page.click('#ss-back');
        await page.waitForSelector('.ss-sb.on[data-s="Лето"]');
        assert.ok(await page.evaluate(() => !document.querySelector('#ss-back')), 'кнопка назад убрана');
        await page.reload(); await page.waitForSelector('#rnp-seasons-pane .rp-subtabs button.on[data-vw="seasons"]', { timeout: 15000 });
        await page.waitForTimeout(1500);
        assert.ok(await page.evaluate(() => { const p = document.querySelector('#rnp-seasons-pane'); return p.offsetParent && document.querySelector('.ss-sb.on[data-s="Лето"]'); }), 'после обновления остались на «Сезонах»');
        await page.screenshot({ path: '/tmp/seasons-f5.png' });
        assert.strictEqual(errs.length, 0, 'ошибки страницы: ' + errs.join('; '));
        console.log('seasons e2e: ok');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
