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
            }
            await page.evaluate(() => NrNav.go('rnp', 'prices')); await page.waitForTimeout(2000);
            const over = await page.evaluate(() => [...document.querySelectorAll('.rp-nm')].filter((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1).length);
            assert.strictEqual(over, 0, 'название в своей колонке'); assert.deepStrictEqual(errors, []); await ctx.close();
        }
        console.log('e2e «По артикулам»: все проверки прошли');
    } finally { await br.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
