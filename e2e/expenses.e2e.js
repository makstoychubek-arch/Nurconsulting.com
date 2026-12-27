/** «Логистика → Расходы»: внесли строку, она сразу в таблице, в РНП, в отчёте и в прибыли дашборда; рубли по курсу, удаление вторым нажатием,
 *  F5 оставляет на месте. База без новых граф запись не теряет. RP_PHONE=1 телефон, SHOT=папка снимки. node e2e/expenses.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + (n ? 3 : 6) * 3600e3 - n * 864e5).toISOString().slice(0, 10), phone = !!process.env.RP_PHONE, K = 1000;
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Т', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a1', cabinet_id: CAB, nm_id: 11, name: 'свитер', is_active: true, sort_order: 0, cost_price: 500 }],
    rnp_daily_data: Array.from({ length: 20 }, (_, i) => ({ id: i + 1, cabinet_id: CAB, nm_id: 11, date: day(i), orders_count: 5, funnel_orders: 5, orders_sum: 9000, sales_count: 3, sales_sum: 6000, to_transfer: 5000 })),
    dash_fin_daily: Array.from({ length: 60 }, (_, i) => ({ cabinet_id: CAB, d: day(60 - i), cost_wb: 20 * K, cost_oz: 0, adv: 0, wb: { adv: 0, tot: { realization: 90 * K, to_transfer: 80 * K, delivery: 10 * K, storage: K, penalty: 0, deduction: 0, ad_spend: 0 } }, oz: null })),
    fin_expenses: [{ id: 'e1', cabinet_id: CAB, d: day(2), d_to: null, cat: 'give', nm_id: null, amount: 7777, note: 'старый' }],
};
(async () => {
    const srv = await serve(), b = await chromium.launch(), base = 'http://127.0.0.1:' + srv.address().port;
    try {
        const { page } = await openApp(b, base, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, latencyMs: 300, tables, rpcs: { is_super_admin: true } });
        let old = false; const posts = [];
        await page.route(/\/rest\/v1\/fin_expenses/, async (q) => {
            const m = q.request().method(), l = tables.fin_expenses; await new Promise((r) => setTimeout(r, 300));
            if (m === 'GET') return q.fulfill({ json: l });
            if (m === 'DELETE') { const id = new URL(q.request().url()).searchParams.get('id').slice(3), i = l.findIndex((x) => x.id === id); return q.fulfill({ json: i < 0 ? [] : l.splice(i, 1) }); }
            const x = JSON.parse(q.request().postData()); posts.push(x);
            if (old && 'item' in x) return q.fulfill({ status: 400, json: { code: 'PGRST204', message: "Could not find the 'item' column" } });
            const n = Object.assign({ id: 'n' + (l.length + posts.length) }, x); l.push(n); return q.fulfill({ status: 201, json: { id: n.id } });
        });
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        if (!phone) await page.setViewportSize({ width: 1500, height: 900 });
        const rows = () => page.$$eval('.xp-t tbody tr', (l) => l.map((r) => [...r.cells].map((c) => c.textContent.replace(/\u00a0/g, ' '))));
        const shot = async (n) => { if (process.env.SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.SHOT + '/' + n + (phone ? '-m' : '') + '.png' }); } };
        await page.evaluate(() => { ['nr-splash', 'nr-snow'].forEach((i) => document.getElementById(i)?.remove()); });
        await page.waitForTimeout(1500);
        const profit = () => page.evaluate(() => Number((document.querySelector('#tm-big b')?.textContent || '').replace('−', '-').replace(/[^\d-]/g, '')));
        await page.waitForFunction(() => document.querySelector('#tm-big b'), null, { timeout: 10000 }); await page.waitForTimeout(900);
        const p0 = await profit(); assert.ok(p0 > 0, 'прибыль на дашборде ' + p0);
        await page.evaluate(() => NrNav.go('goods-groups', 'exp'));
        await page.waitForSelector('#gg-view-exp .xp-t'); const geo = () => page.evaluate(() => ['.xp-top', '.xp-add'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }).join(' '));
        const g0 = await geo(); await page.waitForFunction(() => /старый/.test(document.querySelector('.xp-t').textContent)); assert.strictEqual(await geo(), g0, 'каркас не двигается');
        assert.strictEqual(await page.evaluate(() => document.getElementById('page-title').textContent), 'Логистика – Расходы');
        assert.strictEqual(await page.evaluate(() => document.getElementById('gg-view-tasks').hidden && [...document.querySelectorAll('.tab-content.active')].length === 1), true, 'задач на экране нет');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'нет прокрутки вбок');
        const open = async () => { if (!await page.$('#xp-ov')) await page.click('.xp-add'); }, close = async () => { await page.keyboard.press('Escape'); assert.ok(!await page.$('#xp-ov'), 'Esc закрывает окно'); };
        await open(); const fit = await page.evaluate(() => { const q = (n) => document.querySelector('#xp-ov [name="' + n + '"]').getBoundingClientRect(), d = q('d'), a = q('art'), f = document.querySelector('.xp-f').getBoundingClientRect(); return d.right < a.left && Math.abs(d.top - a.top) < 2 && Math.abs(d.height - a.height) < 2 && f.top >= 0 && f.bottom <= innerHeight && f.left >= 0 && f.right <= innerWidth; }); assert.ok(fit, 'дата и статья рядом, окно целиком на экране'); await shot('exp-form');
        const add = async (o) => { await open(); for (const [k, v] of Object.entries(o)) await page.fill(`.xp-f [name="${k === 'item' ? 'art' : k}"]`, v); await page.click('.xp-go'); };
        // вчерашний расход: сразу в таблице, поля очищены
        await add({ d: day(1), item: 'Образцы', who: 'Цех', sum: '5 300', note: 'проба' });
        assert.deepStrictEqual((await rows())[0].slice(1, 8), ['Образцы', 'Цех', '', '', '5 300', '5 300', 'проба'], 'строка сразу'); assert.strictEqual(await page.inputValue('.xp-f [name="sum"]'), '');
        assert.strictEqual((await rows())[0][8], 'Весь кабинет'); assert.deepStrictEqual(await page.$$eval('.xp-f [name="nm"] option', (l) => l.map((x) => x.textContent)), ['Весь кабинет', 'свитер'], 'куда записать'); await shot('exp-form');
        await page.click('[data-cur="rub"]'); await add({ d: day(0), item: 'Карго', sum: '400', rate: '1,16' });
        assert.deepStrictEqual((await rows())[0].slice(3, 7), ['1,16', '400', '', '464'], 'рубли по курсу');
        assert.ok(/Сегодня\s*464/.test(await page.textContent('.xp-sum'))); await close(); await shot('exp'); await open();
        await page.waitForTimeout(500); const n0 = posts.length; await page.click('[data-cur="som"]'); await page.fill('.xp-f [name="sum"]', ''); await page.fill('.xp-f [name="art"]', 'Карго'); await page.click('.xp-go'); await page.waitForTimeout(100); assert.strictEqual(posts.length, n0, 'без суммы не пишем');
        await add({ item: 'РК баланс', sum: '500' }); await page.waitForTimeout(100); assert.strictEqual(posts.length, n0, 'реклама второй раз не вносится'); await close();
        // дашборд: прибыль меньше ровно на расходы периода (по вчера)
        await page.waitForTimeout(500); await page.evaluate(() => showTab('dashboard')); await page.waitForTimeout(900); assert.strictEqual(p0 - await profit(), 5300, 'прибыль дашборда'); await shot('exp-dash');
        if (!phone) {
            assert.ok(/Расходы/.test(await page.textContent('#tm-rows')), 'расходы видны отдельной строкой');
            await page.evaluate(() => { nrOpenRnp('rnp'); }); await page.waitForFunction(() => [...document.querySelectorAll('#tab-rnp .rnp-opx')].some((x) => /^5.?300$/.test(x.textContent.trim())), null, { timeout: 20000 });
            const sub = () => page.$$eval('#tab-rnp .rnp-opx-sub', (l) => l.map((r) => r.cells[0].textContent.trim() + ':' + [...r.cells].slice(2).map((c) => c.textContent.replace(/\D/g, '')).filter(Boolean).join('/')));
            const s1 = await sub(); assert.ok(s1.some((x) => /^Образцы:5300/.test(x)) && s1.some((x) => /^Раздачи:7777/.test(x)), 'в РНП видно, куда ушло: ' + s1);
            await page.evaluate(() => RNP.pick(11)); await page.waitForFunction(() => /Общие на кабинет/.test(document.querySelector('#tab-rnp').textContent), null, { timeout: 8000 });
            const s2 = await sub(); assert.ok(s2.length === 1 && /5300/.test(s2[0]), 'у артикула общие расходы кабинета отдельной строкой: ' + s2); await shot('exp-rnp');
            await page.evaluate(() => nrOpenRnp('finrep')); await page.waitForFunction(() => [...document.querySelectorAll('.frp-t tr.e')].some((r) => /Прочие/.test(r.textContent) && /5.?764/.test(r.textContent)), null, { timeout: 15000 }); await page.waitForTimeout(900);
        }
        await page.evaluate(() => NrNav.go('goods-groups', 'exp')); await page.waitForTimeout(400);
        await page.click('.xp-t tbody tr:first-child .x button'); assert.strictEqual((await rows())[0][9], 'Удалить?'); await page.click('.xp-t tbody tr:first-child .x button');
        assert.strictEqual((await rows())[0][1], 'Образцы', 'удалён вторым нажатием');
        old = true; await add({ d: day(0), item: 'Текшер', who: 'А', sum: '1000', note: 'б' }); await page.waitForTimeout(900);
        assert.strictEqual(tables.fin_expenses.at(-1).note, 'Текшер · А · б', 'старая база: статья в комментарии'); assert.ok(!('item' in posts.at(-1)));
        await close(); // внесли с другого устройства: при повторном открытии страницы строка видна
        tables.fin_expenses.push({ id: 'z9', cabinet_id: CAB, d: day(0), d_to: null, cat: 'pay', nm_id: null, amount: 99, note: 'чужой' }); await page.evaluate(() => NrNav.go('goods-groups', 'tasks')); await page.evaluate(() => NrNav.go('goods-groups', 'exp'));
        await page.waitForFunction(() => /чужой/.test(document.querySelector('.xp-t').textContent), null, { timeout: 5000 });
        await page.reload(); await page.waitForSelector('#gg-view-exp:not([hidden]) .xp-t tbody tr td', { timeout: 15000 }); await page.waitForTimeout(1200);
        assert.ok((await rows()).some((r) => r[1] === 'Образцы'), 'после F5 на месте'); assert.strictEqual(await page.evaluate(() => document.getElementById('page-title').textContent), 'Логистика – Расходы');
        await page.evaluate(() => NrNav.go('goods-groups', 'tasks')); await page.waitForTimeout(300); assert.ok(await page.evaluate(() => document.getElementById('gg-view-exp').hidden && !document.getElementById('gg-view-tasks').hidden));
        assert.deepStrictEqual(errs, []); console.log('expenses e2e' + (phone ? ' (телефон)' : '') + ': ok');
    } finally { await b.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
