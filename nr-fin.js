/* Финансы кабинета по площадкам: общий расчёт для дашборда (nr-term.js), «Куда уходит выручка», «Где теряешь деньги» и окна баланса.
   Формулы те же, что в РНП «Общий»: WB из rnp_cabinet_totals и rnp_cabinet_fin_split (сом), Ozon из ozon_finance_daily (сом);
   себестоимость = (продажи − возвраты) × (себестоимость + прочие расходы) по артикулам; налог от «К выводу» по ставке и датам из настроек РНП (nr-tax.js).
   Готовые дни лежат в dash_fin_daily: период это один маленький запрос. */
(function (root) {
    'use strict';
    var TX = root.NrTax || (typeof require === 'function' ? require('./nr-tax.js') : null);
    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
    function nf(n) { var s = String(Math.abs(Math.round(num(n)))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return (n < 0 && Math.round(n) !== 0 ? '−' : '') + s; }
    function sum(rows, k) { return (rows || []).reduce(function (s, r) { return s + num(r && r[k]); }, 0); }

    // ===== Чистые расчёты (проверяются тестом) =====
    /** WB: tot — строки rnp_cabinet_totals (по дням, сом), split — rnp_cabinet_fin_split (ded_adv), cost — себестоимость периода, rule — правило налога (nr-tax.js). */
    function calcWb(tot, split, cost, rule) {
        var real = sum(tot, 'realization'), tt = sum(tot, 'to_transfer'), comp = sum(tot, 'compensation'), add = sum(tot, 'additional');
        var del = sum(tot, 'delivery'), stor = sum(tot, 'storage'), pen = sum(tot, 'penalty'), acc = sum(tot, 'acceptance'), ded = sum(tot, 'deduction');
        var adv = sum(split, 'ded_adv'), acq = sum(tot, 'acquiring');
        // Комиссия как в РНП: реализация − эквайринг − (к перечислению без компенсаций); эквайринг отдельно уходит в «Прочие».
        var comm = Math.max(0, real - acq - (tt - comp));
        var tax = (tot || []).reduce(function (s, r) { return s + TX.at(rule, r.d) / 100 * (num(r.to_transfer) + num(r.additional) - num(r.delivery) - num(r.storage) - num(r.penalty) - num(r.acceptance) - num(r.deduction)); }, 0);
        var other = ded - adv - add - comp + acc + (real - (tt - comp) - comm);
        var net = tt + add - del - stor - pen - acc - ded - tax;
        return { real: real, comm: comm, logi: del + stor, pen: pen, other: other, ad: adv, tax: tax, net: net, cost: cost, profit: net - cost };
    }
    /** Ozon: rows — строки ozon_finance_daily (сом). К выводу = к перечислению − логистика − хранение − штрафы − удержания − реклама Ozon − налог. */
    function calcOz(rows, cost, rule) {
        var real = sum(rows, 'realization'), tt = sum(rows, 'to_transfer'), del = sum(rows, 'delivery_sum'), stor = sum(rows, 'storage_sum');
        var pen = sum(rows, 'penalty_sum'), ded = sum(rows, 'deduction_sum'), ad = sum(rows, 'ad_charged');
        var tax = (rows || []).reduce(function (s, r) { return s + TX.at(rule, r.date) / 100 * (num(r.to_transfer) - num(r.delivery_sum) - num(r.storage_sum) - num(r.penalty_sum) - num(r.deduction_sum) - num(r.ad_charged)); }, 0);
        var net = tt - del - stor - pen - ded - ad - tax;
        return { real: real, comm: Math.max(0, real - tt), logi: del + stor, pen: pen, other: ded, ad: ad, tax: tax, net: net, cost: cost, profit: net - cost };
    }
    /** Себестоимость: Σ (продажи − возвраты) × (себестоимость + прочие расходы) по артикулам. */
    function calcCost(rows, arts) {
        var by = {};
        (arts || []).forEach(function (a) { by[String(a.nm_id)] = num(a.cost_price) + (a.other_costs_unit != null && a.other_costs_unit !== '' ? num(a.other_costs_unit) : num(a.other_costs)); });
        return (rows || []).reduce(function (s, r) { return s + (num(r.sales_count) - num(r.returns_count)) * (by[String(r.nm_id)] || 0); }, 0);
    }
    // ===== Данные =====
    function db() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }
    function dm(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '.' + m[2] : ''; }
    // Страницы по 1000 строк: первая с общим числом, остальные параллельно (раньше шли по очереди, на телефоне это секунды). Порядок задан, чтобы страницы не пересекались.
    async function pullRows(sb, table, cols, c, from, to) {
        var q = function (p) { return sb.from(table).select(cols, p === 0 ? { count: 'exact' } : undefined).eq('cabinet_id', c).gte('date', from).lte('date', to).order('date', { ascending: true }).order('nm_id', { ascending: true }).range(p * 1000, p * 1000 + 999); };
        var r0 = await q(0); if (r0.error) throw r0.error;
        var out = r0.data || [], total = Number(r0.count) || 0;
        if (out.length < 1000) return out;
        var pages = total > 1000 ? Math.min(40, Math.ceil(total / 1000)) : 40, rest = [];
        for (var p = 1; p < pages; p++) rest.push(q(p));
        var rs = await Promise.all(rest);
        rs.forEach(function (r) { if (r.error) throw r.error; out = out.concat(r.data || []); });
        return out;
    }
    /** Сырые данные периода: WB (итоги по дням, удержания, артикулы, продажи) и Ozon (строки по дням и артикулы). */
    /** Ответ нужен для итога: сбой это сбой, а не ноль (иначе прибыль без Ozon, себестоимости или налога выходит завышенной и запоминается).
     *  Нет прав или нет такой функции или таблицы: этой части у человека просто нет. */
    function noPart(e) { return /^(42501|42883|42P01|PGRST20[25])$/.test(String(e && e.code || '')); }
    function need(r) { if (r && r.error && !noPart(r.error)) throw r.error; return r; }
    async function fetchRaw(c, from, to) {
        var sb = db(); if (!sb) throw new Error('нет базы');
        var avail = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true };
        var optP = sb.from('rnp_settings').select('options').eq('cabinet_id', c).maybeSingle();
        var wbP = avail.wb === false ? Promise.resolve(null) : Promise.all([
            sb.rpc('rnp_cabinet_totals', { p_cabinet: c, p_from: from, p_to: to, p_nm_ids: null }),
            sb.rpc('rnp_cabinet_fin_split', { p_cabinet: c, p_from: from, p_to: to, p_nm_ids: null }),
            sb.from('rnp_articles').select('nm_id,cost_price,other_costs,other_costs_unit').eq('cabinet_id', c),
            pullRows(sb, 'rnp_daily_data', 'nm_id,date,sales_count,returns_count', c, from, to).catch(function (e) { if (noPart(e)) return []; throw e; }),
        ]);
        var ozP = avail.ozon === false ? Promise.resolve(null) : Promise.all([
            sb.rpc('ozon_finance_daily', { p_cabinet: c, p_from: from, p_to: to }),
            sb.rpc('ozon_rnp_articles', { p_cabinet: c }),
        ]);
        var res = await Promise.all([optP, wbP, ozP]);
        need(res[0]); [res[1], res[2]].forEach(function (g) { (g || []).forEach(need); });
        var opt = res[0] && res[0].data && res[0].data.options || {};
        return { res: res, tax: TX.rule(opt) };
    }
    function okR(r) { return r && !r.error ? (r.data || []) : []; }
    /** Период из готовых цифр по дням (таблица dash_fin_daily): один маленький запрос и сложение строк. null, если какого-то дня нет (тогда считаем по-старому). */
    function fromDaily(rows, from, to, rule, avail) {
        var days = Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5) + 1, by = {};
        (rows || []).forEach(function (r) { by[String(r.d).slice(0, 10)] = r; });
        if (days < 1 || (rows || []).length < days) return null;
        for (var t = Date.parse(from + 'T00:00:00Z'), i = 0; i < days; i++, t += 864e5) if (!by[new Date(t).toISOString().slice(0, 10)]) return null;
        var list = Object.keys(by).filter(function (k) { return k >= from && k <= to; }).map(function (k) { return by[k]; });
        var wbR = list.filter(function (r) { return r.wb; }), ozR = list.filter(function (r) { return r.oz && Object.keys(r.oz).length; });
        var w = { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0, tax: 0, net: 0, cost: 0, profit: 0 }, o = Object.assign({}, w), hasOz = false;
        if (avail.wb !== false && wbR.length) w = calcWb(wbR.map(function (r) { return Object.assign({}, r.wb.tot, { d: r.d }); }), wbR.map(function (r) { return { ded_adv: r.wb.adv }; }), sum(wbR, 'cost_wb'), rule);
        if (avail.ozon !== false && ozR.length) { hasOz = true; o = calcOz(ozR.map(function (r) { return Object.assign({}, r.oz, { date: r.d }); }), sum(ozR, 'cost_oz'), rule); }
        return { wb: w, oz: o, hasOz: hasOz, label: dm(from) + ' – ' + dm(to), at: Date.now() };
    }
    async function loadDailyTable(c, from, to) {
        var sb = db(); if (!sb) return null;
        var avail = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true };
        var r = await Promise.all([
            sb.from('dash_fin_daily').select('d,wb,oz,cost_wb,cost_oz').eq('cabinet_id', c).gte('d', from).lte('d', to).order('d', { ascending: true }),
            sb.from('rnp_settings').select('options').eq('cabinet_id', c).maybeSingle()
        ]);
        r.forEach(need);
        if (!r[0] || r[0].error || !r[0].data) return null;
        var opt = r[1] && r[1].data && r[1].data.options || {};
        return fromDaily(r[0].data, from, to, TX.rule(opt), avail);
    }
    async function load(c, from, to) {
        // Таблицы нет или нет доступа, не хватает дней: считаем по-старому. Сбой базы тяжёлым расчётом не добиваем, его повторит блок.
        var fast = await loadDailyTable(c, from, to); if (fast) return fast;
        var raw = await fetchRaw(c, from, to), res = raw.res, rule = raw.tax;
        var w = { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0, tax: 0, net: 0, cost: 0, profit: 0 }, o = Object.assign({}, w), hasOz = false;
        if (res[1]) {
            if (res[1][0] && res[1][0].error) throw res[1][0].error;
            w = calcWb(okR(res[1][0]), okR(res[1][1]), calcCost(res[1][3], okR({ data: res[1][2].data })), rule);
        }
        if (res[2]) {
            var fr = okR(res[2][0]);
            if (fr.length) { hasOz = true; o = calcOz(fr, calcCost(fr, okR(res[2][1])), rule); }
        }
        return { wb: w, oz: o, hasOz: hasOz, label: dm(from) + ' – ' + dm(to), at: Date.now() };
    }
    /** По дням: «К выводу» и чистая прибыль WB и Ozon за каждый день периода (сом), по тем же формулам, что и «Финансы». */
    async function loadDaily(c, from, to) {
        var raw = await fetchRaw(c, from, to), res = raw.res, tp = raw.tax, out = [];
        var tot = res[1] ? okR(res[1][0]) : [], spl = res[1] ? okR(res[1][1]) : [], arts = res[1] ? okR({ data: res[1][2].data }) : [], sales = res[1] ? (res[1][3] || []) : [];
        var oz = res[2] ? okR(res[2][0]) : [], oza = res[2] ? okR(res[2][1]) : [];
        var key = function (r) { return String(r.d || r.date || '').slice(0, 10); };
        var d0 = new Date(from + 'T00:00:00Z'), d1 = new Date(to + 'T00:00:00Z');
        for (var t = d0.getTime(); t <= d1.getTime(); t += 864e5) {
            var d = new Date(t).toISOString().slice(0, 10);
            var w = res[1] ? calcWb(tot.filter(function (r) { return key(r) === d; }), spl.filter(function (r) { return key(r) === d; }), calcCost(sales.filter(function (r) { return key(r) === d; }), arts), tp) : null;
            var fr = oz.filter(function (r) { return key(r) === d; });
            var o = fr.length ? calcOz(fr, calcCost(fr, oza), tp) : null;
            out.push({ d: d, wb: w ? { net: w.net, profit: w.profit } : null, oz: o ? { net: o.net, profit: o.profit } : null });
        }
        return out;
    }
    var api = { need: need, fromDaily: fromDaily, load: load, loadDaily: loadDaily, calcWb: calcWb, calcOz: calcOz, calcCost: calcCost, nf: nf };
    root.NrFin = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
