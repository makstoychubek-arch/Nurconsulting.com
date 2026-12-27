'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const P = require('./rnp-plan-fact.js');

const weeks = P.weeksForMonth('2026-09');
assert.strictEqual(weeks.length, 5);
assert.strictEqual(weeks[0].start, '2026-08-31');
assert.strictEqual(weeks[0].end, '2026-09-06');
assert.deepStrictEqual(weeks[2].dates, [
    '2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17',
    '2026-09-18', '2026-09-19', '2026-09-20',
]);
assert.strictEqual(weeks[3].start, '2026-09-21');
assert.strictEqual(weeks[4].start, '2026-09-28');
assert.strictEqual(weeks[4].end, '2026-10-04');

assert.strictEqual(P.ddmm('2026-08-31'), '31.08');
assert.strictEqual(P.mondayOnOrBefore('2026-09-01'), '2026-08-31');

assert.strictEqual(P.factOrders({ orders_count: 66, basket_count: 294, funnel_order_conv: 16 }), 47);
assert.strictEqual(P.factOrders({ orders_count: 17, cartCount: 157, cartToOrderConversion: 18 }), 28);
assert.strictEqual(P.factOrders({ orders_count: 8 }), 8);
assert.strictEqual(P.factOrders({ orders_count: 0 }), 0);
assert.strictEqual(P.factOrders(null), 0);

const nm = 409845462;
const dates = weeks[2].dates;
const daily = { [nm]: {} };
const facts = [10, 16, 11, 11, 14, 11, 17];
dates.forEach((d, i) => {
    daily[nm][d] = { date: d, orders_count: facts[i] + 20, basket_count: facts[i] * 10, funnel_order_conv: 10 };
});
daily[nm]['2026-09-14'].orders_count = 66;
daily[nm]['2026-09-14'].basket_count = 100;
daily[nm]['2026-09-14'].funnel_order_conv = 10;

const plans = {
    [nm]: {
        '2026-09-14': { planned_orders: 2, planned_sales: 16 },
    },
};

const model = P.build({
    monthKey: '2026-09',
    title: 'Общая РНП',
    articles: [{ nm_id: nm, name: 'пиджак_NEW_красный' }],
    daily,
    plans,
});
assert.strictEqual(model.weeks.length, 5);
const w3 = model.rows[0].weeks[2];
assert.deepStrictEqual(w3.facts, [10, 16, 11, 11, 14, 11, 17]);
assert.strictEqual(w3.factSum, 90);
assert.strictEqual(w3.planOrders, 2);
assert.deepStrictEqual(w3.dayPlans, [2, 0, 0, 0, 0, 0, 0]);
assert.strictEqual(w3.planSales, 16);
assert.strictEqual(model.rows[0].weeks[0].planOrders, null);
assert.strictEqual(model.rows[0].name, 'пиджак_NEW_красный');

const html = P.tableHtml(model);
assert.ok(P.shellHtml(model).includes('Общая РНП'));
assert.ok(html.includes('colspan="3">Заказы<') && html.includes('colspan="3">Продажи<') && html.includes('>план<') && html.includes('>факт<'));
assert.ok(html.includes('31 авг – 6 сен') && html.includes('14 – 20 сен') && html.includes('<small>вс</small>'));
assert.ok(!P.shellHtml(model, true).includes('pf-bar'), 'на странице своей панели нет');
assert.ok(html.includes('Артикул'));
assert.ok(html.includes('пиджак_<wbr>NEW_<wbr>красный'));
assert.ok(html.includes('409845462'));
assert.ok(html.includes('31.08') && html.includes('14.09'));
assert.ok(!html.includes('#DIV/0!'), 'no spreadsheet errors on the sheet — empty ratio stays blank');
assert.ok(html.includes('class="pf-sheet"'));
assert.ok(!html.includes('>0<') || html.includes('pf-total'), 'zero facts stay blank in SKU days');

const emptyDay = html.match(/пиджак_<wbr>NEW_<wbr>красный[\s\S]*?<\/tr>/)[0];
assert.ok(!/>0<\/td>/.test(emptyDay.split('pf-p')[0]), 'week-1 zero facts are blank like Excel');

const sqlDash = fs.readFileSync(path.join(__dirname, 'supabase/migrations/20260921120000_dashboard_funnel_orders.sql'), 'utf8');
assert.ok(sqlDash.includes('rnp_daily_data') && sqlDash.includes('basket_count') && sqlDash.includes('funnel_order_conv'),
    'dashboard KPIs use WB funnel orders, not wb_orders row count');
assert.ok(sqlDash.includes('dashboard_summary') && sqlDash.includes('dashboard_plan_cabinets'));

const cron = fs.readFileSync(path.join(__dirname, 'supabase/migrations/20260921110000_rnp_funnel_lock_11_bishkek.sql'), 'utf8');
assert.ok(cron.includes("'0 5 * * *'") && cron.includes('funnel_only') && cron.includes('rnp-morning-funnel-zevina-11-bishkek'),
    'yesterday funnel locks at 11:00 Bishkek');

// Лист строится из артикулов РНП как есть: без зашитых списков, порядок РНП, без дублей.
{
    const art = [
        { nm_id: 1544472467, name: 'live-jacket' },
        { nm_id: 771571983, name: 'live-black' },
        { nm_id: 771571983, name: 'dup' },
        { nm_id: 999000111, name: 'новый артикул' },
    ];
    const out = P.applyCatalog(art);
    assert.deepStrictEqual(out.map((r) => r.nm_id), [1544472467, 771571983, 999000111]);
    assert.strictEqual(out[0].name, 'live-jacket');
    assert.strictEqual(P.sheetMeta('что угодно').title, 'ПЛАН/ФАКТ');
    assert.ok(!fs.readFileSync(path.join(__dirname, 'rnp-plan-fact.js'), 'utf8').includes('CATALOGS'),
        'no hard-coded per-cabinet article lists');
}

// Заказы дня = число воронки WB (fact_orders / funnel_orders), а не Корзина × Заказы%.
assert.strictEqual(P.factOrders({ fact_orders: 26, basket_count: 294, funnel_order_conv: 9 }), 26);
assert.strictEqual(P.factOrders({ funnel_orders: 12, orders_count: 40 }), 12);

// Условное форматирование как в Excel.
{
    const nmA = 1, nmB = 2;
    const wk = P.weeksForMonth('2026-09')[1].dates; // 07..13 сентября
    const m = P.build({
        monthKey: '2026-09', today: '2026-09-11',
        articles: [{ nm_id: nmA, name: 'A' }, { nm_id: nmB, name: 'B' }],
        daily: {
            [nmA]: { [wk[0]]: { fact_orders: 2 }, [wk[1]]: { fact_orders: 20 }, [wk[2]]: { fact_orders: 11 } },
            [nmB]: { [wk[0]]: { fact_orders: 50 }, [wk[5]]: { fact_orders: 9 } },
        },
        plans: { [nmA]: { [wk[0]]: { planned_orders: 10, planned_sales: 20 } }, [nmB]: { [wk[0]]: { planned_orders: 10, planned_sales: 100 } } },
    });
    const h = P.tableHtml(m);
    assert.ok(/background:color-mix\(in srgb, var\(--green\) 40\.0%, var\(--surface-solid\)\);">50</.test(h), 'день: больше всех, самый зелёный');
    assert.ok(/background:color-mix\(in srgb, var\(--red\) 40\.0%, var\(--surface-solid\)\);">2</.test(h), 'день: меньше всех, самый красный');
    const H = global.NrHeat || (typeof window !== 'undefined' && window.NrHeat);
    if (H) {
        const s = H.scale([1, 5, 9]);
        assert.ok(H.bg(9, s).includes('--green') && H.bg(1, s).includes('--red') && H.bg(5, s) === '');
        assert.ok(H.bg(9, s, true).includes('--red'), 'ДРР: меньше лучше');
        assert.ok(H.bg(3, H.scale([3, 9], true)).includes('--green') && H.bg(-1, H.scale([-1, -9], true)).includes('--red'), 'прибыль: знак решает цвет');
        assert.strictEqual(H.bg(5, H.scale([5, 5])), '', 'все равны: без заливки');
    }
    const rg = P.weeksForRange('2026-11-24', '2026-12-22');
    assert.deepStrictEqual([rg.length, rg[0].start, rg[4].end], [5, '2026-11-23', '2026-12-27'], 'недели берутся из даты в шапке');
    assert.strictEqual(P.weeksForRange('2026-12-10', '2026-12-10').length, 1);
    assert.strictEqual(P.sheetMeta().skuHeader, 'SKU');
    assert.ok(/pf-date pf-today[^>]*>11\.09</.test(h), 'сегодняшняя дата отмечена');
    const total = m.totals[1];
    assert.strictEqual(total.dayPlans[0], 20);
    assert.deepStrictEqual([total.facts[0], total.planOrders, total.planSales], [52, 20, 120]);
    assert.ok(/pf-coeff pf-first"><span class="[^"]*pf-h"[^>]*>260%</.test(h), 'выполнение плана дня');
    // план и факт продаж, план на впереди идущие дни, пустые артикулы не занимают строк
    const f = P.build({ from: '2026-09-07', to: '2026-09-13', today: '2026-09-11', articles: [{ nm_id: 1, name: 'A' }, { nm_id: 3, name: 'пустой' }],
        daily: { 1: { [wk[0]]: { fact_orders: 4, sales_count: 3 } } }, plans: { 1: { [wk[0]]: { planned_orders: 4, planned_sales: 6 }, [wk[6]]: { planned_orders: 14.29 } } } });
    assert.deepStrictEqual([f.rows.length, f.rows[0].weeks[0].factSales, f.rows[0].weeks[0].planSales], [1, 3, 6]);
    const fh = P.tableHtml(f);
    assert.ok(/pf-day pf-fut">15</.test(fh) && fh.includes('>50%<') && !fh.includes('пустой'));
    assert.ok(/pf-h" style="background:color-mix\(in srgb, var\(--(red|green)\)/.test(h), 'итог дня: красный и зелёный по токенам');
}

const rnp = fs.readFileSync(path.join(__dirname, 'rnp-module.js'), 'utf8');
assert.ok(rnp.includes('openPlanFact') && require('fs').readFileSync(__dirname + '/nr-nav.js', 'utf8').includes('План/факт'));
assert.ok(rnp.includes('async function openPlanFact'));
assert.ok(rnp.includes('_mergePlanFactRange') && rnp.includes('fact_orders: row.orders_count'));
assert.ok(!rnp.includes("title: 'Общая РНП'"), 'title comes from sheetMeta per cabinet');
assert.ok(rnp.includes('if (fromField != null) return fromField;\n        return _funnelImpliedOrders(day);'),
    'RNP funnel takes the real funnel orderCount (verified against WB 05.10.2026); Корзина×Заказы% is only the fallback');
assert.ok(!rnp.includes('Math.max(fromField, implied)'));

const funnel = fs.readFileSync(path.join(__dirname, 'supabase/functions/_shared/wb-funnel-day.ts'), 'utf8');
assert.ok(funnel.includes('if (fromField != null) return fromField;\n    return funnelImpliedOrders(day);'));
assert.ok(!funnel.includes('Math.max(fromField, implied)'));

const htmlDash = fs.readFileSync(path.join(__dirname, 'dashboard.html'), 'utf8');
assert.ok(htmlDash.includes('rnp-plan-fact-overlay') && htmlDash.includes('.pf-scroll'));
assert.ok(/<script src="\/(?:dist\/)?rnp-plan-fact(?:\.[0-9a-f]+)?(?:\.min)?\.js"><\/script>/.test(htmlDash),
    'plan-fact script is on the dashboard');
assert.ok(htmlDash.includes('.rnp-plan-fact-overlay.is-open') && htmlDash.includes('translateY(-14px)'),
    'plan/fact uses the same top-drop glass animation as other modals');
const pfSrc = fs.readFileSync(path.join(__dirname, 'rnp-plan-fact.js'), 'utf8');
assert.ok(pfSrc.includes('el.parentElement !== document.body') && pfSrc.includes('document.body.appendChild(el)'),
    'plan/fact overlay mounts on body so it covers the header');

const pkg = fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8');
assert.ok(pkg.includes('rnp-plan-fact_test.js'));

console.log('rnp-plan-fact_test: ok');

// Телефон: на body нельзя ставить класс кнопки (.rnp-plan-fact-open) — он растягивает страницу.
{
    const js = fs.readFileSync(path.join(__dirname, 'rnp-plan-fact.js'), 'utf8');
    const h = fs.readFileSync(path.join(__dirname, 'dashboard.html'), 'utf8');
    assert.ok(js.includes("classList.add('rnp-pf-open')") && !js.includes("body.classList.add('rnp-plan-fact-open')"));
    assert.ok(h.includes('body.rnp-pf-open { overflow: hidden; }') && h.includes('.pf-pager { display: flex; }'), 'phone layout of the sheet');
    assert.ok(fs.readFileSync(path.join(__dirname, 'nr-win.js'), 'utf8').includes("classList.contains('rnp-plan-fact-dialog')"), 'sheet window ignores the shared window size');
}

// Телефон: неделя за неделей, ячейки недель помечены классом pf-wN, переключатель недель.
{
    const m = P.build({ monthKey: '2026-10', today: '2026-10-07', articles: [{ nm_id: 1, name: 'A' }], daily: {}, plans: {} });
    const sh = P.shellHtml(m);
    assert.ok(sh.includes('class="pf-pager"') && sh.includes('RnpPlanFact.setWeek(1)'));
    assert.ok(sh.includes('data-wk="1"'), 'the week with today is opened first');
    assert.ok(/class="pf-w4 /.test(sh) && /<col class="pf-w2"/.test(sh));
    assert.ok(sh.includes('class="pf-nm"'), 'phone shows the SKU under the article name');
}
