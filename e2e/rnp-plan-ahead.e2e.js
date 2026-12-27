/** РНП «План вперёд»: дни от сегодня на две недели после «ИТОГ», план заказов и продаж WB, Ozon и «Вместе»; факт и «ИТОГ» не меняются. */
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const OZ = 9993927562, PAST = [-5, -4, -3, -2, -1], NEXT = Array.from({ length: 14 }, (_, i) => i);
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М Т' }],
    cabinets: [{ id: CAB, name: 'Т', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 'a1', cabinet_id: CAB, nm_id: 1001, name: 'w1001', category: 'К', is_active: true, cost_price: 100, sort_order: 0 }],
    rnp_daily_data: PAST.map((d) => ({ cabinet_id: CAB, nm_id: 1001, date: day(d), orders_count: 10, orders_sum: 5000, sales_count: 5, sales_sum: 5000, realization: 5000, to_transfer: 3500 })),
    rnp_plans: [...PAST, ...NEXT].flatMap((d) => [[1001, 14.29, 7], [OZ, 6, 2]].map(([nm, o, s]) => ({ cabinet_id: CAB, nm_id: nm, plan_date: day(d), planned_orders: o, planned_sales: s }))),
};
const rpcs = { is_super_admin: true, ozon_stock_rows: [], ozon_orders_daily: [], ozon_finance_daily: PAST.map((d) => ({ cabinet_id: CAB, nm_id: OZ, date: day(d), orders_count: 4, orders_sum: 8000, sales_count: 4, sales_sum: 8000, realization: 8000, to_transfer: 6000 })),
    ozon_rnp_articles: [{ id: 'oz', name: 'костюм_оверсайз', nm_id: OZ, category: 'К', is_active: true, cost_price: 200, sort_order: 0, manual_data: {}, other_costs_unit: 0, logistics_unit: 0, cabinet_id: CAB }] };
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let bad = 0; const t = (name, ok, x) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ': ' + JSON.stringify(x))); };
    try {
        for (const phone of [false, true]) {
            const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs, functions: { 'wb-proxy': async () => ({}) }, ...(phone ? { viewport: { width: 390, height: 844 } } : {}) });
            const { page } = env, who = phone ? 'телефон: ' : 'ПК: ';
            if (phone) await page.setViewportSize({ width: 390, height: 844 });
            const at = async (mp, nm, to = -1) => {
                await page.evaluate(([m, n, f, e]) => { document.getElementById('nr-splash')?.remove(); NrMp.set(m); showTab('rnp'); nrSetPeriod(f, e); setTimeout(() => { RNP.pick(n || 'general'); }, 600); }, [mp, nm, day(to - 4), day(to)]);
                await page.waitForTimeout(2600);
                await page.waitForFunction(() => document.querySelector('tr.rnp-row-plan') && document.querySelector('tr.rnp-cal-date-row'), null, { timeout: 8000 }).catch(() => {});
                return page.evaluate(() => {
                    const tb = document.querySelector('#rnp-table-wrap .rnp-sheet-table, #rnp-sheet-body .rnp-sheet-table'), num = (c) => { const i = c.querySelector('input'); return (i ? i.value : c.innerText).replace(/[\s\u00a0]/g, ''); };
                    const row = (k) => { const r = [...tb.rows].find((x) => ((x.cells[0] || {}).innerText || '').replace(/\s*[▸▾]\s*$/, '').trim() === k); return r ? [...r.cells].slice(2).map(num) : null; };
                    const ths = [...tb.querySelectorAll('tr.rnp-cal-date-row th')], w = [...(tb.querySelector('tbody tr.rnp-row-plan') || { cells: [] }).cells].slice(2).map((c) => Math.round(c.getBoundingClientRect().width));
                    return { o: row('План заказ'), s: row('План продаж'), f: row('Заказы'), p: row('Прибыль'), d: row('Выполнение плана %'), head: ths.map((x) => x.innerText.trim()), ahead: (tb.querySelector('.rnp-th-ahead') || {}).colSpan || 0, w,
                        off: ths.slice(-14).map((x, i) => Math.round(x.getBoundingClientRect().left - [...tb.querySelector('tbody tr.rnp-row-plan').cells].slice(-14)[i].getBoundingClientRect().left)) };
                });
            };
            const b = await at('all'), w = await at('wb'), o = await at('ozon');
            t(who + '14 дней вперёд от сегодня', b.ahead === 14 && b.head.length === 19 && b.head[5] === day(0).slice(8) + '.' + day(0).slice(5, 7), [b.ahead, b.head]);
            t(who + 'WB: план заказов и продаж вперёд', w.o.slice(6).filter((x) => x === '15').length === 14 && w.s.slice(6).filter((x) => x === '7').length === 14, [w.o, w.s]);
            t(who + 'Ozon: план заказов и продаж вперёд', o.o.slice(6).filter((x) => x === '6').length === 14 && o.s.slice(6).filter((x) => x === '2').length === 14, [o.o, o.s]);
            if (!phone) t(who + '«Вместе» = WB + Ozon', b.o.slice(6).filter((x) => x === '21').length === 14 && b.s.slice(6).filter((x) => x === '9').length === 14, [b.o, b.s]);
            t(who + '«ИТОГ» только за прошедшие дни', b.s[5] === (phone ? '35' : '45') && w.s[5] === '35', [b.s[5], w.s[5]]);
            t(who + 'выполнение плана по дням и в «ИТОГ», впереди пусто', w.d && w.d.slice(0, 5).every((x) => x === '71%') && w.d[5] === '71%' && w.d.slice(6).every((x) => x === ''), w.d);
            t(who + 'факта в будущих днях нет', [w.f, w.p].every((r) => r && r.slice(6).length === 14 && r.slice(6).filter((x) => x === '').length === 14), [w.f, w.p]);
            t(who + 'шапка над своими колонками, ширина одна', b.off.every((x) => Math.abs(x) <= 1) && new Set(b.w.slice(6)).size === 1, [b.off, b.w]);
            if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + (phone ? '-m' : '-d') + '.png' });
            // обычный период 28 дней: план за правым краем, кнопка ведёт к нему
            if (!phone) {
                await page.evaluate(([f, e]) => nrSetPeriod(f, e), [day(-28), day(-1)]); await page.waitForTimeout(2500);
                const far = () => page.evaluate(() => { const r = document.querySelector('.rnp-th-ahead').getBoundingClientRect(); return [Math.round(r.right), innerWidth]; });
                const first = await far(); t(who + '28 дней: план вперёд виден сразу, без прокрутки', first[0] <= first[1], first);
                await page.evaluate(() => { let b = document.querySelector('.rnp-th-ahead').closest('table').parentElement; while (b && !b.scrollLeft) b = b.parentElement; if (b) b.scrollLeft = 0; }); await page.waitForTimeout(1500);
                const was = await far(); await page.click('.rnp-ahead-btn'); await page.waitForTimeout(900); const now = await far();
                t(who + 'кнопка «План вперёд» показывает дни плана', was[0] > was[1] && now[0] <= now[1], [was, now]);
                if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-d28.png' });
            }
            const a = await at('wb', 1001);
            t(who + 'артикул: дни вперёд, поле плана без длинных дробей', a.ahead === 14 && a.o.slice(6).filter((x) => x === '15').length === 14 && a.s.slice(6).filter((x) => x === '7').length === 14 && new Set(a.w.slice(6)).size === 1, [a.ahead, a.o, a.w]);
            if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + (phone ? '-m' : '-d') + '-art.png' });
            const old = await at('wb', null, -3);
            t(who + 'прошлый период без дней вперёд', old.ahead === 0 && old.head.length === 5, [old.ahead, old.head]);
            t(who + 'нет ошибок скриптов', !env.errors.length, env.errors);
            await page.close();
        }
    } catch (e) { console.error('FAIL', e.message); bad++; } finally { await browser.close(); srv.close(); }
    console.log(bad ? 'e2e РНП «План вперёд»: провалено ' + bad : 'e2e РНП «План вперёд»: все проверки прошли'); process.exit(bad ? 1 : 0);
})();
