/** Товары → Цены: себестоимость по моделям склейки и по каждому цвету в окне; плашка «нет себестоимости» в РНП. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ARTS = [
    [1, 100, 'костюм_оверсайз_черный', 1300], [2, 100, 'костюм_оверсайз_белый', 1300], [3, 100, 'укороч_костюм_брючный_черный', 1150], [4, 100, 'укороч_костюм_брючный_белый', 1150],
    [5, 200, 'Свитер-айвори', 678], [6, 200, 'Свитер-серый', 678], [7, 300, 'Платье-новое', 0]
];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'a@b.c', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map(([nm, imt, name, cost], i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, name, imt_id: imt, card_title: imt === 100 ? 'Костюм брючный' : imt === 300 ? 'Платье' : 'Свитер вязаный', subject_name: 'Костюмы', is_active: true, sort_order: i, cost_price: cost }))
};
const fields = () => [...document.querySelectorAll('.rp-row')].map((r) => [...r.querySelectorAll('.rp-ring.cs')].map((e) => e.querySelector('span').textContent + '=' + e.querySelector('b').textContent).join(' ')).filter(Boolean).sort();   // строки-плашки Ozon без кружков не считаем

(async () => {
    const srv = await serve(), browser = await chromium.launch();
    try {
        const { page, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'a@b.c', latencyMs: 10, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        await page.evaluate(() => nrOpenRnp('prices'));
        await page.waitForFunction(() => document.querySelectorAll('.rp-row .rp-ring.cs').length === 4, null, { timeout: 10000 });
        assert.deepStrictEqual(await page.evaluate(fields), ['оверсайз=1300 укороч=1150', 'себест.=678', 'себест.=нет']);
        console.log('ok   у оверсайза и укороча свои поля, у склейки из одной модели одно');

        const sent = [];
        page.on('request', (r) => { if (r.method() === 'PATCH' && /rnp_articles/.test(r.url())) sent.push(decodeURIComponent(r.url()) + ' ' + r.postData()); });
        // один цвет внутри модели
        await page.click('.rp-ring.cs[data-cm="укороч"]'); await page.waitForSelector('.nc-g [data-nm="3"]');
        assert.strictEqual(await page.locator('.nc-g label').count(), 2, 'в окне только укороченные');
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/cost.png' });
        await page.fill('.nc-g [data-nm="3"]', '1200'); await page.keyboard.press('Enter');
        assert.deepStrictEqual(await page.evaluate(fields), ['оверсайз=1300 укороч=1150–1200', 'себест.=678', 'себест.=нет'], 'меняется сразу и только один цвет');
        await page.waitForTimeout(400); assert.strictEqual(sent.length, 1);
        assert.ok(/nm_id=in\.\(3\)/.test(sent[0]) && /"cost_price":1200/.test(sent[0]), 'в базу ушёл один артикул: ' + sent[0]);
        console.log('ok   себестоимость одного цвета не трогает остальные');
        await page.click('.rp-ring.cs[data-cm="оверсайз"]'); await page.fill('.nc-all input', '1450'); await page.click('.nru-ft button:last-child'); await page.waitForTimeout(400);
        assert.ok(/оверсайз=1450/.test(String(await page.evaluate(fields))) && /nm_id=in\.\((?:1,2|2,1)\)/.test(sent[1]), 'всем сразу: ' + sent[1]);
        // плашка: у нового артикула нет себестоимости
        await page.evaluate(() => nrOpenRnp('rnp')); await page.waitForSelector('#nr-nocost', { timeout: 6000 });
        assert.ok(/у 1 артикула/.test(await page.textContent('#nr-nocost'))); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/bar.png' });
        await page.evaluate(() => nrOpenRnp('prices')); await page.waitForTimeout(300); assert.ok(await page.isVisible('#nr-nocost'), 'плашка видна и в «Товарах»'); { const b = await page.locator('#nr-nocost').boundingBox(); assert.ok(b.width < 560, 'плашка по содержимому: ' + b.width); }
        await page.click('#nr-nocost .nc-go'); await page.fill('.nc-g [data-nm="7"]', '500'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
        assert.strictEqual(await page.locator('#nr-nocost').count(), 0, 'внесли: плашки нет'); console.log('ok   РНП напоминает о себестоимости, после ввода плашка уходит');
        await page.evaluate(() => nrOpenRnp('prices')); await page.waitForTimeout(400);
        const fit = await page.evaluate(() => [...document.querySelectorAll('.rp-row')].every((r) => r.scrollWidth <= r.clientWidth + 1));
        assert.ok(fit, 'кружки помещаются в строку');
        assert.deepStrictEqual(errors.filter((e) => !/404|favicon/.test(e)), []);
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
