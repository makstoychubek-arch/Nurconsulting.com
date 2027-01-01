/* Реклама WB, «Кампании»: прибыль после рекламы, порог ДРР, сигналы «что требует внимания», график по дням и остаток денег кампаний.
   Таблицу рисует ads-pulse.js, здесь расчёт и панель #nr-adq. Прибыль = заказы кампании × прибыль с заказа этого товара − расход;
   прибыль с заказа берём из РНП за 28 дней (вывод − налог − себестоимость − расходы, без рекламы) / заказы. */
(function (root) {
    'use strict';
    var doc = root.document, DAY = 864e5, M = { sp: 0, v: 1, c: 2, a: 3, o: 4, r: 5 };
    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { n = Math.round(num(n)); return (n < 0 ? '−' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function pc(n, d) { return n == null || !isFinite(n) ? '—' : n.toFixed(d == null ? 1 : d).replace('.', ',') + '%'; }
    function shift(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10); }
    var MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    function dm(d) { return +d.slice(8) + ' ' + MON[+d.slice(5, 7) - 1]; }
    function arr(v) { return Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : []; }

    /** Строки статистики WB → { номер кампании: { d: {день: [расход, показы, клики, корзины, заказы, сумма]}, n: {артикул: заказы} } } */
    function reduce(rows) {
        var out = {};
        (rows || []).forEach(function (x) {
            var id = String(x.campaign_id || ''), day = String(x.stat_date || '').slice(0, 10); if (!id || !day) return;
            var c = out[id] || (out[id] = { d: {}, n: {} }), a = c.d[day] || (c.d[day] = [0, 0, 0, 0, 0, 0]), j = x.data || {};
            [x.spend, x.views, x.clicks, x.atbs, x.orders, x.sum_price].forEach(function (v, i) { a[i] = Math.round((a[i] + num(v)) * 100) / 100; });
            var nms = arr(j.nms).concat(arr(j.nm)); arr(j.apps).forEach(function (p) { nms = nms.concat(arr(p && p.nms), arr(p && p.nm)); });
            nms.forEach(function (m) { var k = m && (m.nmId != null ? m.nmId : m.nm_id); if (k && num(m.orders)) c.n[k] = (c.n[k] || 0) + num(m.orders); });
        });
        return out;
    }
    /** Последний закрытый день: WB отдал его цифры уже после полуночи по Москве (иначе день записан наполовину) */
    function closed(rows, before) {
        var mx = ''; (rows || []).forEach(function (x) { var d = String(x.stat_date || '').slice(0, 10), u = Date.parse(x.updated_at || ''); if (d > mx && d < before && (isNaN(u) || u >= Date.parse(d + 'T21:00:00Z'))) mx = d; });
        return mx;
    }
    /** Свод РНП по артикулам (NrAnalytics.abcAgg) → прибыль с одного заказа до рекламы, остаток и запас в днях */
    function units(list) {
        var u = {};
        (list || []).forEach(function (x) {
            var ok = x.cost > 0 && x.orders >= 5 && x.sc >= 3, net = Math.max(0, num(x.sc) - num(x.rc)), k = null;
            if (ok) k = ((num(x.tt) - num(x.dl) - num(x.st) - num(x.pn)) * (1 - num(x.taxPct) / 100) - net * (num(x.cost) + num(x.other))) / x.orders;
            u[x.nm_id] = { k: k == null ? null : Math.round(k * 10) / 10, why: k != null ? '' : x.cost > 0 ? 'мало продаж' : 'нет себест.', stock: num(x.stock), day: x.orders > 0 ? x.orders / 28 : 0 };
        });
        return u;
    }
    /** Прибыль с заказа кампании: среднее по её артикулам, вес это заказы. Известно меньше 80% заказов: не считаем */
    function campK(rec, U, mainNm) {
        var all = 0, known = 0, sum = 0, why = '', n = rec && rec.n || {};
        Object.keys(n).forEach(function (nm) { var u = U && U[nm]; all += n[nm]; if (u && u.k != null) { known += n[nm]; sum += n[nm] * u.k; } else why = why || u && u.why || 'нет данных'; });
        if (!all) { var m = U && U[mainNm]; return m ? { k: m.k, why: m.why } : { k: null, why: 'нет данных' }; }
        return known >= all * 0.8 ? { k: sum / known, why: '' } : { k: null, why: why };
    }
    function profit(orders, spend, k, tax) { return k == null ? null : num(orders) * k - num(spend) * (1 - num(tax) / 100); }
    /** До какого ДРР кампания остаётся в плюсе, % */
    function edge(k, orders, rev, tax) { return k == null || !(orders > 0) || !(rev > 0) ? null : Math.max(0, k / (rev / orders) / (1 - num(tax) / 100) * 100); }
    function sum(rec, a, b) { var t = [0, 0, 0, 0, 0, 0]; if (rec) Object.keys(rec.d).forEach(function (d) { if (d >= a && d <= b) rec.d[d].forEach(function (v, i) { t[i] += v; }); }); return t; }

    /** Что сделать, с учётом типа кампании: у CPC ключей нет, у CPM есть */
    function advice(c) {
        if (c.kind === 'cpc') return 'снизить ставку или поставить на паузу';
        return c.unified ? 'снизить ставку' + (c.shelves ? '' : ' или включить «Полки»') : 'снизить ставку или убрать лишние ключи';
    }
    /** Сигналы кампании. c: {id, live, kind, unified, shelves, nm, bal}; x: {rec, unit, k, tax, last, cpo}. last это последний полный день с данными */
    function flags(c, x) {
        var out = [], L = x.last, w = sum(x.rec, shift(L, -6), L), add = function (id, t, hint, loss, bad) { out.push({ id: id, t: t, hint: hint, loss: Math.max(0, num(loss)), bad: bad !== false }); };
        var p = profit(w[M.o], w[M.sp], x.k, x.tax), act = advice(c);
        if (!c.live) {
            var at = '', r = x.rec; if (r) Object.keys(r.d).forEach(function (d) { if (r.d[d][M.sp] > 0 && d > at) at = d; });
            if (at && at >= shift(L, -14)) { var q = sum(r, shift(at, -6), at), up = profit(q[M.o], q[M.sp], x.k, x.tax); if (up > 1000 && q[M.o] >= 5) add('up', 'На паузе, а работала в плюс: +' + nf(up) + ' за 7 дней', 'Можно вернуть: остатка ' + nf(x.unit ? x.unit.stock : 0) + ' шт', up, false); }
            if (out.length && x.unit && x.unit.stock < 20) return [];
            return out;
        }
        var burn = sum(x.rec, shift(L, -2), L)[M.sp] / 3;
        if (c.bal != null && c.bal < 1) add('empty', 'Деньги кампании кончились', 'Показов нет, пока не пополните', burn * 7);
        else if (c.bal != null && burn > 0 && c.bal < burn) add('low', 'Денег хватит примерно на ' + Math.max(1, Math.round(c.bal / burn * 24)) + ' ч', 'Осталось ' + nf(c.bal) + ', в день уходит ' + nf(burn), burn);
        if (x.unit && x.unit.day > 0 && x.unit.stock <= 0) add('nostock', 'Товара нет в наличии, реклама идёт', 'Поставить на паузу до поставки', w[M.sp]);
        else if (x.unit && x.unit.day > 0 && x.unit.stock / x.unit.day < 7) add('stock', 'Остатка на ' + Math.max(1, Math.round(x.unit.stock / x.unit.day)) + ' дн.', 'Осталось ' + nf(x.unit.stock) + ' шт: снизить ставку, чтобы не уйти в ноль', w[M.sp] / 2);
        if (w[M.sp] >= 500 && !w[M.o]) add('zero', 'Потрачено ' + nf(w[M.sp]) + ' за 7 дней, заказов нет', act.charAt(0).toUpperCase() + act.slice(1), w[M.sp]);
        else if (p != null && p < -300 && w[M.sp] >= 500) add('loss', 'В минус ' + nf(-p) + ' за 7 дней', act.charAt(0).toUpperCase() + act.slice(1), -p);
        else {
            var n3 = sum(x.rec, shift(L, -2), L), o7 = sum(x.rec, shift(L, -9), shift(L, -3)), d1 = n3[M.r] > 0 ? n3[M.sp] / n3[M.r] * 100 : null, d0 = o7[M.r] > 0 ? o7[M.sp] / o7[M.r] * 100 : null;
            if (d1 != null && d0 != null && n3[M.sp] >= 1000 && d1 > d0 * 1.5 && d1 - d0 >= 3) add('drr', 'ДРР вырос с ' + pc(d0, 0) + ' до ' + pc(d1, 0) + ' за 3 дня', 'Проверить ставку и цену', n3[M.sp] - n3[M.r] * d0 / 100);
        }
        if (!sum(x.rec, shift(L, -1), L)[M.v] && !out.some(function (f) { return f.id === 'empty'; })) add('noshow', 'Нет показов два дня', w[M.v] ? 'Поднять ставку или проверить бюджет' : 'Поднять ставку до минимальной рабочей', 0);
        return out;
    }

    /* ── рисование ── */
    var TABS = [['sp', 'Расход'], ['o', 'Заказы'], ['drr', 'ДРР'], ['p', 'Прибыль']];
    function val(a, k) { return k === 'drr' ? (a[M.r] > 0 ? a[M.sp] / a[M.r] * 100 : 0) : k === 'p' ? num(a[6]) : num(a[M[k]]); }
    /** Мини-график расхода за 14 дней */
    function spark(rec, last) {
        var v = [], mx = 0, i; for (i = 13; i >= 0; i--) { var a = rec && rec.d[shift(last, -i)], s = a ? a[M.sp] : 0; v.push(s); if (s > mx) mx = s; }
        return '<svg class="aq-sp" viewBox="0 0 84 24" aria-hidden="true">' + v.map(function (s, j) { var h = mx > 0 ? Math.max(s > 0 ? 2 : 1, s / mx * 23) : 1; return '<rect x="' + j * 6 + '" y="' + (24 - h).toFixed(1) + '" width="4" height="' + h.toFixed(1) + '" rx="1"' + (s > 0 ? '' : ' class="z"') + '/>'; }).join('') + '</svg>';
    }
    function line(d, a, note) {
        return '<b>' + d + (note ? '<em>' + note + '</em>' : '') + '</b><span>расход <i>' + nf(a[M.sp]) + '</i></span><span>заказов <i>' + nf(a[M.o]) + '</i></span><span>ДРР <i>' + (a[M.r] > 0 ? pc(a[M.sp] / a[M.r] * 100) : '—') + '</i></span>' + (a[6] == null ? '' : '<span>прибыль <i class="' + (a[6] < 0 ? 'bad' : 'good') + '">' + nf(a[6]) + '</i></span>');
    }
    /** Столбики по дням. days: [[день, [расход, показы, клики, корзины, заказы, сумма, прибыль|null]]], full это последний закрытый день */
    function chart(days, metric, full) {
        var has = days.some(function (x) { return x[1][6] != null; }), m = metric === 'p' && !has ? 'sp' : metric, hi = 0, lo = 0, t = [0, 0, 0, 0, 0, 0, has ? 0 : null];
        days.forEach(function (x) { var v = val(x[1], m); if (v > hi) hi = v; if (v < lo) lo = v; x[1].forEach(function (n, i) { if (n != null && t[i] != null) t[i] += n; }); });
        var H = hi - lo || 1, zero = -lo / H * 100, step = Math.ceil(days.length / 8) || 1, all = line(days.length ? dm(days[0][0]) + ' – ' + dm(days[days.length - 1][0]) : 'Нет данных', t);
        return '<div class="aq-hd"><div class="aq-tb" role="tablist">' + TABS.map(function (x) { return x[0] === 'p' && !has ? '' : '<button type="button" role="tab" data-aqm="' + x[0] + '" aria-selected="' + (x[0] === m) + '" class="' + (x[0] === m ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div><div class="aq-rd" data-all="' + esc(all) + '">' + all + '</div></div>' +
            '<div class="aq-bars">' + days.map(function (x, i) {
                var v = val(x[1], m), h = Math.abs(v) / H * 100;
                return '<span class="aq-d' + (x[0] > full ? ' now' : '') + '" data-rd="' + esc(line(dm(x[0]), x[1], x[0] > full ? 'не полный день' : '')) + '"><u><i class="' + (v < 0 ? 'neg' : '') + '" style="height:' + h.toFixed(1) + '%;bottom:' + (v < 0 ? zero - h : zero).toFixed(1) + '%"></i></u><small>' + ((days.length - 1 - i) % step === 0 ? +x[0].slice(8) + (x[0].slice(8) === '01' || i === 0 ? '.' + x[0].slice(5, 7) : '') : '') + '</small></span>';
            }).join('') + '</div>';
    }
    var api = { reduce: reduce, closed: closed, units: units, campK: campK, profit: profit, edge: edge, flags: flags, sum: sum, spark: spark, chart: chart, nf: nf, pc: pc };
    root.NrAdHq = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;

    /* ── состояние кабинета ── */
    var S = { cab: '', at: 0, rec: null, u: null, tax: 0, bal: {}, balAt: 0, m: 'sp', fl: {} };
    function today() { return root.NrTax ? root.NrTax.today() : new Date(Date.now() + 216e5).toISOString().slice(0, 10); }
    function cabId() { return root.AdsHQ && root.AdsHQ.getFilterCabinetId && root.AdsHQ.getFilterCabinetId() || ''; }
    function mine(c) { if (!doc || !c) return false; if (S.cab !== c) { S.cab = c; S.at = 0; S.balAt = 0; S.rec = S.u = null; S.last = ''; S.bal = {}; S.fl = {}; var d = null; try { d = JSON.parse(localStorage.getItem('nr_aq_' + c) || 'null'); } catch (e) { /* без памяти */ } if (d && d.v === 1) { S.rec = d.rec; S.last = d.last; S.u = d.u; S.tax = d.tax; S.bal = d.bal || {}; } } return true; }
    function save() { try { localStorage.setItem('nr_aq_' + S.cab, JSON.stringify({ v: 1, last: S.last, rec: S.rec, u: S.u, tax: S.tax, bal: S.bal })); } catch (e) { /* место кончилось */ } }
    function last() { return S.last || shift(today(), -1); }
    function kOf(c) { return S.u ? campK(S.rec && S.rec[c.wbId], S.u, c.mainNm) : { k: null, why: '' }; }
    api.ready = function () { return !!S.u; };
    /** Цифры строки таблицы: прибыль, порог ДРР, с заказа, запас, остаток денег */
    api.row = function (c) {
        mine(c.cabinetId); var k = kOf(c), b = S.bal[c.wbId];
        return { ready: !!S.u, k: k.k, why: k.why, profit: num(c.spendToday) || num(c.orders) ? profit(c.orders, c.spendToday, k.k, S.tax) : null, edge: edge(k.k, c.orders, c.revenue7, S.tax), rec: S.rec && S.rec[c.wbId], last: last(), bal: b != null ? b : c.budget, burn: S.rec ? sum(S.rec[c.wbId], shift(last(), -2), last())[0] / 3 : 0, flags: S.fl[c.wbId] || [] };
    };
    api.setBal = function (id, v) { S.bal[id] = v; save(); };
    /** Прибыль по всем кампаниям; если у заметной части расхода нет себестоимости, итог не показываем */
    api.total = function (list) {
        if (!S.u) return null; var p = 0, sp = 0, ok = 0;
        (list || []).forEach(function (c) { var s = num(c.spendToday); if (!s && !num(c.orders)) return; var v = profit(c.orders, s, kOf(c).k, S.tax); sp += s; if (v != null) { p += v; ok += s; } });
        return sp > 0 && ok >= sp * 0.7 ? { p: p, part: ok < sp * 0.99, no: sp - ok } : null;
    };
    api.product = function (nm, orders, spend) { var u = S.u && S.u[nm]; return { ready: !!S.u, u: u || null, profit: u ? profit(orders, spend, u.k, S.tax) : null }; };
    api.edgeNm = function (nm, orders, rev) { var u = S.u && S.u[nm]; return u ? edge(u.k, orders, rev, S.tax) : null; };
    /** Окно кампании: график за 28 дней */
    api.campChart = function (c) {
        var r = S.rec && S.rec[c.wbId]; if (!r) return ''; var t = today(), k = kOf(c).k, out = [];
        for (var i = 27; i >= 0; i--) { var d = shift(t, -i), a = r.d[d] || [0, 0, 0, 0, 0, 0]; out.push([d, a.concat(k == null ? [null] : [profit(a[M.o], a[M.sp], k, S.tax)])]); }
        while (out.length > 7 && !out[0][1][0] && !out[0][1][1]) out.shift();
        return chart(out, S.m, last());
    };
    api.arts = function (c) { var r = S.rec && S.rec[c.wbId]; return r ? r.n : {}; };
    api.unit = function (nm) { return S.u && S.u[nm] || null; };
    if (!doc) return;

    function camps() { var m = root.AdsHQ && root.AdsHQ.getCampaigns ? root.AdsHQ.getCampaigns() : []; return m; }
    function put(el, h) { if (el && el.__h !== h) { el.__h = h; el.innerHTML = h; } }
    /** Дни графика: выбранный период, а если он короче недели, то 14 дней до его конца */
    function period() {
        var r = root.AdsHQ.getRange(), t = today(), b = r.to > t ? t : r.to, a = r.from, n = Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1;
        if (n < 7) a = shift(b, -13); var by = {}, L = camps(), d;
        for (d = a; d <= b; d = shift(d, 1)) by[d] = [0, 0, 0, 0, 0, 0, S.u ? 0 : null];
        L.forEach(function (c) {
            var src = n < 7 ? S.rec && S.rec[c.wbId] && S.rec[c.wbId].d : c.days, k = kOf(c).k; if (!src) return;
            Object.keys(src).forEach(function (x) { var y = by[x]; if (!y) return; for (var i = 0; i < 6; i++) y[i] += src[x][i]; var p = profit(src[x][M.o], src[x][M.sp], k, S.tax); if (p != null && y[6] != null) y[6] += p; });
        });
        if (!api.total(L)) Object.keys(by).forEach(function (x) { by[x][6] = null; });
        return Object.keys(by).sort().map(function (x) { return [x, by[x]]; });
    }
    function paint() {
        if (!root.AdsHQ || !root.AdsHQ.getModelReady || !root.AdsHQ.getModelReady() || !mine(cabId())) return;
        put(doc.getElementById('aq-c'), chart(period(), S.m, last()));
        var L = last(), all = []; S.fl = {};
        if (S.rec && S.u) camps().forEach(function (c) {
            if (c.ended) return; var f = flags({ live: c.live, kind: String(c.paymentType).toLowerCase() === 'cpc' ? 'cpc' : 'cpm', unified: String(c.bidType).toLowerCase() === 'unified', shelves: !!(root.AdvShelves && root.AdvShelves.has(S.cab, c.wbId)), bal: S.bal[c.wbId] }, { rec: S.rec[c.wbId], unit: S.u[c.mainNm], k: kOf(c).k, tax: S.tax, last: L });
            if (f.length) { S.fl[c.wbId] = f; all.push({ c: c, f: f }); }
        });
        // Сначала где теряем, больше потери выше; «можно вернуть» в конце
        all.sort(function (a, b) { return b.f[0].bad - a.f[0].bad || b.f[0].loss - a.f[0].loss; });
        var bad = all.filter(function (x) { return x.f[0].bad; }).length, host = doc.getElementById('aq-f'); if (!host) return;
        if (!S.rec || !S.u) return; // плашки стоят, пока не пришли цифры
        put(host, '<div class="aq-hd"><b class="aq-t">Требует внимания</b><em>' + (bad || '') + '</em></div>' + (all.length ? '<div class="aq-l">' + all.map(function (x) {
            return '<button type="button" data-aqc="' + esc(S.cab + ':' + x.c.wbId) + '" title="' + esc(x.f.map(function (f) { return f.t + '. ' + f.hint; }).join('\n')) + '"><i class="' + (x.f[0].bad ? 'bad' : 'up') + '"></i><span><b>' + esc(x.f[0].t) + '</b><small>' + esc(x.c.name) + '</small></span><em>' + esc(x.f[0].hint) + '</em></button>';
        }).join('') + '</div>' : '<p class="aq-ok">Активные кампании в норме: в плюсе, деньги и остаток есть.</p>'));
    }
    api.paint = paint;
    function changed() { root.AdsHQ.repaint(); }
    async function load(force) {
        var c = cabId(), sb = root.AdsHQ && root.AdsHQ.getDeps && root.AdsHQ.getDeps() && root.AdsHQ.getDeps().supabase, A = root.NrAnalytics;
        if (!mine(c) || !sb || !A || !A.rowsOf || !force && Date.now() - S.at < 600000) return; S.at = Date.now();
        var t = today(), to = shift(t, -1), from = shift(t, -28);
        try {
            var r = await Promise.all([A.rowsOf(sb, 'advertising_daily_stats', c, from, t, '*', 'stat_date'), A.rowsOf(sb, 'rnp_daily_data', c, from, to, '*', 'date'), A.rowsOf(sb, 'rnp_articles', c, '', '', '*'), A.rowsOf(sb, 'wb_stocks', c, '', '', '*'), sb.from('rnp_settings').select('options').eq('cabinet_id', c).limit(1)]);
            if (r[4].error) throw r[4].error; if (S.cab !== c) return;
            var op = r[4].data && r[4].data[0] && r[4].data[0].options || {}, T = root.NrTax; S.tax = T ? num(T.avg(T.rule(op), from, to)) : 0;
            S.rec = reduce(r[0]); S.last = closed(r[0], t); S.u = units(A.abcAgg({ daily: r[1], arts: r[2], stocks: r[3], ads: [], taxPct: S.tax }, from)); save(); changed();
        } catch (e) { if (S.cab === c) S.at = Date.now() - 570000; if (root.console) console.warn('[nr-adhq]', e && e.message); }
    }
    /** Остаток денег активных кампаний: одним запросом, раз в 5 минут */
    async function budgets() {
        var c = cabId(); if (!mine(c) || Date.now() - S.balAt < 300000 || root.NrViewer && root.NrViewer.on || typeof root.callWbProxy !== 'function') return;
        var ids = camps().filter(function (x) { return x.live; }).map(function (x) { return Number(x.wbId); }).slice(0, 40); if (!ids.length) return; S.balAt = Date.now();
        try { var r = await root.callWbProxy('advert_budgets', { ids: ids }, c); if (S.cab !== c || !r || !r.budgets) return; Object.keys(r.budgets).forEach(function (k) { S.bal[k] = num(r.budgets[k]); }); save(); changed(); } catch (e) { if (root.console) console.warn('[nr-adhq] бюджет', e && e.message); }
    }
    api.load = load;
    doc.addEventListener('click', function (e) {
        var m = e.target.closest && e.target.closest('[data-aqm]'); if (m) { S.m = m.dataset.aqm; try { localStorage.setItem('nr_aq_m', S.m); } catch (x) { /* без памяти */ } paint(); if (root.AdsPulse && root.AdsPulse.redrawOpen) root.AdsPulse.redrawOpen(); return; }
        var b = e.target.closest && e.target.closest('[data-aqc]'); if (b && root.AdsPulse) root.AdsPulse.openCard(b.dataset.aqc);
    });
    // Наведение или нажатие на день: его цифры стоят на месте итога
    ['mouseover', 'click'].forEach(function (ev) { doc.addEventListener(ev, function (e) {
        var t = e.target.closest && e.target.closest('.aq-bars'), d = e.target.closest && e.target.closest('.aq-d'); if (!t) { if (S.rd) { S.rd.innerHTML = S.rd.dataset.all; S.rd = null; } return; }
        var rd = t.parentNode.querySelector('.aq-rd'); if (rd && d) { rd.innerHTML = d.dataset.rd; S.rd = rd; }
    }); });
    function init() {
        try { S.m = localStorage.getItem('nr_aq_m') || 'sp'; } catch (e) { /* без памяти */ }
        if (root.AdsHQ && root.AdsHQ.onRendered) root.AdsHQ.onRendered(function () { paint(); load(); budgets(); });
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
