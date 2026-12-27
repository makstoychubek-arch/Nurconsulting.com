/** РНП «По артикулам»: суммы за период видны целиком (и с плашкой), «лучший» и «худший» это артикулы, а не «ИТОГ»; длинное название в «Товарах» не ложится на фото. Запуск: node e2e/byart.e2e.js (после npm run build). Скриншоты: SHOT=префикс */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const NAMES = ['Кимоно-принт', 'СингапурскоеПлатьеБезПробеловИДефисовОченьДлинноеНазвание', 'Гипюр', 'Лонгслив', 'Свитер'];
(async () => {
    const srv = await serve(), br = await chromium.launch();
    try {
        for (const phone of [false, true]) {
            const { page, ctx, errors } = await openApp(br, 'http://127.0.0.1:' + srv.address().port, {
                phone, userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true, is_staff: true }, functions: { 'wb-proxy': async () => ({}) },
                tables: {
                    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'К', wb_token_set: true, user_id: ADMIN_ID }],
                    rnp_articles: NAMES.map((n, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: 1001 + i, name: n, vendor_code: n, category: n, is_active: true, cost_price: 700, sort_order: i })),
                    rnp_daily_data: NAMES.flatMap((_, i) => Array.from({ length: 30 }, (_, d) => ({ id: i * 100 + d + 1, cabinet_id: CAB, nm_id: 1001 + i, date: day(d), orders_count: 10 + i, orders_sum: 388888 - i * 90000, sales_count: 6, sales_sum: 30000 + i * 5000 }))),
                    advertising_daily_stats: Array.from({ length: 30 }, (_, d) => ({ id: 'x' + d, cabinet_id: CAB, campaign_id: 1, stat_date: day(d), views: 100, clicks: 9, spend: 400, data: { apps: [{ nms: NAMES.map((_, i) => ({ nmId: 1001 + i, views: 100, clicks: 9, sum: 120, orders: 1, atbs: 2 })) }] } })),
                },
            });
            await page.waitForTimeout(3000); await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); NrNav.go('rnp', 'rnp'); });
            await page.waitForTimeout(1500); if (!phone) { // на телефоне вида «По артикулам» нет
            await page.evaluate(() => RNP.pick('byart')); await page.waitForTimeout(2500);
            const r = await page.evaluate(() => {
                const t = document.querySelector('.rnp-byart'), n = t.querySelectorAll('thead th').length;
const w = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }; // ширина самих цифр, а не их обрезанной коробки
                const cut = [...t.querySelectorAll('tbody td .rnp-num')].filter((e) => { const b = e.closest('.rnp-hvs') || e.closest('td'), x = w(e), y = b.getBoundingClientRect(); return x.width && (x.right > y.right + 0.6 || x.left < y.left - 0.6 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline'); }).map((e) => e.textContent);
                const row = [...t.querySelectorAll('tbody tr')].find((x) => /^Сумма заказов/i.test(x.textContent.trim())), td = [...row.querySelectorAll('td')];
                const th = [...t.querySelectorAll('thead th')].slice(1).map((x) => Math.round(x.getBoundingClientRect().left)), c = td.slice(-(n - 1)).map((x) => Math.round(x.getBoundingClientRect().left));
                return { cut, roles: td.map((x) => x.dataset.hr || '').slice(-(n - 1)), txt: td.map((x) => x.textContent.trim()), th, c };
            });
            console.log(JSON.stringify(r)); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '.png' });
            assert.deepStrictEqual(r.cut, [], 'числа целиком'); assert.deepStrictEqual(r.th, r.c, 'шапка над своими колонками');
            assert.strictEqual(r.roles[r.roles.length - 1], '', '«ИТОГ» не участвует'); assert.strictEqual(r.roles.filter((x) => x === 'pos').length, 1, 'лучший артикул один'); assert.strictEqual(r.roles.filter((x) => x === 'neg').length, 1, 'худший артикул один');
            // выбор в полосе остаётся на той же странице и оставляет только эти колонки
            const cols = () => page.evaluate(() => ({ t: document.querySelector('.rnp-vpill .rnp-sheet-tab.active').getAttribute('aria-label'), n: document.querySelectorAll('.rnp-byart th.rnp-byart-th').length, on: document.querySelectorAll('.rnp-sheet-tab[data-nm].active').length, all: document.querySelector('.rnp-all-btn').classList.contains('active'), w: Math.round(document.querySelector('.rnp-byart-total-th').getBoundingClientRect().width) }));
            const click = async (q) => { await page.evaluate((x) => document.querySelector(x).click(), q); await page.waitForTimeout(500); return cols(); };
            const A = 'Общее по артикулам', w = (await cols()).w;
            assert.deepStrictEqual(await cols(), { t: A, n: 5, on: 0, all: true, w });
            assert.deepStrictEqual(await click('.rnp-cat-group .rnp-cat-sigma'), { t: A, n: 1, on: 1, all: false, w }, 'группа');
            assert.deepStrictEqual(await click('.rnp-sheet-tab[data-nm]:not(.active)'), { t: A, n: 2, on: 2, all: false, w }, 'плюс артикул');
            await page.evaluate(() => RNP.pick('logi')); await page.waitForTimeout(900);
            assert.deepStrictEqual(await cols(), { t: 'Логистика', n: 2, on: 2, all: false, w }, '«Логистика»: тот же выбор, та же ширина «ИТОГ»');
            const lg = await page.evaluate(() => { const f = (q) => { const e = document.querySelector('.rnp-lg ' + q), c = getComputedStyle(e); return [e.getBoundingClientRect().width, c.fontSize].join(); }; return { m: f('td.rnp-metric-col'), th: f('th.rnp-byart-th'), im: !!document.querySelector('.rnp-lg .rnp-byart-img'), old: document.querySelectorAll('[class*="lg-gn"]').length }; });
            await page.evaluate(() => RNP.pick('byart')); await page.waitForTimeout(900);
            const ba = await page.evaluate(() => { const f = (q) => { const e = document.querySelector('.rnp-byart ' + q), c = getComputedStyle(e); return [e.getBoundingClientRect().width, c.fontSize].join(); }; return { m: f('td.rnp-metric-col'), th: f('th.rnp-byart-th') }; });
            assert.deepStrictEqual([lg.m, lg.th, lg.old], [ba.m, ba.th, 0], 'размеры «Логистики» те же, что «По артикулам»');
            assert.deepStrictEqual(await click('.rnp-all-btn'), { t: A, n: 5, on: 0, all: true, w }, '«Общее» снимает выбор');
            // готовый вид возвращается тем же кадром, без задержки
            const fast = await page.evaluate(async () => { const w = (n) => new Promise((r) => setTimeout(r, n)); RNP.pick('general'); await w(900); RNP.pick('byart'); const a = !!document.querySelector('#rnp-sheet-body .rnp-byart'); RNP.pick('general'); const b = !!document.querySelector('#rnp-sheet-body .rnp-byart'); await w(900); RNP.pick('byart'); await w(900); return [a, b, document.querySelectorAll('#rnp-sheet-body .rnp-table-scroll').length]; });
            assert.deepStrictEqual(fast, [true, false, 1], 'переключение вида в том же кадре: ' + fast);
            // новый период: пока реклама и финансы едут, плашки, а не нули
            const zero = await page.evaluate(async ([a, b]) => { let bad = 0, sk = 0; const t0 = Date.now(); const row = () => [...document.querySelectorAll('.rnp-byart tbody tr')].find((x) => /^Расход/.test(x.textContent.trim())); nrSetPeriod(a, b); while (Date.now() - t0 < 4000) { const r = row(), wait = document.querySelector('#rnp-sheet-body[data-rnp-wait], html.nr-period-busy'); if (r && !wait) { if (r.querySelector('.rnp-lsk')) sk++; else if (/^Расход\s*0/.test(r.textContent.trim())) bad++; } await new Promise((q) => setTimeout(q, 20)); } return { bad, sk, end: row().textContent.replace(/\s+/g, ' ').trim() }; }, [day(12), day(2)]);
            assert.ok(zero.bad === 0 && /[1-9]/.test(zero.end), 'нулей во время загрузки нет: ' + JSON.stringify(zero));
            }
            await page.evaluate(() => NrNav.go('rnp', 'prices')); await page.waitForTimeout(2000);
            if (!phone) { const at = () => page.evaluate(() => document.getElementById('tab-rnp').className); const was = await at(); await page.evaluate(() => { document.querySelector('.rp-it .rp-ph').click(); document.querySelector('.rp-nm').click(); }); await page.waitForTimeout(400); assert.strictEqual(await at(), was, 'нажатие на фото в «Товарах» не уводит в РНП'); }
            const over = await page.evaluate(() => [...document.querySelectorAll('.rp-nm')].filter((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1).length);
            assert.strictEqual(over, 0, 'название в своей колонке'); assert.deepStrictEqual(errors, []); await ctx.close();
        }
        console.log('e2e «По артикулам»: все проверки прошли');
    } finally { await br.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
