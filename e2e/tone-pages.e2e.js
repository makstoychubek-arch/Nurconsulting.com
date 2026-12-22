/**
 * Обход страниц: шапка GTIN на телефоне в одну строку, рамка первого фото не срезана, окончательный прочерк в рекламе не мигает загрузкой,
 * плашки и «ИТОГ» в ABC одного тона, в таблицах нет зелёной заливки таблицы Google.
 * Запуск: node e2e/tone-pages.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 864e5).toISOString().slice(0, 10), nms = [1001, 1002];
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        await Promise.all([false, true].map(async (phone) => {
            const tag = phone ? 'телефон: ' : 'ПК: ';
            const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
                phone, userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) },
                tables: {
                    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
                    cabinets: [{ id: CAB, name: 'К', wb_token_set: true, user_id: ADMIN_ID }],
                    rnp_articles: nms.map((nm, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, name: 'Пижама ' + i, card_title: 'Пижама', category: 'Пижамы', is_active: true, cost_price: 500, sort_order: i })),
                    rnp_daily_data: nms.flatMap((nm) => Array.from({ length: 40 }, (_, d) => ({ id: nm * 100 + d, cabinet_id: CAB, nm_id: nm, date: day(d), orders_count: 10, orders_sum: 50000, sales_count: 6, sales_sum: 30000 }))),
                    gtin_codes: [1, 2, 3].map((k) => ({ cabinet_id: CAB, gtin: '0466000000000' + k, brand: 'Б', name: 'Пижама', variant: 'ч' })),
                    adv_campaigns: [{ id: 'u1', cabinet_id: CAB, advert_id: 901, campaign_id: 901, name: 'РК', status: 9, type: 9, nm_ids: nms }],
                },
            });
            const go = async (t, s, sel) => { await page.evaluate(([a, b]) => NrNav.go(a, b), [t, s]); await page.waitForSelector(sel, { timeout: 12000 }); await page.waitForTimeout(400); };
            await go('rnp', 'gtin', '.gt-t td');
            const g = await page.evaluate(() => ({ h: Math.max(...[...document.querySelectorAll('.gt-t th')].map((x) => x.getBoundingClientRect().height)), n: document.querySelector('.gt-n').textContent }));
            assert.ok(g.h < 40, tag + 'шапка GTIN в одну строку: ' + g.h); assert.strictEqual(g.n, '3 кода');
            await go('rnp', 'prices', '.rp-shelf .rp-it .rp-ph');
            const cut = await page.evaluate(() => { const s = document.querySelector('.rp-shelf'); return s.querySelector('.rp-ph').getBoundingClientRect().left - s.getBoundingClientRect().left; });
            assert.ok(cut >= 2, tag + 'рамка первого фото видна слева: ' + cut);
            await go('analytics', 'abc', '.an2-tr .an2-sc');
            const a = await page.evaluate(() => { const b = (q) => getComputedStyle(document.querySelector('.an2-tr ' + q)); return { sc: b('.an2-sc').backgroundColor, tot: b('.an2-r[data-sec] .an2-tot').backgroundColor, r: b('.an2-sc').borderTopLeftRadius }; });
            assert.ok(a.sc === a.tot && a.r === '8px', tag + 'ABC: плашки и «ИТОГ» одного тона, углы круглые: ' + JSON.stringify(a));
            await go('advertising', 'ads', '#ads-hq-kpi-drr[data-nr-ready]');
            const k = await page.evaluate(() => { const e = document.getElementById('ads-hq-kpi-drr'); return e.textContent.trim() + '|' + e.classList.contains('nr-skel'); });
            assert.strictEqual(k, '—|false', tag + '«нет данных» не выглядит как загрузка');
            console.log('ok   ' + tag + 'GTIN, полка фото, ABC, показатели рекламы');
        }));
        const fs = require('fs'), css = ['dashboard.html', 'rnp-extra.css', 'nr-mono.css'].map((f) => fs.readFileSync(__dirname + '/../' + f, 'utf8')).join('');
        assert.ok(!/#(d9ead3|93c47d|b6d7a8|c4dcb9|274e13)|rgba\((147, 196, 125|217, 234, 211)/i.test(css), 'зелёной палитры таблицы Google в стилях нет');
        console.log('ok   зелёной палитры таблицы Google в стилях нет');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
