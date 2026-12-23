/** Товары → Юнит: в одной склейке оверсайз и укороч, у каждой модели своё поле себестоимости; одно не затирает другое. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ARTS = [
    [1, 100, 'костюм_оверсайз_черный', 1300], [2, 100, 'костюм_оверсайз_белый', 1300], [3, 100, 'укороч_костюм_брючный_черный', 1150], [4, 100, 'укороч_костюм_брючный_белый', 1150],
    [5, 200, 'Свитер-айвори', 678], [6, 200, 'Свитер-серый', 678]
];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'a@b.c', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map(([nm, imt, name, cost], i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, name, imt_id: imt, card_title: imt === 100 ? 'Костюм брючный' : 'Свитер вязаный', subject_name: 'Костюмы', is_active: true, sort_order: i, cost_price: cost }))
};
const fields = () => [...document.querySelectorAll('.rp-row')].map((r) => [...r.querySelectorAll('.rp-ring.cs')].map((e) => e.querySelector('span').textContent + '=' + e.querySelector('input').value).join(' ')).sort();

(async () => {
    const srv = await serve(), browser = await chromium.launch();
    try {
        const { page, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'a@b.c', latencyMs: 10, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        await page.evaluate(() => nrOpenRnp('prices'));
        await page.waitForFunction(() => document.querySelectorAll('.rp-row .rp-ring.cs').length === 3, null, { timeout: 10000 });
        assert.deepStrictEqual(await page.evaluate(fields), ['оверсайз=1300 укороч=1150', 'себест.=678']);
        console.log('ok   у оверсайза и укороча свои поля, у склейки из одной модели одно');

        const sent = [];
        page.on('request', (r) => { if (r.method() === 'PATCH' && /rnp_articles/.test(r.url())) sent.push(decodeURIComponent(r.url()) + ' ' + r.postData()); });
        await page.fill('.rp-cost-in[data-cm="укороч"]', '1200');
        await page.keyboard.press('Enter');
        assert.deepStrictEqual(await page.evaluate(fields), ['оверсайз=1300 укороч=1200', 'себест.=678'], 'меняется сразу и только укороч');
        await page.waitForTimeout(400);
        assert.strictEqual(sent.length, 1);
        assert.ok(/nm_id=in\.\((?:3,4|4,3)\)/.test(sent[0]) && /"cost_price":1200/.test(sent[0]), 'в базу ушли только укороченные: ' + sent[0]);
        console.log('ok   правка укороча не трогает оверсайз');
        // Набор: пришли свежие цены, Tab ведёт в следующее поле
        await page.click('.rp-cost-in[data-cm="оверсайз"]'); await page.keyboard.press('Control+A'); await page.keyboard.type('14');
        await page.evaluate(() => nrOpenRnp('prices')); await page.waitForTimeout(700);
        await page.keyboard.type('50');
        assert.strictEqual(await page.inputValue('.rp-cost-in[data-cm="оверсайз"]'), '1450', 'набранное не стёрто');
        await page.keyboard.press('Tab'); await page.waitForTimeout(100);
        assert.strictEqual(await page.evaluate(() => document.activeElement.getAttribute('data-cm')), 'укороч', 'курсор в следующем поле');
        assert.ok(/оверсайз=1450/.test(String(await page.evaluate(fields))));
        console.log('ok   свежие данные не стирают набранную себестоимость, Tab ведёт дальше');
        const fit = await page.evaluate(() => [...document.querySelectorAll('.rp-row')].every((r) => r.scrollWidth <= r.clientWidth + 1));
        assert.ok(fit, 'кружки помещаются в строку');
        assert.deepStrictEqual(errors.filter((e) => !/404|favicon/.test(e)), []);
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
