/** РНП → «Финансовый отчёт»: таблица из перенесённых недель и живых дней, расход вносится в отчёте и у артикула, каркас не прыгает. RP_PHONE=1 телефон. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const phone = !!process.env.RP_PHONE, daily = [], sales = [];
for (let n = 0; day(n) >= '2026-08-24'; n++) {
    daily.push({ cabinet_id: CAB, d: day(n), cost_wb: 20000, adv: 0, tot: { realization: 90000, to_transfer: 80000, delivery: 10000, storage: 1000, penalty: 500, deduction: 0, ad_spend: 0 } });
    sales.push({ cabinet_id: CAB, d: day(n), base: 100000, qty: 30 });
}
daily.reverse(); sales.reverse();
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Т', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a1', cabinet_id: CAB, nm_id: 11, name: 'свитер', card_title: 'Свитер', is_active: true, sort_order: 0, cost_price: 500 }],
    rnp_daily_data: Array.from({ length: 20 }, (_, i) => ({ id: i + 1, cabinet_id: CAB, nm_id: 11, date: day(i), orders_count: 5, funnel_orders: 5, orders_sum: 9000, sales_count: 3, sales_sum: 6000, to_transfer: 5000 })),
    dash_fin_daily: daily, fin_sales_daily: sales,
    fin_weeks: [{ cabinet_id: CAB, a: '2025-12-22', b: '2025-12-28', paid: true, v: [500000, 400000, 300000, 50000, 5000, 0, 0, 0, 100000, 0] }],
    fin_expenses: [{ id: 'e1', cabinet_id: CAB, d: day(0), d_to: null, cat: 'give', nm_id: null, amount: 7777, note: 'тест' }],
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, latencyMs: 400, tables, rpcs: { is_super_admin: true } });
        await page.route(/\/rest\/v1\/fin_expenses/, async (q) => {
            const m = q.request().method(), l = tables.fin_expenses;
            if (m === 'GET') return q.fulfill({ json: l });
            if (m === 'DELETE') { const id = new URL(q.request().url()).searchParams.get('id').slice(3), i = l.findIndex((x) => x.id === id); return q.fulfill({ json: i < 0 ? [] : l.splice(i, 1) }); }
            const x = Object.assign({ id: 'n' + l.length }, JSON.parse(q.request().postData())); l.push(x); return q.fulfill({ status: 201, json: { id: x.id } });
        });
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        const row = (n, sel) => page.evaluate(([n, sel]) => { const r = [...document.querySelectorAll(sel + ' tr')].find((x) => (x.querySelector('td') || { textContent: '' }).textContent.trim() === n); return r ? [...r.children].map((c) => c.textContent.replace(/\s/g, '')) : null; }, [n, sel]);
        const box = () => page.evaluate(() => ['.frp-top', '.frp-pills', '.frp-box', '.frp-t thead'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)].join(); }).join(' '));
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); nrOpenRnp('finrep'); });
        await page.waitForSelector('#tab-rnp-finrep.active .frp-t', { timeout: 15000 });
        const first = await box(), sk = await page.evaluate(() => document.querySelectorAll('.frp-w').length);
        await page.waitForTimeout(250); await page.screenshot({ path: '/tmp/finrep-sk.png' });
        await page.waitForFunction(() => !document.querySelector('#frp-host .frp-w'), null, { timeout: 20000 });
        assert.ok(sk > 50, 'пока грузится, в клетках плашки'); assert.strictEqual(await box(), first, 'каркас не сдвинулся');
        assert.strictEqual(await page.evaluate(() => document.getElementById('page-title').textContent), 'РНП – Финансовый отчёт');
        assert.strictEqual((await row('Раздачи', '.frp-t'))[1], '7777');
        assert.ok(await row('Продвижение (реклама)', '.frp-t'), 'продвижение приходит само'); assert.strictEqual(await row('Реклама, внесённая вручную', '.frp-t'), null, 'второй раз рекламу не вычитаем');
        // налог только по настройке РНП: выключен, строки нет; включили, прибыль меньше ровно на него
        const nn = (s) => Number(s.replace('−', '-')), was = nn((await row('ЧИСТАЯ ПРИБЫЛЬ', '.frp-t'))[1]), setTax = (v) => page.evaluate((x) => document.dispatchEvent(new CustomEvent('nr-tax', { detail: x })), v);
        assert.strictEqual(await row('Налог', '.frp-t'), null, 'налог выключен: строки нет');
        await setTax(2); const tx = nn((await row('Налог', '.frp-t'))[1]), rl = nn((await row('К выводу на счёт', '.frp-t'))[1]); assert.ok(Math.abs(tx - rl * 0.02) < 2, 'налог 2% от вывода ' + tx);
        await setTax({ p: 2, f: '2099-01-01', t: '' }); assert.strictEqual(await row('Налог', '.frp-t'), null, 'дата ещё не наступила: налога нет'); await setTax(2);
        assert.ok(Math.abs(was - nn((await row('ЧИСТАЯ ПРИБЫЛЬ', '.frp-t'))[1]) - tx) < 2, 'прибыль меньше на налог'); await setTax(0); assert.strictEqual(await row('Налог', '.frp-t'), null);
        const net0 = (await row('ЧИСТАЯ ПРИБЫЛЬ', '.frp-t'))[1];
        await page.screenshot({ path: '/tmp/finrep' + (phone ? '-m' : '') + '.png' });
        // внести расход: сразу в таблице и в чистой прибыли
        await page.click('#frp-host .frp-add'); await page.waitForSelector('#frp-ov');
        assert.ok(await page.evaluate(() => { const s = getComputedStyle(document.getElementById('frp-ov')); return /blur/.test(s.backdropFilter) && document.querySelector('.frp-md').getBoundingClientRect().right <= innerWidth; }), 'окно с размытым фоном помещается');
        await page.screenshot({ path: '/tmp/finrep-dlg' + (phone ? '-m' : '') + '.png' });
        await page.fill('#frp-sum', '1 500'); await page.click('#frp-ov [data-k="rent"]'); await page.click('#frp-ov [data-yes]');
        assert.strictEqual((await row('Аренда', '.frp-t'))[1], '1500');
        const n = (s) => Number(s.replace('−', '-')); assert.strictEqual(n(net0) - n((await row('ЧИСТАЯ ПРИБЫЛЬ', '.frp-t'))[1]), 1500, 'чистая прибыль уменьшилась на расход');
        for (const v of ['d', 'm', 'w']) { await page.click(`[data-g="view"] [data-k="${v}"]`); assert.ok(await page.evaluate((v) => document.querySelector(`[data-g="view"] [data-k="${v}"]`).getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.frp-t thead th').length > 4, v), v); }
        await page.click('[data-g="per"] [data-k="2025"]'); assert.strictEqual((await row('К выводу на счёт', '.frp-t'))[1], '245000', 'перенесённая неделя');
        assert.strictEqual(await page.evaluate(() => document.querySelector('.frp-ok').getAttribute('aria-pressed')), 'true');
        await page.click('.frp-ok'); assert.strictEqual(await page.evaluate(() => document.querySelector('.frp-ok').getAttribute('aria-pressed')), 'false');
        if (!phone) {
            // в РНП у артикула: нажали на день, внесли, строка обновилась
            await page.evaluate(() => { NrNav.rnpView('general'); }); await page.waitForSelector('#rnp-sheet-tabs [onclick="RNP.openFinRep()"]', { timeout: 20000 });
            await page.waitForFunction(() => [...document.querySelectorAll('#tab-rnp td')].some((x) => x.textContent.trim() === 'Операционные расходы'), null, { timeout: 20000 }).catch(() => {});
            await page.evaluate(() => RNP.pick(11));
            await page.waitForSelector('#tab-rnp .rnp-opx', { state: 'attached', timeout: 20000 });
            await page.evaluate(() => { const l = document.querySelectorAll('#tab-rnp .rnp-opx'); l[l.length - 1].click(); });
            await page.waitForSelector('#frp-ov'); assert.strictEqual(await page.inputValue('#frp-art'), '11');
            await page.fill('#frp-sum', '900'); await page.click('#frp-ov [data-yes]');
            await page.waitForFunction(() => [...document.querySelectorAll('#tab-rnp .rnp-opx')].some((x) => x.textContent.trim() === '900'), null, { timeout: 5000 });
            await page.evaluate(() => { document.querySelector('#tab-rnp .rnp-opx').scrollIntoView({ block: 'center' }); }); await page.screenshot({ path: '/tmp/finrep-rnp.png' });
            await page.click('#rnp-sheet-tabs [onclick="RNP.openFinRep()"]'); await page.click('[data-g="per"] [data-k="all"]');
            assert.strictEqual((await row('Расходы артикулов', '.frp-t'))[1], '900', 'расход артикула дошёл до отчёта');
            await page.evaluate(() => [...document.querySelectorAll('.frp-t [data-e="give"]')].find((x) => /7/.test(x.textContent)).click());
            await page.click('#frp-ov .frp-it button'); await page.click('#frp-ov [data-no]');
            assert.strictEqual((await row('Раздачи', '.frp-t'))[1], '', 'расход удалён');
            await page.reload(); await page.waitForSelector('#tab-rnp-finrep.active .frp-t tr.n', { timeout: 15000 }); await page.waitForTimeout(1500);
            assert.strictEqual((await row('Аренда', '.frp-t'))[1], '1500', 'после обновления страницы остались в отчёте, расход на месте');
            assert.strictEqual((await row('Раздачи', '.frp-t'))[1], '');
        }
        assert.deepStrictEqual(errs, []); console.log('finrep e2e' + (phone ? ' (телефон)' : '') + ': ok');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
