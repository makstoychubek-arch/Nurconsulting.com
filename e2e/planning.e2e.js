/**
 * РНП → Планирование: список моделей, разделы внутри модели, ввод недели, вывод денег, план для РНП.
 * Запуск: node e2e/planning.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const now = new Date(Date.now() + 3 * 3600e3), mon = add(now.toISOString().slice(0, 10), -((now.getUTCDay() + 6) % 7)), W0 = add(mon, -14);
const blocks = ['Свитер', 'Костюм'].map((t, i) => { const data = {}; for (let w = 0; w < 8; w++) data[add(W0, w * 7)] = { orders: 100 + i * 50, price: 3000, drr: 8 }; return { id: 'b' + i, title: t, nm: String(1001 + i), params: { logi: 60, back: 50, cogs: 700, buyout: 40, comm: 24, dl: 40, dw: 30, dh: 4 }, data, colors: [{ name: 'Чёрный', nm: String(1001 + i), qty: { [W0]: 400 } }] }; });
const arts = [1001, 1002].map((nm, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: nm, name: ['Свитер чёрный', 'Костюм чёрный'][i], category: ['Свитера', 'Костюмы'][i], is_active: true, sort_order: i }));
(async () => {
    const srv = await serve(), br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), errors = [];
    try {
        await Promise.all([false, true].map(async (phone) => {
            const { page, ctx } = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true, is_staff: true }, functions: { 'wb-proxy': async () => ({}) }, tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'Zevina', wb_token_set: true, user_id: ADMIN_ID }], rnp_articles: arts, rnp_plan_sheet: [{ cabinet_id: CAB, data: { blocks }, start_week: W0, updated_at: new Date().toISOString() }] } });
            page.on('pageerror', (e) => errors.push(e.message)); await page.setViewportSize(phone ? { width: 390, height: 800 } : { width: 1500, height: 900 });
            const at = phone ? 'телефон: ' : 'ПК: ', js = (f, a) => page.evaluate(f, a), tap = async (q) => { await js((x) => document.querySelector(x).click(), q); await page.waitForTimeout(120); };
            await js(() => { localStorage.setItem('nr_plan_view', 'sales'); document.getElementById('nr-splash')?.remove(); NrNav.go('rnp', 'planning'); });
            await page.waitForFunction(() => document.querySelectorAll('.pn-blk').length === 2, null, { timeout: 15000 });
            const top = () => js(() => document.querySelector('.pn-row[data-ps-open]').textContent);
            assert.strictEqual(await js(() => document.querySelectorAll('.pn-wt').length), 0, at + 'модели закрыты'); const was = await top();
            await tap('[data-ps-open="b0"]'); assert.ok(await js(() => document.querySelector('.pn-wt tr.now') && document.querySelectorAll('.pn-blk.open').length === 1), at + 'открылись недели, текущая отмечена');
            await js((w) => { const i = document.querySelector(`.ps-in[data-k="orders"][data-w="${w}"]`); i.value = '900'; i.dispatchEvent(new Event('change', { bubbles: true })); }, add(mon, 7));
            assert.notStrictEqual(await top(), was, at + 'ввели заказы: итог в строке модели пересчитан сразу');
            for (const [s, q] of [['sup', '.pn-st'], ['par', '.pn-par'], ['charts', '.pn-bars'], ['colors', '.pn-cs'], ['weeks', '.pn-wt']]) { await tap(`[data-ps-sec="${s}"]`); assert.ok(await js((x) => !!document.querySelector('.pn-in-b ' + x), q), at + 'раздел ' + s); }
            const wide = () => js(() => { const p = document.querySelector('.pn-page').getBoundingClientRect(); return [...document.querySelectorAll('.pn-page > *, .pn-row, .pn-tools')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).map((e) => e.className); });
            assert.deepStrictEqual(await wide(), [], at + '«План продаж» не шире экрана');
            await tap('[data-view="money"]'); assert.ok(await js(() => document.querySelectorAll('.pn-mt .pn-mo').length > 1 && document.querySelectorAll('.pn-bars > div').length > 4 && !document.querySelector('.pn-mt tbody').textContent.includes('NaN')), at + 'вывод денег по месяцам'); assert.deepStrictEqual(await wide(), []);
            await tap('[data-view="rnp"]'); await page.waitForTimeout(400);
            await js(() => { const i = document.querySelector('.rnp-plan-cell input[data-nm="1001"][data-w="2"]'); i.value = '5'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(500);
            const r = await js(() => [document.querySelector('.rnp-plan-cell input[data-nm="1001"][data-w="2"]').closest('td').querySelector('small').textContent, document.querySelector('tr[data-sum="*"]').children[2].textContent, document.querySelector('tr[data-art="1001"] .pn-all').textContent]);
            assert.deepStrictEqual(r, ['35', '35', '35'], at + 'неделя, группа и всего: ' + r); assert.deepStrictEqual(await wide(), []);
            console.log('ok   ' + at + 'модели, разделы, ввод, вывод денег, план для РНП'); await ctx.close();
        }));
        assert.deepStrictEqual(errors, []); console.log('e2e «Планирование»: все проверки прошли');
    } finally { await br.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
