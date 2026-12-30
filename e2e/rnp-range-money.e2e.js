/** РНП: при открытии и смене периода деньги видны только целиком. Заказы пришли, финансы ещё нет: у прибыли и «К выводу» плашка, а не завышенная сумма. */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const daily = Array.from({ length: 50 }, (_, d) => ({ cabinet_id: CAB, nm_id: 1001, date: day(d), orders_count: 10, orders_sum: 10000, sales_count: 10, sales_sum: 10000, realization: 10000, to_transfer: 7000, delivery_sum: 1000, storage_sum: 100, penalty_sum: 50, ad_spend: 200 }));
const tables = { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], rnp_articles: [{ id: 'a0', cabinet_id: CAB, nm_id: 1001, name: 'a', category: 'К', is_active: true, cost_price: 100, sort_order: 0 }] };
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        let slow = 1500; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const inR = (b) => daily.filter((x) => (!b.p_from || x.date >= b.p_from) && (!b.p_to || x.date <= b.p_to));
        const orders = async (b) => inR(b).map((x) => ({ nm_id: 1001, order_date: x.date, orders_count: 10, orders_sum: 10000 }));
        const split = async (b) => { await wait(slow); return inR(b).map((x) => ({ d: x.date, ded_adv: 300, ded_jam: 50 })); };
        const totals = async (b) => { return inR(b).map((x) => ({ d: x.date, realization: 10000, to_transfer: 7000, delivery: 1000, storage: 100, penalty: 50, deduction: 350, acceptance: 0, ad_spend: 200 })); };
        const { page, ctx, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true, rnp_cabinet_totals: totals, rnp_orders_daily: orders, rnp_cabinet_fin_split: split }, functions: { 'wb-proxy': async () => ({}) } });
        await ctx.route(/\/rest\/v1\/rnp_daily_data/, async (r) => { const q = new URL(r.request().url()).searchParams.getAll('date'), f = (q.find((x) => x.startsWith('gte.')) || '').slice(4), t = (q.find((x) => x.startsWith('lte.')) || '').slice(4); await wait(slow); const rows = daily.filter((x) => (!f || x.date >= f) && (!t || x.date <= t)); await r.fulfill({ json: rows, headers: { 'content-range': '0-' + Math.max(0, rows.length - 1) + '/' + rows.length } }); });
        await page.evaluate(() => {
            window.__m = []; let l = '';
            const get = (n) => { const r = [...document.querySelectorAll('#tab-rnp table tr')].find((x) => ((x.children[0] || {}).innerText || '').trim().startsWith(n)); if (!r) return '-'; const c = r.querySelector('td:last-child'), wait = document.getElementById('rnp-sheet-body').getAttribute('data-rnp-wait'); return c.querySelector('.nr-skel, .nrs') || wait ? '~' : c.innerText.trim(); };
            (function f() { const v = get('К выводу') + ' / ' + get('Прибыль'); if (v !== l) { window.__m.push(v); l = v; } requestAnimationFrame(f); })();
            document.getElementById('nr-splash')?.remove(); NrMp.set('wb'); showTab('rnp');
        });
        const settle = () => page.waitForTimeout(5000);
        const seen = () => page.evaluate(() => { const a = [...new Set(window.__m)].filter((x) => !/[~-] \/|\/ [~-]$/.test(x)); window.__m = []; return a; });
        await settle(); const open = await seen();
        assert.strictEqual(open.length, 1, 'при открытии сумма одна, без промежуточных: ' + open.join('  →  '));
        for (const n of [10, 40]) {
            await page.evaluate(([f, t]) => RNP.setDateRange(f, t), [day(n), day(1)]); await settle(); const s = await seen(), nf = (x) => x.toLocaleString('ru-RU').replace(/\s/g, ' ');
            assert.deepStrictEqual(s.map((x) => x.replace(/\s/g, ' ')), [nf(n * 5500) + ' / ' + nf(n * 4500)], n + ' дней: только верная сумма, без завышенной по дороге: ' + s.join('  →  '));
        }
        assert.deepStrictEqual(errors, []); console.log('ok   деньги РНП видны только целиком: ' + open[0]);
    } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
})();
