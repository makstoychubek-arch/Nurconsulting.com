/**
 * РНП → Товары: автоцена. Полка в одну строку, плашка «Авто», окно с вкладками «Цена / ↓ Авто / ↑ Авто», выбор цветов, сохранение правил.
 * Запуск: node e2e/price-auto.e2e.js (RP_PHONE=1 для телефона). Снимки: /tmp/price-auto-*.png.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ARTS = [1, 2, 3, 4, 5].map((nm) => ({ nm, imt: 200, title: 'Костюм брючный классический деловой', subj: 'Костюмы' }));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map((a, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: a.nm, name: 'цвет_' + a.nm, imt_id: a.imt, card_title: a.title, subject_name: a.subj, photo_url: null, is_active: true, sort_order: i, cost_price: 1150 })),
    rnp_daily_data: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a.nm, date: new Date(Date.now() + 6 * 3600e3 - 86400e3).toISOString().slice(0, 10), funnel_orders: 3, sales_count: 1 })),
    wb_stocks: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a.nm, quantity: 300 })),
    wb_orders: ARTS.map((a) => ({ cabinet_id: CAB, nm_id: a.nm, order_date: new Date().toISOString(), pw: '3000', fp: '2600' })),
    price_auto_rules: [], price_changes: [],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const calls = [], phone = !!process.env.RP_PHONE;
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            phone, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true },
            functions: { 'wb-proxy': async (b) => { calls.push(b); if (b.action === 'prices_get') return { currency: 'сом', items: ARTS.map((a) => ({ nmID: a.nm, price: 5000, discount: 30, discounted: 3000 + a.nm * 10 })) }; if (b.action === 'prices_set') return { uploadId: 77, count: b.params.items.length }; if (b.action === 'prices_status') return { status: 3, errors: [] }; return {}; } },
        });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        // правила приходят поздно: сохранённое человеком не затирается старым ответом
        await page.route(/rest\/v1\/price_auto_rules/, async (q) => { if (q.request().method() === 'GET') { await new Promise((d) => setTimeout(d, 4000)); return q.fulfill({ json: [] }); } return q.fallback(); });
        await page.evaluate(() => showTab('rnp'));
        await page.waitForSelector('#rnp-views', { state: 'attached', timeout: 10000 });
        await page.evaluate(() => document.querySelector('#rnp-views [data-rv="prices"]').click());
        await page.waitForSelector('.rp-it[data-nm="2"]', { timeout: 10000 });
        await page.waitForFunction(() => !document.querySelector('.rp-it[data-nm="2"] .rp-ld'));
        // полка в одну строку, 4 видно
        const sh = await page.evaluate(() => { const s = document.querySelector('.rp-shelf'), it = s.querySelector('.rp-it'); return { wrap: getComputedStyle(s).flexWrap, ox: getComputedStyle(s).overflowX, w: Math.round(it.getBoundingClientRect().width), sw: Math.round(s.getBoundingClientRect().width), n: s.querySelectorAll('.rp-it').length }; });
        assert.strictEqual(sh.wrap, 'nowrap'); assert.strictEqual(sh.ox, 'auto');
        assert.ok(Math.abs(sh.w * 4 + 18 - sh.sw) <= 6, '4 фото на ширину полки: ' + JSON.stringify(sh));
        console.log('ok   полка: одна строка, 4 фото видно');
        assert.ok(await page.evaluate(() => /Авто выкл/.test(document.querySelector('.rp-auto').textContent)), 'плашка «Авто выкл»');
        // открываем окно через плашку
        await page.click('.rp-auto');
        await page.waitForSelector('#rp-modal .rp-tabs');
        assert.strictEqual(await page.evaluate(() => document.querySelector('.rp-tabs button.on').textContent), '↓ Авто');
        assert.ok(await page.evaluate(() => /себестоимость/i.test(document.querySelector('.rp-guard').textContent)));
        // минимум по умолчанию: 1150 / (0,70 − 0,08) = 1855 → 1900
        assert.ok(await page.evaluate(() => document.querySelector('.rp-rule').textContent.replace(/\s/g, '').includes('1900с')), 'минимум по умолчанию 1900');
        await page.click('.rp-sw[data-rt="down"]');
        assert.ok(await page.evaluate(() => !document.querySelector('.rp-rule').classList.contains('off')), 'правило включилось');
        await page.screenshot({ path: '/tmp/price-auto-down' + (phone ? '-phone' : '') + '.png' });
        await page.click('.rp-tabs button[data-mt="u"]');
        assert.ok(await page.evaluate(() => /Автоповышение/.test(document.querySelector('.rp-rule').textContent)));
        await page.click('.rp-tabs button[data-mt="d"]');
        await page.click('[data-mc="save"]');
        await page.waitForFunction(() => !document.getElementById('rp-modal'));
        assert.ok(await page.evaluate(() => /Авто ↓/.test(document.querySelector('.rp-auto').textContent) && document.querySelector('.rp-auto').classList.contains('on')), 'плашка стала «Авто ↓» сразу');
        await page.waitForTimeout(4200);
        assert.ok(await page.evaluate(() => /Авто ↓/.test(document.querySelector('.rp-auto').textContent)), 'поздний ответ не вернул «Авто выкл»');
        // группу переименовали: правило узнаётся по артикулам и не теряется
        assert.ok(await page.evaluate(() => { const g = RNP.groupsView; RNP.groupsView = () => g().map((x) => ({ ...x, name: x.name + ' новое имя' })); return RNP.groupsView().length > 0; }));
        await page.evaluate(() => { NrRnpPrices.setView('rnp'); NrRnpPrices.setView('prices'); });
        await page.waitForTimeout(500);
        assert.ok(await page.evaluate(() => /новое имя/.test(document.getElementById('rnp-prices-pane').textContent) && /Авто ↓/.test(document.querySelector('.rp-auto').textContent)), 'после переименования группы правило на месте');
        await new Promise((r) => setTimeout(r, 300));
        assert.ok(env.calls.some((c) => c.table === 'price_auto_rules' && c.kind === 'write'), 'правила записаны в базу');
        console.log('ok   правила: окно с вкладками, минимум по умолчанию, сохранение, плашка «Авто ↓»');
        // «Цена»: выбор одного цвета
        await page.click('.rp-row .rp-btn[data-act="price"]');
        assert.ok(await page.evaluate(() => { const t = document.querySelector('#rp-modal .rp-tw'), n = t.nextElementSibling; return t.scrollHeight <= t.clientHeight + 1 && t.querySelector('table').getBoundingClientRect().bottom <= n.getBoundingClientRect().top; }), 'список товаров в окне цены виден целиком');
        await page.waitForSelector('#rp-modal .rp-pick');
        await page.click('#rp-modal .rp-pk[data-pn="3"]');
        assert.ok(await page.evaluate(() => /Выбранные · 1/.test(document.querySelector('#rp-modal .rp-pickh').textContent)), 'выбран один цвет');
        await page.click('#rp-modal [data-pm="down"]');
        await page.fill('#rp-val', '10');
        await page.screenshot({ path: '/tmp/price-auto-price' + (phone ? '-phone' : '') + '.png' });
        assert.ok(await page.evaluate(() => /Применить к 1/.test(document.querySelector('[data-mc="apply"]').textContent)), 'применить к одному цвету');
        await page.click('[data-mc="apply"]');
        await page.waitForFunction(() => !document.getElementById('rp-modal'));
        await new Promise((r) => setTimeout(r, 400));
        const set = calls.find((c) => c.action === 'prices_set');
        assert.ok(set && set.params.items.length === 1 && set.params.items[0].nmID === 3, 'в WB ушёл один цвет: ' + JSON.stringify(set && set.params.items));
        console.log('ok   цена: выбран один цвет, в WB ушёл только он');
        assert.deepStrictEqual(errs, [], 'ошибок страницы нет: ' + errs.join('|'));
        console.log('e2e автоцены: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
