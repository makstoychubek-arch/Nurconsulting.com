/* ПК, дашборд: общий экран WB + Ozon в трёх видах (владелец, 23 декабря 2026: «сделай идеальный дашборд, 3 дизайна, чтоб всё там было»).
   Виды: «Обзор» (прибыль, шесть показателей, сегодня, что важно), «Площадки» (WB против Ozon строка в строку), «Месяц» (календарь прибыли и прогноз).
   Цифры из готовых дней dash_fin_daily и тех же формул, что «Финансы» (NrFin.fromDaily): один лёгкий запрос на все три вида. Заказы из памяти блока «Заказы и выкупы».
   Деньги WB приходят на день позже, поэтому период считается по последний полный день, а прошлый период берётся той же длины.
   Высота блока фиксирована, каркас стоит в dashboard.html. Телефон и гости блок не видят и запросов не шлют. */
(function (root) {
    'use strict';
    var doc = root.document, MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var MONF = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    var VIEWS = [['now', 'Обзор'], ['duel', 'Площадки'], ['month', 'Месяц']];
    var COSTS = [['comm', 'Комиссия', 'prices'], ['logi', 'Логистика', 'ship'], ['pen', 'Штрафы', 'phone-fines'], ['other', 'Прочие удержания', 'rnp'], ['ad', 'Реклама', 'ads'], ['cost', 'Себестоимость', 'unit']];

    // ===== Чистые расчёты (nr-hub_test.js) =====
    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
    function nf(n) { var r = Math.round(num(n)), s = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return (r < 0 ? '−' : '') + s; }
    function p1(x) { return (Math.round(num(x) * 10) / 10).toString().replace('.', ',').replace('-', '−'); }
    function kf(n) { var a = Math.abs(num(n)); return a >= 1e6 ? p1(n / 1e6) + ' млн' : a >= 1000 ? nf(n / 1000) + 'к' : nf(n); }
    function addD(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
    function span(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1; }
    function dm(iso) { return Number(iso.slice(8, 10)) + ' ' + MON[Number(iso.slice(5, 7)) - 1]; }
    function wbReal(r) { return num(r && r.wb && r.wb.tot && r.wb.tot.realization); }
    function ozReal(r) { return num(r && r.oz && r.oz.realization); }
    function byDay(rows) { var m = {}; (rows || []).forEach(function (r) { m[String(r.d).slice(0, 10)] = r; }); return m; }
    /** Последний день, за который деньги уже пришли по всем площадкам (WB отдаёт отчёт на день позже). Ждём не больше трёх дней. */
    function lastFull(map, to, av) {
        for (var i = 0; i < 4; i++) {
            var d = addD(to, -i), r = map[d];
            if (r && (av.wb === false || wbReal(r) > 0) && (av.ozon === false || ozReal(r) > 0)) return d;
        }
        return to;
    }
    function pick(rows, a, b) { return (rows || []).filter(function (r) { var d = String(r.d).slice(0, 10); return d >= a && d <= b; }); }
    function fin(rows, a, b, tax, av) { return span(a, b) > 0 ? root.NrFin.fromDaily(pick(rows, a, b), a, b, tax, av) : null; }
    function tot(f, k) { return f ? num(f.wb[k]) + num(f.oz[k]) : 0; }
    /** Прибыль по дням. Рекламу WB списывает пачкой раз в несколько дней: раскладываем её по дням показов, сумма за период не меняется. */
    function daily(rows, a, b, tax, av) {
        var L = pick(rows, a, b), adv = 0, sp = 0;
        if (av.wb !== false) L.forEach(function (r) { adv += num(r.wb && r.wb.adv); sp += num(r.wb && r.wb.tot && r.wb.tot.ad_spend); });
        return L.map(function (r) {
            var d = String(r.d).slice(0, 10), f = root.NrFin.fromDaily([r], d, d, tax, av); if (!f) return { d: d, p: 0, real: 0, wb: 0, oz: 0 };
            var fix = av.wb !== false && sp > 0 ? num(r.wb && r.wb.adv) - adv * num(r.wb && r.wb.tot && r.wb.tot.ad_spend) / sp : 0;
            return { d: d, wb: f.wb.profit + fix, oz: f.oz.profit, p: f.wb.profit + fix + f.oz.profit, real: tot(f, 'real') };
        });
    }
    function delta(a, b) { return b > 0 && a != null ? (a - b) / b * 100 : null; }
    function orders(map, a, b, av) {
        var o = { wb: 0, oz: 0, all: 0, ok: true }, n = span(a, b);
        for (var i = 0; i < n; i++) { var v = map && map[addD(a, i)]; if (!v) { o.ok = false; continue; } if (av.wb !== false) o.wb += num(v[0]); if (av.ozon !== false) o.oz += num(v[1]); }
        o.all = o.wb + o.oz; return o;
    }
    /** Месяц: факт с 1-го числа по последний полный день, прогноз по среднему дню, прошлый месяц для сравнения. */
    function month(rows, last, tax, av) {
        var a = last.slice(0, 7) + '-01', y = Number(a.slice(0, 4)), m = Number(a.slice(5, 7)), dim = new Date(Date.UTC(y, m, 0)).getUTCDate(), n = span(a, last);
        var pe = addD(a, -1), pa = pe.slice(0, 7) + '-01', cur = fin(rows, a, last, tax, av), prev = fin(rows, pa, pe, tax, av), days = daily(rows, a, last, tax, av);
        var fact = cur ? tot(cur, 'profit') : null, avg = fact == null ? 0 : fact / n, best = null, minus = 0;
        days.forEach(function (x) { if (!best || x.p > best.p) best = x; if (x.p < 0) minus++; });
        return { from: a, y: y, m: m, dim: dim, n: n, fact: fact, real: cur ? tot(cur, 'real') : 0, avg: avg, plan: fact == null ? null : fact + avg * (dim - n), prev: prev ? tot(prev, 'profit') : null, prevM: Number(pa.slice(5, 7)), days: days, best: best, minus: minus };
    }
    /** «Что важно»: коротко, только из цифр. Каждая строка: тон, текст, куда ведёт. */
    function notes(M, extra) {
        var out = [], c = M.cur, p = M.prev, R = tot(c, 'real'), Q = tot(p, 'real');
        if (c && p && R > 0 && Q > 0) {
            var ch = COSTS.map(function (x) { var a = tot(c, x[0]) / R * 100, b = tot(p, x[0]) / Q * 100; return { x: x, a: a, b: b, d: a - b }; }).sort(function (u, v) { return v.d - u.d; });
            var w = ch[0], g = ch[ch.length - 1];
            if (w.d >= 0.5) out.push({ t: 'bad', h: w.x[1] + ' съедает больше', s: p1(w.a) + '% выручки, было ' + p1(w.b) + '%', go: w.x[2] });
            if (g.d <= -0.5) out.push({ t: 'good', h: g.x[1] + ' стала легче', s: p1(g.a) + '% выручки, было ' + p1(g.b) + '%', go: g.x[2] });
        }
        (extra || []).forEach(function (e) { if (e.n > 0) out.unshift({ t: 'bad', h: e.h, s: e.s, go: e.go }); });
        if (c && c.wb.real > 0 && c.oz.real > 0) {
            var a = c.wb.profit / c.wb.real * 100, b = c.oz.profit / c.oz.real * 100, oz = b > a;
            out.push({ t: 'info', h: (oz ? 'Ozon' : 'WB') + ' выгоднее', s: 'со 100 сом остаётся ' + p1(Math.max(a, b)) + ', на ' + (oz ? 'WB ' : 'Ozon ') + p1(Math.min(a, b)), go: 'view:duel' });
        }
        if (M.mon && M.mon.plan != null && M.mon.prev > 0) { var d = delta(M.mon.plan, M.mon.prev); out.push({ t: d >= 0 ? 'good' : 'bad', h: 'Месяц идёт на ' + kf(M.mon.plan), s: (d >= 0 ? '+' : '−') + p1(Math.abs(d)) + '% к прошлому месяцу', go: 'view:month' }); }
        if (M.mon && M.mon.best) out.push({ t: 'info', h: 'Лучший день ' + dm(M.mon.best.d), s: nf(M.mon.best.p) + ' сом прибыли', go: 'view:month' });
        return out.slice(0, 4);
    }
    function model(o) {
        var map = byDay(o.rows), av = o.avail, last = lastFull(map, o.to, av); if (last < o.from) last = o.to;
        var n = span(o.from, last), pt = addD(o.from, -1), pf = addD(pt, 1 - n);
        var M = { from: o.from, to: last, late: last < o.to, n: n, cur: fin(o.rows, o.from, last, o.tax, av), prev: fin(o.rows, pf, pt, o.tax, av), days: daily(o.rows, o.from, last, o.tax, av), ord: orders(o.ob, o.from, last, av), ordP: orders(o.ob, pf, pt, av), bal: o.bal || {}, live: o.live || null, mon: month(o.rows, last, o.tax, av), av: av };
        M.notes = M.cur ? notes(M, o.extra) : [];
        return M;
    }

    // ===== Отрисовка. M = null: тот же каркас, цифры плашками =====
    function sk(M, html, ph) { return M ? html : '<span class="nr-skel">' + (ph || '000 000') + '</span>'; }
    function dot(c) { return '<i class="hub-d" style="background:var(--' + c + ')"></i>'; }
    function pill(d) { if (d == null || !isFinite(d)) return '<em class="hub-pl"></em>'; var up = d >= 0; return '<em class="hub-pl ' + (Math.abs(d) < 0.05 ? '' : up ? 'g' : 'r') + '">' + (up ? '↑' : '↓') + ' ' + p1(Math.abs(d)) + '%</em>'; }
    /** Расход: сдвиг доли от выручки в п.п. (сумма растёт вместе с продажами и сама по себе ничего не говорит) */
    function pillPp(d) { if (d == null || !isFinite(d)) return '<em class="hub-pl"></em>'; return '<em class="hub-pl ' + (Math.abs(d) < 0.05 ? '' : d < 0 ? 'g' : 'r') + '" title="доля от выручки к прошлому периоду">' + (d >= 0 ? '↑' : '↓') + ' ' + p1(Math.abs(d)) + ' п.п.</em>'; }
    function share(f, k) { var R = tot(f, 'real'); return R > 0 ? tot(f, k) / R * 100 : null; }
    function split(a, b) { var s = Math.max(0, a) + Math.max(0, b), w = s > 0 ? Math.max(0, a) / s * 100 : 0; return '<div class="hub-sp"><i style="width:' + w.toFixed(1) + '%;background:var(--wb)"></i><i style="width:' + (s > 0 ? 100 - w : 0).toFixed(1) + '%;background:var(--oz)"></i></div>'; }
    function two(M, a, b) { return '<div class="hub-two"><span>' + dot('wb') + 'WB <b>' + sk(M, a, '000') + '</b></span><span>' + dot('oz') + 'Ozon <b>' + sk(M, b, '000') + '</b></span></div>'; }
    function kpi(M, t, v, unit, d, pp, a, b, go) {
        return '<button type="button" class="hub-c hub-k" data-go="' + go + '"><div class="hub-t"><span>' + t + '</span>' + (M ? (pp ? pillPp(d) : pill(d)) : '') + '</div><div class="hub-v">' + sk(M, v) + (unit ? ' <small>' + unit + '</small>' : '') + '</div>' +
            split(M ? a.v : 1, M ? b.v : 1) + two(M, M ? a.s : '', M ? b.s : '') + '</button>';
    }
    function bars(days, key) {
        if (key) days = days.map(function (x) { return { d: x.d, p: x[key] }; });
        var W = 600, H = 120, mx = 1, mn = 0; days.forEach(function (x) { mx = Math.max(mx, x.p); mn = Math.min(mn, x.p); });
        var k = H / (mx - mn), z = mx * k, w = W / Math.max(1, days.length);
        return '<svg class="hub-bars" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + days.map(function (x, i) {
            var h = Math.max(1.5, Math.abs(x.p) * k); return '<g><title>' + dm(x.d) + ': ' + nf(x.p) + ' сом</title><rect x="' + (i * w).toFixed(1) + '" y="0" width="' + w.toFixed(1) + '" height="' + H + '" fill="transparent"/><rect x="' + (i * w + w * 0.16).toFixed(1) + '" y="' + (x.p >= 0 ? z - h : z).toFixed(1) + '" width="' + (w * 0.68).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + (x.p < 0 ? 'var(--hub-r)' : 'currentColor') + '"/></g>';
        }).join('') + '</svg>';
    }
    function money(f, k) { return { a: { v: f ? f.wb[k] : 0, s: nf(f ? f.wb[k] : 0) }, b: { v: f ? f.oz[k] : 0, s: nf(f ? f.oz[k] : 0) } }; }
    function viewNow(M) {
        var c = M && M.cur, p = M && M.prev, pr = tot(c, 'profit'), R = tot(c, 'real'), mg = R > 0 ? pr / R * 100 : 0;
        var card = function (t, k, cost, go) { var m = money(c, k), sh = share(c, k), sp = share(p, k); return kpi(M, t + (cost ? ' · ' + (sh == null ? '0' : p1(sh)) + '%' : ''), nf(tot(c, k)), '', !p ? null : cost ? (sh == null || sp == null ? null : sh - sp) : delta(tot(c, k), tot(p, k)), cost, m.a, m.b, go); };
        var h = '<div class="hub-now"><button type="button" class="hub-c hub-hero" data-go="rnp"><div class="hub-t"><span>Операционная прибыль</span>' + (M && p ? pill(delta(pr, tot(p, 'profit'))) : '') + '</div>' +
            '<div class="hub-big">' + sk(M, nf(pr), '0 000 000') + ' <small>сом</small></div><div class="hub-hs">' + sk(M, 'маржа ' + p1(mg) + '% · ' + nf(M ? pr / M.n : 0) + ' сом в день', 'маржа 00% · 00 000 сом в день') + '</div>' +
            (M ? bars(M.days) : '<div class="hub-bars"></div>') + split(M ? c.wb.profit : 1, M ? c.oz.profit : 1) + two(M, M ? nf(c.wb.profit) : '', M ? nf(c.oz.profit) : '') + '</button>';
        var o = M && M.ord, bl = M && M.bal || {}, okB = bl.wb != null || bl.oz != null;
        h += '<div class="hub-ks">' + card('Реализация', 'real', false, 'rnp') +
            kpi(M, 'Заказы', o ? (o.ok ? nf(o.all) : '—') : '', 'шт', o && o.ok && M.ordP.ok ? delta(o.all, M.ordP.all) : null, false, { v: o ? o.wb : 0, s: nf(o ? o.wb : 0) }, { v: o ? o.oz : 0, s: nf(o ? o.oz : 0) }, 'rnp') +
            card('К выводу', 'net', false, 'rnp') + card('Реклама', 'ad', true, 'ads') + card('Логистика', 'logi', true, 'ship') +
            kpi(M, 'На балансе сейчас', okB ? '≈ ' + nf(num(bl.wb) + num(bl.oz)) : '—', '', null, false, { v: num(bl.wb), s: bl.wb == null ? '—' : nf(bl.wb) }, { v: num(bl.oz), s: bl.oz == null ? '—' : nf(bl.oz) }, 'rnp') + '</div>';
        var L = M && M.live, q = L && L.y > 0 ? Math.min(100, L.t / L.y * 100) : 0;
        h += '<div class="hub-c hub-live"><div class="hub-t"><span>Сегодня · заказы WB</span></div><div class="hub-v">' + sk(M, L ? nf(L.t) : '—', '000') + ' <small>шт</small></div><div class="hub-sp"><i style="width:' + q.toFixed(1) + '%;background:var(--wb)"></i></div><div class="hub-two"><span>' + sk(M, L ? (L.t > L.y ? 'уже больше, чем вчера (' + nf(L.y) + ')' : p1(q) + '% от вчерашних ' + nf(L.y)) : 'ещё нет данных', '00% от вчерашних 000') + '</span></div></div>';
        h += '<div class="hub-c hub-nt"><div class="hub-t"><span>Что важно</span></div><div class="hub-nl">' + (M ? M.notes : [0, 0, 0, 0]).map(function (x) {
            return x ? '<button type="button" data-go="' + x.go + '"><i class="' + x.t + '"></i><b>' + x.h + '</b><span>' + x.s + '</span></button>' : '<div class="hub-ns"><i class="nrs"></i><i class="nrs"></i></div>';
        }).join('') + '</div></div></div>';
        return h;
    }
    function viewDuel(M) {
        var c = M && M.cur, w = c ? c.wb : {}, o = c ? c.oz : {}, hasO = !c || c.hasOz;
        var mg = function (x) { return num(x.real) > 0 ? x.profit / x.real * 100 : 0; }, a = mg(w), b = mg(o);
        var side = function (n, k, x, m, win) { return '<div class="hub-side' + (win ? ' win' : '') + '" style="--c:var(--' + k + ')"><div class="hub-t"><span>' + dot(k) + n + '</span>' + (M && M.prev ? pill(delta(x.profit, M.prev[k].profit)) : '') + '</div><div class="hub-v">' + sk(M, nf(x.profit)) + ' <small>сом прибыли</small></div><div class="hub-sb">' + (M ? bars(M.days, k) : '') + '</div><div class="hub-hundred"><b>' + sk(M, p1(m), '00') + '</b><span>сом остаётся<br>с каждых 100 сом</span></div></div>'; };
        var bar = function (v, r, k, l) { var q = num(r) > 0 ? Math.abs(num(v)) / r * 100 : 0; return '<div class="hub-bar ' + (l ? 'l' : '') + '"><i style="width:' + Math.min(100, q * 1.6).toFixed(1) + '%;background:var(--' + k + ')"></i></div>'; };
        var row = function (t, k, cost) {
            var x = num(w[k]), y = num(o[k]), px = num(w.real) > 0 ? x / w.real * 100 : 0, py = num(o.real) > 0 ? y / o.real * 100 : 0;
            var bw = M && hasO && Math.abs(px - py) >= 0.1 && k !== 'real' ? (cost ? px < py : px > py) : null;
            var v = function (n, q, best) { return '<div class="hub-n' + (best ? ' best' : '') + '"><b>' + sk(M, nf(cost ? -n : n)) + '</b><u>' + (M && k !== 'real' ? (cost && q < 0 ? '+' + p1(-q) : p1(q)) + '%' : '') + '</u></div>'; };
            return '<div class="hub-r' + (cost || k === 'real' ? '' : ' key') + '">' + v(x, px, bw === true) + bar(x, w.real, 'wb', 1) + '<span>' + t + '</span>' + bar(y, o.real, 'oz') + v(y, py, bw === false) + '</div>';
        };
        return '<div class="hub-duel">' + side('Wildberries', 'wb', w, a, !!M && hasO && a > b) + '<div class="hub-c hub-tb">' + row('Реализация', 'real') + COSTS.slice(0, 5).map(function (x) { return row(x[1], x[0], 1); }).join('') + row('К выводу', 'net') + row('Себестоимость', 'cost', 1) + row('Прибыль', 'profit') + '</div>' + side('Ozon', 'oz', o, b, !!M && hasO && b > a) + '</div>';
    }
    function viewMonth(M, sel) {
        var X = M && M.mon, h = '<div class="hub-mon"><div class="hub-c hub-cal"><div class="hub-t"><span>' + (X ? MONF[X.m - 1] + ' ' + X.y : 'Месяц') + ' · прибыль по дням, сом</span></div><div class="hub-wd">' + ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div class="hub-days" style="--w:' + (X ? Math.ceil((X.dim + (new Date(Date.UTC(X.y, X.m - 1, 1)).getUTCDay() + 6) % 7) / 7) : 5) + '">';
        var i, off = X ? (new Date(Date.UTC(X.y, X.m - 1, 1)).getUTCDay() + 6) % 7 : 0, mx = 1, by = {};
        if (X) X.days.forEach(function (d) { by[d.d] = d; mx = Math.max(mx, d.p); });
        for (i = 0; i < off; i++) h += '<span></span>';
        for (i = 1; i <= (X ? X.dim : 31); i++) {
            var iso = X ? addD(X.from, i - 1) : '', d = by[iso], f = d ? Math.max(0, d.p) / mx : 0;
            h += d ? '<button type="button" data-day="' + iso + '" class="' + (d.p < 0 ? 'neg ' : '') + (f > 0.55 ? 'inv ' : '') + (sel === iso ? 'on ' : '') + (X.best && X.best.d === iso ? 'top' : '') + '" style="--f:' + Math.round(6 + f * 94) + '%"><u>' + i + '</u><b>' + kf(d.p) + '</b></button>' : '<div class="' + (X ? 'fut' : 'nrs') + '"><u>' + (X ? i : '') + '</u></div>';
        }
        h += '</div></div><div class="hub-side2">';
        var dl = X ? delta(X.plan, X.prev) : null, top = X ? Math.max(num(X.plan), num(X.prev), 1) : 1, S = X && by[sel];
        h += '<div class="hub-c hub-hero"><div class="hub-t"><span>Прогноз прибыли за месяц</span>' + (X ? pill(dl) : '') + '</div><div class="hub-big">' + sk(X, X && X.plan != null ? nf(X.plan) : '—', '0 000 000') + ' <small>сом</small></div><div class="hub-hs">' + sk(X, 'заработано ' + nf(X && X.fact) + ' за ' + (X && X.n) + ' дн.', 'заработано 000 000') + '</div>' +
            '<div class="hub-goal"><i style="width:' + (X ? Math.max(0, num(X.fact) / top * 100).toFixed(1) : 0) + '%"></i>' + (X && X.prev > 0 ? '<s style="left:' + (X.prev / top * 100).toFixed(1) + '%"></s>' : '') + '</div><div class="hub-hs">' + sk(X, X && X.prev != null ? MONF[X.prevM - 1] + ': ' + nf(X.prev) + (X.prev > 0 ? (X.fact >= X.prev ? ', уже обогнали' : ', осталось ' + nf(X.prev - X.fact)) : '') : 'прошлого месяца в базе нет', 'Месяц: 000 000') + '</div></div>';
        h += '<div class="hub-c hub-dayc"><div class="hub-t"><span>' + (S ? dm(S.d) : 'Лучший день' + (X && X.best ? ' · ' + dm(X.best.d) : '')) + '</span></div>';
        var Z = S || (X && X.best);
        h += '<div class="hub-v">' + sk(X, Z ? nf(Z.p) : '—') + ' <small>сом прибыли</small></div>' + two(X, Z ? nf(Z.wb) : '—', Z ? nf(Z.oz) : '—') + '<div class="hub-two"><span>реализация <b>' + sk(X, Z ? nf(Z.real) : '—') + '</b></span></div></div>';
        h += '<div class="hub-c hub-st"><div><b>' + sk(X, X && nf(X.avg)) + '</b><span>сом в среднем за день</span></div><div><b>' + sk(X, X && String(X.minus), '0') + '</b><span>дней в минус</span></div><div><b>' + sk(X, X && String(X.dim - X.n), '0') + '</b><span>дней осталось</span></div></div></div></div>';
        return h;
    }

    root.NrHub = { model: model, lastFull: lastFull, daily: daily, notes: notes, month: month, delta: delta, nf: nf, views: { now: viewNow, duel: viewDuel, month: viewMonth } };
    if (!doc) return;

    // ===== Данные и события =====
    var S = { view: 'now', raw: null, cab: '', seq: 0, sel: '', html: '', busy: '' };
    try { var sv = localStorage.getItem('nr_hub_view'); if (VIEWS.some(function (v) { return v[0] === sv; })) S.view = sv; } catch (e) { /* без памяти: «Обзор» */ }
    function $(id) { return doc.getElementById(id); }
    function db() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } } // eslint-disable-line no-undef
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function today() { return new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); }
    function shown() { var h = $('nr-hub'); return !!h && !(root.NrViewer && root.NrViewer.on) && root.getComputedStyle(h).display !== 'none'; }
    function avail() { var a = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : {}, m = S.view === 'duel' ? 'all' : root.NrMp && root.NrMp.get ? root.NrMp.get() : 'all'; // «Площадки» всегда сравнивает обе
        return { wb: a.wb !== false && m !== 'ozon', ozon: a.ozon !== false && m !== 'wb' }; }
    function badge(go) { var e = doc.querySelector('#nr-qb [data-go="' + go + '"] .pp-badge'); return e ? num(e.textContent) : 0; }
    // В память кладём только ненулевые поля: 90 дней занимают около 30 КБ
    function slim(rows) { var z = function (o) { var r = {}; Object.keys(o || {}).forEach(function (k) { if (k !== 'd' && num(o[k])) r[k] = Math.round(num(o[k])); }); return r; }; return rows.map(function (r) { return { d: String(r.d).slice(0, 10), wb: r.wb ? { adv: num(r.wb.adv), tot: z(r.wb.tot) } : null, oz: z(r.oz), cost_wb: num(r.cost_wb), cost_oz: num(r.cost_oz) }; }); }
    function build() {
        var c = cab(), r = range(), R = S.raw; if (!R || S.cab !== c || !root.NrFin || !r[0] || !r[1]) return null;
        var pe = badge('phone-fines'), rv = badge('phone-reviews');
        var M = model({ rows: R.rows, from: r[0], to: r[1], tax: R.tax, avail: avail(), ob: rd('nr_ob_d3_' + c), bal: { wb: avail().wb ? R.bw : null, oz: avail().ozon ? R.bo : null }, live: avail().wb ? R.live : null, extra: [{ n: rv, h: 'Ждут ответа: ' + rv, s: 'отзывы и вопросы покупателей', go: 'phone-reviews' }, { n: pe, h: 'Новые штрафы: ' + pe, s: 'посмотрите, за что', go: 'phone-fines' }] });
        return M.cur ? M : null;
    }
    function paint() {
        var h = $('nr-hub'), b = $('nr-hub-b'); if (!h || !b || !shown()) return;
        var M = null; try { M = build(); } catch (e) { if (root.console) console.warn('[nr-hub]', e && e.message); }
        h.querySelectorAll('[data-v]').forEach(function (x) { x.setAttribute('aria-selected', String(x.getAttribute('data-v') === S.view)); });
        var r = range(), n = r[0] && r[1] ? span(r[0], r[1]) : 0;
        h.querySelectorAll('[data-n]').forEach(function (x) { x.setAttribute('aria-selected', String(Number(x.getAttribute('data-n')) === n)); });
        var inf = $('nr-hub-i'), it = M ? (S.view === 'month' ? 'деньги по ' + dm(M.mon.days.length ? M.mon.days[M.mon.days.length - 1].d : M.to) : dm(M.from) + ' – ' + dm(M.to) + (M.late ? ' · деньги за ' + dm(addD(M.to, 1)) + ' ещё не пришли' : '')) : ''; if (inf && inf.textContent !== it) inf.textContent = it;
        var html = S.view === 'duel' ? viewDuel(M) : S.view === 'month' ? viewMonth(M, S.sel) : viewNow(M);
        if (html !== S.html) { S.html = html; b.innerHTML = html; }
    }
    async function refresh(force) {
        var c = cab(), r = range(); if (!c || !r[0] || !r[1] || !shown()) return;
        if (S.cab !== c) { S.cab = c; S.sel = ''; var k = rd('nr_hub_' + c); S.raw = k && k.rows ? k : null; }
        paint();
        var n = span(r[0], r[1]), pm = addD(today().slice(0, 7) + '-01', -1).slice(0, 7) + '-01', want = [addD(r[0], -n), pm].sort()[0], to = [today(), r[1]].sort()[1], sb = db();
        if (!sb || S.busy === c + want) return;
        if (!force && S.raw && S.raw.from <= want && S.raw.to >= to && Date.now() - S.raw.at < 120000) return;
        var seq = ++S.seq; S.busy = c + want;
        var q = function (p) { return Promise.resolve(p).then(function (x) { return x && !x.error ? x.data : null; }, function () { return null; }); }, y = addD(today(), -1), old = S.raw || {},
            cnt = function (d) { return Promise.resolve(sb.from('wb_orders').select('id', { count: 'exact', head: true }).eq('cabinet_id', c).eq('order_date', d)).then(function (z) { return z && !z.error && z.count != null ? z.count : null; }, function () { return null; }); };
        try {
            var x = await Promise.all([
                q(sb.from('dash_fin_daily').select('d,wb,oz,cost_wb,cost_oz').eq('cabinet_id', c).gte('d', want).lte('d', to).order('d', { ascending: true })),
                q(sb.from('rnp_settings').select('options').eq('cabinet_id', c).maybeSingle()),
                cnt(today()), cnt(y),
                q(sb.from('wb_balance_daily').select('date,current').eq('cabinet_id', c).order('date', { ascending: false }).limit(1)),
                q(sb.from('ozon_balance_daily').select('d,closing').eq('cabinet_id', c).order('d', { ascending: false }).limit(1)),
                q(sb.from('exchange_rates').select('rate').eq('pair', 'RUB_KGS').order('date', { ascending: false }).limit(1))
            ]);
            if (seq !== S.seq || c !== cab()) return;
            if (!x[0]) { if (!S.raw && root.NrUi && root.NrUi.failOver) root.NrUi.failOver($('nr-hub'), 'hub', function () { refresh(true); }); return; } // прежние цифры остаются на месте
            if (root.NrUi && root.NrUi.failOff) root.NrUi.failOff($('nr-hub'), 'hub');
            var o = x[1] && x[1].options || {}, rate = num(x[6] && x[6][0] && x[6][0].rate) || num(rd('nr_rub_kgs_v1'));
            S.raw = { at: Date.now(), from: want, to: to, rows: slim(x[0]), tax: x[1] === null && old.tax != null ? old.tax : o.taxOn === true ? Math.min(60, Math.max(0, num(o.taxPct))) : 0,
                live: x[2] != null && x[3] != null ? { t: x[2], y: x[3] } : old.live || null, bw: x[4] ? (x[4][0] ? num(x[4][0].current) : null) : old.bw, bo: x[5] && rate ? (x[5][0] ? num(x[5][0].closing) * rate : null) : old.bo };
            try { localStorage.setItem('nr_hub_' + c, JSON.stringify(S.raw)); } catch (e) { /* без памяти: покажем после загрузки */ }
            paint();
        } finally { if (seq === S.seq) S.busy = ''; }
    }
    function click(e) {
        var t = e.target.closest ? e.target.closest('[data-v],[data-n],[data-mo],[data-day],[data-go]') : null; if (!t) return;
        var g = function (a) { return t.getAttribute(a); }, setV = function (v) { S.view = v; try { localStorage.setItem('nr_hub_view', v); } catch (x) { /* до перезагрузки */ } paint(); };
        if (g('data-v')) { setV(g('data-v')); return; }
        if (g('data-n')) { var to = addD(today(), -1); if (root.nrSetPeriod) root.nrSetPeriod(addD(to, 1 - Number(g('data-n'))), to); paint(); return; }
        if (g('data-day')) { S.sel = S.sel === g('data-day') ? '' : g('data-day'); paint(); return; }
        var go = g('data-go'); if (go.indexOf('view:') === 0) setV(go.slice(5)); else if (root.NrQb) root.NrQb.go(go);
    }
    function init() {
        var h = $('nr-hub'); if (!h || h.__init) return; h.__init = true;
        h.addEventListener('click', click);
        ['nr-period', 'cabinet-changed', 'nr-mp-change'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(refresh, 0); }); });
        doc.addEventListener('nr-ob-paint', paint);
        var tm = 0; root.addEventListener('resize', function () { clearTimeout(tm); tm = setTimeout(refresh, 200); });
        setInterval(function () { if (!doc.hidden && doc.querySelector('#tab-dashboard.active')) refresh(true); }, 5 * 60e3);
        doc.addEventListener('visibilitychange', function () { if (!doc.hidden && doc.querySelector('#tab-dashboard.active')) refresh(); });
        paint(); setTimeout(refresh, 0); setTimeout(refresh, 1500); setTimeout(paint, 5000); // значки «Штрафы» и «Отзывы» приходят позже
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
