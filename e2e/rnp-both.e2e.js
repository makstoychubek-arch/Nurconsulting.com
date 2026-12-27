/**
 * РНП «Вместе»: деньги WB и Ozon складываются (раньше из реализации одного WB вычиталась себестоимость обеих площадок).
 * Реклама WB: вся в день списания и по долям артикулов, дневной расход кампаний стоит в «Показателях РК» и прибыль не трогает.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 3 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const N = 5, OZ = 9993927562, W = [1001, 1002], L = (f) => Array.from({ length: N }, (_, i) => f(i + 1));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М Т' }],
    cabinets: [{ id: CAB, name: 'Т', wb_token_set: true, ozon_client_id: '1', ozon_api_key_set: true, user_id: ADMIN_ID }],
    rnp_articles: W.map((nm, i) => ({ id: 'a' + nm, cabinet_id: CAB, nm_id: nm, name: 'w' + nm, category: 'К', is_active: true, cost_price: 100, sort_order: i })),
    rnp_daily_data: W.flatMap((nm) => L((d) => ({ cabinet_id: CAB, nm_id: nm, date: day(d), orders_count: 10, orders_sum: 5000, sales_count: 5, sales_sum: 5000, realization: 5000, to_transfer: 3500, delivery_sum: 500 }))),
    rnp_plans: [[1001, 7], [1002, 3], [OZ, 5]].flatMap(([nm, v]) => L((d) => ({ cabinet_id: CAB, nm_id: nm, plan_date: day(d), planned_orders: v * 2, planned_sales: d === 2 ? null : v }))),
    // расход 3 к 1 каждый день, списание одно: 1200 вчера
    advertising_daily_stats: Array.from({ length: 12 }, (_, d) => ({ cabinet_id: CAB, campaign_id: 7, stat_date: day(d), spend: 200, views: 100, clicks: 10, orders: 1, atbs: 1, data: { apps: [{ nms: [{ nmId: 1001, sum: 150, views: 75 }, { nmId: 1002, sum: 50, views: 25 }] }] } })),
};
const oz = L((d) => ({ cabinet_id: CAB, nm_id: OZ, date: day(d), orders_count: 4, orders_sum: 8000, sales_count: 4, sales_sum: 8000, realization: 8000, to_transfer: 6000, delivery_sum: 700, storage_sum: 0, penalty_sum: 0, deduction_sum: 300, ad_spend: 90, ad_charged: 100 }));
const rpcs = {
    is_super_admin: true, ozon_stock_rows: [], ozon_orders_daily: [], ozon_finance_daily: oz,
    ozon_rnp_articles: [{ id: 'oz', name: 'костюм_оверсайз', nm_id: OZ, category: 'К', is_active: true, cost_price: 200, sort_order: 0, manual_data: {}, other_costs_unit: 0, logistics_unit: 0, cabinet_id: CAB }],
    rnp_cabinet_totals: L((d) => ({ d: day(d), realization: 10000, to_transfer: 7000, delivery: 1000, storage: 0, penalty: 0, deduction: d === 1 ? 1250 : 0, acceptance: 0, to_withdraw: 0, ad_spend: 200, acquiring: 0, compensation: 0, additional: 0 })),
    rnp_cabinet_fin_split: L((d) => ({ d: day(d), ded_adv: d === 1 ? 1200 : 0 })),
};
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let bad = 0; const t = (name, ok, x) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ': ' + JSON.stringify(x))); };
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        const rows = () => page.evaluate(() => { const o = {}; [...document.querySelectorAll('#rnp-table-wrap table tr')].forEach((r) => { const k = ((r.children[0] || {}).innerText || '').replace(/\s+/g, ' ').trim().replace(/\s*[▸▾]$/, ''); if (k && !(k in o)) o[k] = [...r.children].slice(2).map((c) => Number(String(c.innerText).replace(/[^0-9,.\-−]/g, '').replace('−', '-').replace(',', '.')) || 0); }); return o; });
        const at = async (mp, nm) => {
            await page.evaluate(([m, n, f, to]) => { document.getElementById('nr-splash')?.remove(); NrMp.set(m); showTab('rnp'); nrSetPeriod(f, to); setTimeout(() => RNP.pick(n || 'general'), 600); }, [mp, nm, day(N), day(1)]);
            await page.waitForTimeout(2300);
            let p = ''; for (let i = 0; i < 20; i++) { const r = await rows(), k = JSON.stringify(r); if (k === p && (r['Прибыль'] || []).slice(-1)[0]) return r; p = k; await page.waitForTimeout(500); } // ждём, пока цифры пришли и встали
            return rows();
        };
        const last = (r, k) => (r[k] || [NaN]).slice(-1)[0];
        const w = await at('wb'), o = await at('ozon'), b = await at('all');
        for (const k of ['Реализация', 'Комиссия', 'Логистика', 'Прочие удержания', 'Списание рекламы', 'К выводу', 'Себестоимость', 'Прибыль'])
            t('«Вместе» = WB + Ozon: ' + k, last(b, k) === (k === 'Комиссия' && !(k in o) ? last(o, 'Комиссия после баллов') : last(o, k)) + last(w, k), [last(w, k), last(o, k), last(b, k)]);
        t('WB: к выводу и прибыль по финотчёту', last(w, 'К выводу') === 5 * 6000 - 1250 && last(w, 'Прибыль') === 5 * 6000 - 1250 - 5000, w['Прибыль']);
        t('расход рекламы по дням вверху, списание одним днём', w['Расход'].slice(0, N).every((x) => x === 200) && w['Списание рекламы'].filter(Boolean).length === 2 && last(w, 'Списание рекламы') === 1200, [w['Расход'], w['Списание рекламы']]);
        t('в день без списания прибыль без рекламы', w['Прибыль'].filter((x) => x === 5000).length === N - 1, w['Прибыль']);
        t('план продаж в «Общем»: сумма артикулов по дням и в «ИТОГ»', b['План продаж'].slice(0, N).join() === '15,15,15,0,15' && last(b, 'План продаж') === 60 && last(b, 'План заказ') === 150, [b['План продаж'], b['План заказ']]);
        t('план по площадке: только WB и только Ozon', last(w, 'План продаж') === 40 && last(o, 'План продаж') === 20, [w['План продаж'], o['План продаж']]);
        const a = await at('wb', 1001), c = await at('wb', 1002);
        const cut = [a, c].map((x) => x['Списание рекламы']);
        t('по артикулам списание 3 к 1, в дне и в «ИТОГ»', cut[0].filter((x) => x === 900).length === 2 && cut[1].filter((x) => x === 300).length === 2, cut);
        t('«ИТОГ» прибыли артикула равен сумме дней', Math.abs(a['Прибыль'].slice(0, N).reduce((q, x) => q + x, 0) - last(a, 'Прибыль')) < 2 && last(a, 'Прибыль') === N * 2500 - 900, a['Прибыль']);
        t('прибыль артикула в обычный день без рекламы', a['Прибыль'].filter((x) => x === 2500).length === N - 1, a['Прибыль']);
        t('нет ошибок скриптов', !env.errors.length, env.errors);
    } catch (e) { console.error('FAIL', e.message); bad++; } finally { await browser.close(); srv.close(); }
    console.log(bad ? 'e2e РНП «Вместе»: провалено ' + bad : 'e2e РНП «Вместе»: все проверки прошли'); process.exit(bad ? 1 : 0);
})();
