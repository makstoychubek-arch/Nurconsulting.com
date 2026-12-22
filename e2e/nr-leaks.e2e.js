/**
 * «Где теряешь деньги» (ПК): 5 строк, красная при росте доли выше порога, каркас не прыгает, «?» и топ-10 артикулов, на телефоне скрыт.
 * Запуск: node e2e/nr-leaks.e2e.js (после npm run build). Скриншоты: SHOTS=папка
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], rnp_articles: [{ id: 'a1', cabinet_id: CAB, nm_id: 101, name: 'костюм_беж', cost_price: 1 }, { id: 'a2', cabinet_id: CAB, nm_id: 102, name: 'свитер', cost_price: 1 }] };
const mk = (real, comm, logi, pen, other, ad) => ({ real, comm, logi, pen, other, ad, tax: 0, net: 1, cost: 1, profit: 0 });
const CUR = { wb: mk(1000000, 250000, 120000, 20000, 30000, 50000), oz: mk(0, 0, 0, 0, 0, 0), hasOz: false };
const PRV = { wb: mk(1000000, 250000, 80000, 50000, 30000, 50000), oz: mk(0, 0, 0, 0, 0, 0), hasOz: false };
(async () => {
    const srv = await serve(); const br = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); const out = process.env.SHOTS || '/tmp';
    for (const [w, h, theme, tag] of [[1500, 900, 'ios', 'pc-light'], [1500, 900, 'neon', 'pc-dark'], [390, 844, 'ios', 'ph']]) {
        const env = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true, rnp_logistics_by_art: [{ nm_id: 101, d_sale: 90000, d_cancel: 0, d_back: 0 }, { nm_id: 102, d_sale: 10000, d_cancel: 0, d_back: 0 }], rnp_fin_by_nm: [] }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: w, height: h });
        await page.evaluate((t) => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); document.documentElement.classList.add('nr-dash-full'); document.documentElement.setAttribute('data-theme', t); }, theme);
        await page.waitForTimeout(800);
        const geo = () => page.evaluate(() => { const r = document.getElementById('nr-leaks').getBoundingClientRect(); const n = document.getElementById('dash-pnl').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height), Math.round(n.top)].join(); });
        const g0 = await geo();
        await page.evaluate(([c, p]) => { window.activeDateFrom = '2026-12-01'; window.activeDateTo = '2026-12-14'; NrMp.set('wb'); let n = 0; NrFin.load = async () => (n++ % 2 === 0 ? c : p); document.dispatchEvent(new CustomEvent('nr-period')); }, [CUR, PRV]);
        await page.waitForTimeout(1200);
        const g1 = await geo();
        if (tag === 'ph') { assert.strictEqual(await page.$eval('#nr-leaks', (e) => getComputedStyle(e).display), 'none', 'на телефоне блока нет'); }
        else {
            assert.strictEqual(g1, g0, 'каркас не прыгает ' + tag);
            const rows = await page.$$eval('#nr-leaks .nlk-r', (a) => a.map((e) => ({ c: e.className, t: e.textContent.replace(/\s+/g, ' ') })));
            assert.strictEqual(rows.length, 5);
            assert.ok(rows[1].c.split(/\s+/).includes('r') && /\+4,0 п\.п\./.test(rows[1].t), 'логистика +4 п.п. красная: ' + JSON.stringify(rows[1]));
            assert.ok(rows[2].c.split(/\s+/).includes('g') && /−3,0 п\.п\./.test(rows[2].t), 'штрафы −3 п.п. зелёные: ' + JSON.stringify(rows[2]));
            assert.ok(rows[0].c.split(/\s+/).every((x) => x !== 'r' && x !== 'g'), 'комиссия без изменений не красная');
            await page.evaluate(() => document.getElementById('nr-leaks').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
            await page.screenshot({ path: out + '/leaks-' + tag + '.png' });
            if (tag === 'pc-light') {
                await page.evaluate(() => { const o = supabase.rpc.bind(supabase); supabase.rpc = (n, a) => (n === 'rnp_logistics_by_art' ? Promise.resolve({ data: a.p_from === activeDateFrom ? [{ nm_id: 101, d_sale: 100000, d_cancel: 0, d_back: 0 }, { nm_id: 102, d_sale: 10000, d_cancel: 0, d_back: 0 }] : [{ nm_id: 101, d_sale: 10000, d_cancel: 0, d_back: 0 }, { nm_id: 102, d_sale: 20000, d_cancel: 0, d_back: 0 }], error: null }) : o(n, a)); });
                await page.click('#nr-leaks .nlk-r[data-k="logi"]'); await page.waitForTimeout(1200);
                const tb = await page.$eval('.gpl-md', (e) => e.textContent.replace(/\s+/g, ' '));
                assert.ok(/костюм_беж/.test(tb) && /\+90 000/.test(tb) && !/свитер/.test(tb), 'топ артикулов (только выросшие): ' + tb.slice(0, 200));
                await page.screenshot({ path: out + '/leaks-modal.png' }); await page.click('.gpl-x');
                await page.click('#nr-leaks .nlk-q'); await page.waitForTimeout(300);
                assert.ok(/Формула/.test(await page.$eval('.gpl-md', (e) => e.textContent)), 'окно «Как это работает»');
                await page.fill('.nlk-th input', '5'); await page.dispatchEvent('.nlk-th input', 'change'); await page.click('.gpl-x'); await page.waitForTimeout(200);
                assert.ok(!(await page.$eval('#nr-leaks .nlk-r:nth-child(2)', (e) => e.classList.contains('r'))), 'порог 5: +4 п.п. уже не красное');
            }
        }
        assert.deepStrictEqual(errs, [], 'ошибок нет ' + tag);
        await env.page.context().close();
    }
    await br.close(); srv.close(); console.log('e2e «Где теряешь деньги»: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
