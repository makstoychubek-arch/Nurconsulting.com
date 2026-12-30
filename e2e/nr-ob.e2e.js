/**
 * Дашборд: блок «Заказы и выкупы по дням» (nr-ob.js). Каркас с первого кадра не прыгает, данные WB и Ozon, период, день, телефон.
 * Запуск: node e2e/nr-ob.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const yIso = () => new Date(Date.now() + 6 * 3600e3 - 864e5).toISOString().slice(0, 10);
const addD = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Источник как у РНП: rnp_orders_daily (заказы WB, продаж там нет), rnp_daily_data (выкупы WB) и ozon_orders_daily (Ozon), по дню {order_date, orders_count, sales_count}
const wbR = [], ozR = [];
for (let i = 0; i < 28; i++) {
    const day = addD(yIso(), -i);
    wbR.push({ nm_id: 1, order_date: day, orders_count: (i % 5) + 1, sales_count: 1 });
    ozR.push({ nm_id: 2, order_date: day, orders_count: (i % 3) + 1, sales_count: Math.floor(((i % 3) + 1) / 2) });
}
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_daily_data: wbR.map((r) => ({ cabinet_id: CAB, nm_id: 1, date: r.order_date, sales_count: r.sales_count })),
};
const inR = (d, f, t) => d >= f && d <= t;
let sumWbO, sumWbS, sumOzO, sumOzS;
const sm = (rows, k, f, t) => rows.filter((r) => inR(r.order_date, f, t)).reduce((x, r) => x + r[k], 0);
const calc = (f, t) => { sumWbO = sm(wbR, 'orders_count', f, t); sumWbS = sm(wbR, 'sales_count', f, t); sumOzO = sm(ozR, 'orders_count', f, t); sumOzS = sm(ozR, 'sales_count', f, t); };

(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const base = 'http://127.0.0.1:' + srv.address().port;
        const mk = async (phone, latency) => openApp(browser, base, { phone, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: latency, tables, rpcs: { is_super_admin: true, rnp_orders_daily: wbR.map((r) => ({ nm_id: r.nm_id, order_date: r.order_date, orders_count: r.orders_count })), ozon_orders_daily: ozR }, functions: { 'wb-proxy': async () => ({}) } });

        // ПК
        let env = await mk(false, 250);
        let page = env.page; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1400, height: 900 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); try { NrMp.set('all'); } catch (_) {} });
        if (process.env.THEME) await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), process.env.THEME);
        // место считаем от начала вкладки: Playwright сам прокручивает страницу к кнопке меню, это не прыжок каркаса
        const geo = () => page.evaluate(() => { const y0 = document.getElementById('tab-dashboard').getBoundingClientRect().top; const r = (s) => { const e = document.querySelector(s); const b = e && e.getBoundingClientRect(); return b ? [Math.round(b.top - y0), Math.round(b.height)] : null; }; return { ob: r('#nr-ob'), sum: r('#nrob-sum'), ch: r('#nrob-chart'), pnl: r('#dash-pnl') }; });
        const rg = await page.evaluate(() => [activeDateFrom, activeDateTo]); calc(rg[0], rg[1]);
        const g0 = await geo();
        assert.ok(g0.ob && g0.ob[1] > 300, 'каркас блока виден сразу: ' + JSON.stringify(g0));
        await page.waitForFunction(() => /\d/.test(document.getElementById('nrob-sum').textContent) && !document.getElementById('nr-ob').classList.contains('nrob-loading'), null, { timeout: 8000 });
        const g1 = await geo();
        if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: process.env.SHOTS + '/ob-pc-' + (process.env.THEME || 'ios') + '.png' }); }
        assert.deepStrictEqual(g1.ob, g0.ob, 'блок не меняет положение и высоту после загрузки данных: ' + JSON.stringify([g0, g1]));
        assert.deepStrictEqual(g1.pnl, g0.pnl, 'карточки под блоком не сдвинулись');
        const txt = await page.evaluate(() => document.getElementById('nrob-sum').textContent.replace(/\s+/g, ' '));
        assert.ok(txt.includes(String(sumWbO + sumOzO).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')), 'итог заказов WB + Ozon: ' + txt + ' ждали ' + (sumWbO + sumOzO));
        // выкупы
        await page.click('#nr-ob [data-k="b"]');
        const txt2 = await page.evaluate(() => document.getElementById('nrob-sum').textContent.replace(/\s+/g, ' '));
        assert.ok(txt2.includes(String(sumWbS + sumOzS)), 'итог выкупов: ' + txt2 + ' ждали ' + (sumWbS + sumOzS));
        assert.deepStrictEqual((await geo()).sum, g1.sum, 'итог при переключении вкладки не меняет высоту');
        await page.click('#nr-ob [data-k="o"]');
        // день: высота зоны итога та же
        const nDays = await page.evaluate(() => document.querySelectorAll('#nrob-chart g[data-i]').length);
        assert.strictEqual(nDays, 28, 'по умолчанию 28 дней: ' + nDays);
        await page.click('#nrob-chart g[data-i="27"]');
        assert.ok(await page.evaluate(() => !!document.querySelector('#nrob-sum .nrob-day')), 'карточка дня появилась сверху');
        assert.deepStrictEqual((await geo()).sum, g1.sum, 'карточка дня той же высоты');
        await page.click('#nrob-sum [data-clr]');
        assert.ok(await page.evaluate(() => !document.querySelector('#nrob-sum .nrob-day')), 'крестик возвращает итог');
        // только Ozon
        await page.evaluate(() => NrMp.set('ozon'));
        await page.waitForTimeout(300);
        const txt3 = await page.evaluate(() => document.getElementById('nrob-sum').textContent.replace(/\s+/g, ' '));
        assert.ok(txt3.includes(String(sumOzO)) && !/WB/.test(txt3), 'при выборе Ozon только Ozon: ' + txt3);
        await page.evaluate(() => NrMp.set('all'));
        // период: 7 дней
        await page.click('#nrob-chip');
        assert.ok(await page.evaluate(() => !document.getElementById('nrob-menu').hidden), 'меню периода открылось');
        assert.ok(await page.evaluate(() => document.querySelectorAll('#nrob-menu .nrob-cal button[data-d]').length >= 28), 'внизу календарь');
        await page.click('#nrob-menu [data-n="7"]');
        await page.waitForFunction(() => document.getElementById('nrob-chipt').textContent === '7 дней');
        await page.waitForFunction(() => document.querySelectorAll('#nrob-chart g[data-i]').length === 7, null, { timeout: 4000 });
        const days7 = await page.evaluate(() => document.querySelectorAll('#nrob-chart g[data-i]').length);
        assert.strictEqual(days7, 7, 'на графике 7 дней: ' + days7);
        assert.deepStrictEqual((await geo()).ob, g0.ob, 'после смены периода блок той же высоты');
        // календарь: свой период
        await page.click('#nrob-chip');
        const a = addD(yIso(), -5), z = addD(yIso(), -2);
        // последняя неделя месяца не уходит под блок ниже (31 декабря 2026)
        assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#nrob-menu [data-d]')].filter((x) => { const q = x.getBoundingClientRect(), e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return q.bottom < innerHeight && !(e && (e === x || x.contains(e))); }).map((x) => x.textContent)), [], 'все дни календаря нажимаются');
        const monthOk = await page.evaluate(([a, z]) => !!document.querySelector('#nrob-menu [data-d="' + a + '"]') && !!document.querySelector('#nrob-menu [data-d="' + z + '"]'), [a, z]);
        if (monthOk) {
            await page.click('#nrob-menu [data-d="' + a + '"]'); await page.click('#nrob-menu [data-d="' + z + '"]');
            await page.waitForFunction(() => document.querySelectorAll('#nrob-chart g[data-i]').length === 4, null, { timeout: 4000 });
        }
        assert.ok(await page.evaluate(() => getComputedStyle(document.getElementById('header-date-chip-wrap')).display === 'none'), 'верхняя дата на ПК скрыта');
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        await env.page.context().close();

        // телефон
        env = await mk(true, 250); page = env.page; const errs2 = []; page.on('pageerror', (e) => errs2.push(String(e)));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); try { NrMp.set('all'); } catch (_) {} });
        await page.waitForFunction(() => /\d/.test(document.getElementById('nrob-sum').textContent) && !document.getElementById('nr-ob').classList.contains('nrob-loading'), null, { timeout: 8000 });
        await page.evaluate(() => { const set = (s, t) => { const e = document.querySelector(s); if (e) { e.textContent = t; e.classList.remove('nr-skel'); } }; set('#m-orders-sum', '6 275 018 ₽'); set('#m-orders-count', '1 229 шт'); set('#pnl-profit', '317 975 ₽'); });
        await page.waitForTimeout(800);
        const ph = await page.evaluate(() => { const ob = document.getElementById('nr-ob').getBoundingClientRect(); const md = document.getElementById('nr-md'); return { obTop: Math.round(ob.top), obH: Math.round(ob.height), mdBelow: md ? md.getBoundingClientRect().top >= ob.bottom - 1 : null, hero: !!document.querySelector('#nr-md .nmd-hero'), sw: document.documentElement.scrollWidth, chip: Math.round(document.getElementById('nrob-chip').getBoundingClientRect().bottom - document.querySelector('#nr-ob .nrob-tabs').getBoundingClientRect().top) }; });
        assert.ok(ph.obH > 280, 'блок виден на телефоне: ' + JSON.stringify(ph));
        assert.ok(ph.mdBelow !== false, 'прежние карточки под блоком');
        assert.ok(!ph.hero, 'старой верхней карточки заказов нет');
        assert.ok(ph.sw <= 390, 'без горизонтальной прокрутки: ' + ph.sw);
        assert.ok(ph.chip <= 50, 'вкладки и кнопка периода в одной строке: ' + ph.chip);
        // «Кабинеты» живут на одном вчерашнем дне: при возврате график снова за 28 дней, а не за тот один день
        await page.evaluate(() => { showTab('cabinets-hub'); NrOb.refresh(); }); await page.waitForTimeout(300);
        await page.evaluate(() => showTab('dashboard'));
        await page.waitForFunction(() => document.querySelectorAll('#nrob-chart g[data-i]').length === 28, null, { timeout: 4000 });
        assert.deepStrictEqual(errs2, [], 'нет ошибок страницы (телефон)');
        console.log('e2e блок «Заказы и выкупы»: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
