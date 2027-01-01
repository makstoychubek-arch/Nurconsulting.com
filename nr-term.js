/* Дашборд-терминал (владелец, 27 декабря 2026, макет «NR Space: дашборд-терминал», «делай на сайте»).
   Слева чистая прибыль и из чего она сложилась, справа график по дням (TradingView Lightweight Charts, файл в vendor), снизу товары.
   Цифры: готовые дни из dash_fin_daily, формулы площадок те же, что в «Финансах» и РНП (NrFin.calcWb / calcOz), расходы из «Логистика → Расходы».
   Реклама WB: недельное списание разложено на дни недели по расходу кампаний (неделя на стыке месяцев делится, как у WB), сумма не меняется.
   Каркас стоит в dashboard.html (#nr-term), скрипт меняет только содержимое; прошлые цифры лежат в памяти устройства (nr_tm_v1_<кабинет>).
   Гости (data-viewer) терминал не видят, у них прежний блок «Заказы и выкупы». Ссылка на TradingView под графиком нужна по лицензии. */
(function (root) {
    'use strict';
    var TX = root.NrTax || (typeof require === 'function' ? require('./nr-tax.js') : null);
    var doc = root.document, MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var MONTH = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    var ROWS = [['real', 'Реализация'], ['comm', 'Комиссия'], ['logi', 'Логистика'], ['ad', 'Реклама'], ['oth', 'Прочее'], ['cost', 'Себестоимость'], ['tax', 'Налог'], ['exp', 'Расходы'], ['np', 'Чистая прибыль']];
    var LIB = '/vendor/lightweight-charts-5.3.0.js';

    // ===== Числа и даты =====
    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
    function nf(n) { n = Math.round(num(n)); return (n < 0 ? '−' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function kf(n) { var a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace('.', ',').replace('-', '−') + ' млн' : a >= 1000 ? nf(n / 1000) + ' тыс' : nf(n); }
    function pf(n, d) { return num(n).toFixed(d === undefined ? 1 : d).replace('.', ',').replace('-', '−') + '%'; }
    function sg(n) { return n >= 0 ? 'pos' : 'neg'; }
    function growth(d, x) { return d >= 200 ? 'в ' + x.toFixed(1).replace('.', ',').replace(',0', '') + ' раза' : (d >= 0 ? '+' : '') + pf(d, 0); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function shift(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
    function dm(iso) { return +iso.slice(8) + ' ' + MON[+iso.slice(5, 7) - 1]; }
    function span(a, b) { return a === b ? dm(a) : a.slice(0, 7) === b.slice(0, 7) ? +a.slice(8) + '–' + dm(b) : dm(a) + ' – ' + dm(b); }
    function monthEnd(iso) { return new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).toISOString().slice(0, 10); }

    // ===== Расчёт (проверяется nr-term_test.js) =====
    /** Готовые дни базы → короткие строки: площадка [реализация, комиссия, логистика, реклама, прочее, себестоимость], sp: расход кампаний WB. */
    function compact(rows, F, till) {
        var out = (rows || []).filter(function (r) { return String(r.d).slice(0, 10) <= till; }).map(function (r) {
            var t = r.wb && r.wb.tot || {}, w = F.calcWb([t], [{ ded_adv: r.wb && r.wb.adv }], num(r.cost_wb), 0), o = F.calcOz(r.oz && Object.keys(r.oz).length ? [r.oz] : [], num(r.cost_oz), 0);
            var f = function (x) { return [x.real, x.comm, x.logi, x.ad, x.pen + x.other, x.cost].map(function (v) { return Math.round(num(v) * 100) / 100; }); };
            return { d: String(r.d).slice(0, 10), w: f(w), o: f(o), sp: num(t.ad_spend) };
        }).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
        // Отчёт WB (и начисления Ozon) за последний день приходит позже: расход рекламы без продаж не показываем убытком, день ждёт отчёта
        ['w', 'o'].forEach(function (k) {
            var dead = function (x) { return !x[k][0] && !x[k][2]; }, i = out.length - 1;
            if (!out.slice(-8).some(function (x) { return !dead(x); })) return;
            for (; i >= 0 && dead(out[i]); i--) { out[i].wt = (out[i].wt || '') + k; if (k === 'w') out[i].sp = 0; else out[i].o[3] = 0; }
        });
        return spreadAds(out);
    }
    /** Списание рекламы WB приходит одной суммой за неделю (пн–вс, на стыке месяцев двумя). Раскладываем по расходу кампаний; списания ещё нет: берём расход. */
    function spreadAds(days) {
        var g = {};
        days.forEach(function (x) { var t = new Date(x.d + 'T00:00:00Z'), k = x.d.slice(0, 7) + addDays(x.d, -((t.getUTCDay() + 6) % 7)); (g[k] = g[k] || []).push(x); });
        Object.keys(g).forEach(function (k) {
            var L = g[k], ch = L.reduce(function (s, x) { return s + x.w[3]; }, 0), sp = L.reduce(function (s, x) { return s + x.sp; }, 0);
            L.forEach(function (x) { x.w[3] = ch <= 0 ? x.sp : sp > 0 ? ch * x.sp / sp : ch / L.length; });
        });
        return days;
    }
    /** Модель для показа. tax(d, к выводу, реализация) → налог; exp(d) → расходы дня; ord: {день: [WB, Ozon]}. */
    function model(days, ord, tax, exp) {
        var one = function (d, a, q) { var net = a[0] - a[1] - a[2] - a[3] - a[4], t = tax(d, net, a[0]); return { real: a[0], comm: a[1], logi: a[2], ad: a[3], oth: a[4], cost: a[5], tax: t, exp: 0, np: net - a[5] - t, ord: q }; };
        var W = [], O = [], A = [], D = days.map(function (x) {
            var q = ord && ord[x.d] || [0, 0], w = one(x.d, x.w, num(q[0])), o = one(x.d, x.o, num(q[1])), s = {};
            Object.keys(w).forEach(function (k) { s[k] = w[k] + o[k]; });
            s.exp = num(exp(x.d)); s.np -= s.exp; w.wt = o.wt = s.wt = x.wt || ''; W.push(w); O.push(o); A.push(s); return x.d;
        });
        return { D: D, wb: W, ozon: O, all: A };
    }
    function sum(A, a, b, k) { var s = 0; for (var i = Math.max(0, a); i <= b; i++) s += A[i][k]; return s; }
    /** Период: a..b индексы дней, pa..pb такой же прошлый отрезок (−1, если его нет целиком). m0, m1, m2 месяцы, 7/14/28 дни, all всё. */
    function range(D, per) {
        var last = D.length - 1, a = 0, b = last, pa = -1, pb = -1;
        if (per[0] === 'm') {
            var t = new Date(D[last].slice(0, 7) + '-01T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() - Number(per[1]));
            var m = t.toISOString().slice(0, 7); t.setUTCMonth(t.getUTCMonth() - 1);
            var pm = t.toISOString().slice(0, 7), of = function (x) { var i = [-1, -1]; D.forEach(function (d, j) { if (d.slice(0, 7) === x) { if (i[0] < 0) i[0] = j; i[1] = j; } }); return i; };
            var c = of(m), p = of(pm); if (c[0] < 0) return { a: 0, b: -1, pa: -1, pb: -1 };
            a = c[0]; b = c[1]; if (p[0] >= 0 && D[p[0]].slice(8) === '01') { pa = p[0]; pb = Math.min(p[1], pa + (b - a)); }
        } else if (per !== 'all') { a = Math.max(0, last - Number(per) + 1); pa = a - Number(per); pb = a - 1; if (pa < 0) pa = pb = -1; }
        return { a: a, b: b, pa: pa, pb: pb };
    }
    function perName(per, lastDay) { return per === 'all' ? 'Всё время' : per[0] === 'm' ? MONTH[(+lastDay.slice(5, 7) - 1 - Number(per[1]) + 12) % 12] : per + ' дней'; }
    /** Месяц только начался, а ни одного полного дня ещё нет: сами показываем прошлый, пока человек не выбрал период рукой
     *  пометка nr_tm_auto: прошлый месяц выбрали мы, при следующем заходе он сам сменится текущим */
    function month0(M) {
        var D = M.D;
        if (!S.last) { try { S.auto = S.per === 'm1' && localStorage.getItem('nr_tm_auto') ? 1 : 0; } catch (e) { /* без памяти */ } } else if (S.per !== S.last) S.pick = 1;
        if (S.pick) S.auto = 0; else if (S.auto || S.per === 'm0') { S.auto = early(M, range(D, 'm0')) ? 1 : 0; S.per = S.auto ? 'm1' : 'm0'; }
        try { if (S.auto) localStorage.setItem('nr_tm_auto', '1'); else localStorage.removeItem('nr_tm_auto'); } catch (e) { /* без памяти */ }
        S.last = S.per;
        return M;
    }
    function early(M, R) { if (R.b < 0 || R.pa < 0) return false; for (var i = R.a; i <= R.b; i++) if (!M.all[i].wt) return false; return true; }
    model.early = early;
    /** Прогноз до конца месяца: средний день за последнюю полную неделю (день без отчёта не считаем), разовые расходы не повторяем. */
    function forecast(A, D, k) {
        var end0 = D.length - 1, last = end0, av = 0; while (last > 0 && A[last].wt) last--;
        var from = Math.max(0, last - 6), out = [], end = monthEnd(D[end0]);
        for (var i = from; i <= last; i++) av += (k === 'np' ? A[i].np + A[i].exp : A[i][k]) / (last - from + 1);
        for (var d = addDays(D[end0], 1), v = 0; d <= end; d = addDays(d, 1)) out.push([d, v += av]);
        return out;
    }
    var COLOR = { черный: 'чёрный', черная: 'чёрная', желтый: 'жёлтый', зеленый: 'зелёный' };
    function pretty(s) {
        var t = String(s || '').replace(/[_-]+/g, ' ').replace(/(^|\s)(костюм|брючный|новый|ип|осоо)(?=\s|$)/gi, ' ').replace(/\s+/g, ' ').trim().split(' ').map(function (w) { return COLOR[w.toLowerCase()] || w; }).join(' ');
        return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Товар';
    }

    // ===== Состояние =====
    var S = { cab: '', data: null, seq: 0, at: 0, mp: 'all', per: 'm0', mode: 'cum', met: 'np', on: { wb: 1, oz: 1, avg: 1, prev: 1, fc: 1 }, hid: 0, nm: null, arts: null, ch: null };
    try { var sv = JSON.parse(localStorage.getItem('nr_tm_view') || '{}'); ['per', 'mode', 'hid'].forEach(function (k) { if (sv[k]) S[k] = sv[k]; }); } catch (e) { /* без памяти */ }
    function keep() { try { localStorage.setItem('nr_tm_view', JSON.stringify({ per: S.per, mode: S.mode, hid: S.hid })); } catch (e) { /* без памяти */ } }
    function $(id) { return doc.getElementById(id); }
    function put(id, h) { var el = $(id); if (el && el.__h !== h) { el.innerHTML = h; el.__h = h; } }
    function db() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function phone() { return !!root.matchMedia && root.matchMedia('(max-width: 768px)').matches; }
    function guest() { return !!(root.NrViewer && root.NrViewer.on); }
    function staff() { return doc.documentElement.classList.contains('nr-fr') && !!root.NrFinRep; }
    function avail() { var a = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true }; return { wb: a.wb !== false, ozon: a.ozon !== false }; }
    /** Площадка: на ПК переключатель шапки, на телефоне свой (в шапке дашборда там всегда «Вместе»). */
    function mp() { var a = avail(), m = phone() ? S.mp : root.NrMp ? root.NrMp.get() : 'all'; return !a.wb ? 'ozon' : !a.ozon ? 'wb' : m; }
    function setMp(m) { S.mp = m; if (!phone() && root.NrMp) root.NrMp.set(m); paint(); }
    function yesterday() { try { var y = root.nrYesterday && root.nrYesterday(); if (y) return y; } catch (e) { /* свой расчёт */ } return new Date(Date.now() + 216e5 - 864e5).toISOString().slice(0, 10); }
    /** Расходы кабинета общие: строка есть, когда показаны обе площадки или площадка одна. */
    function showExp(m) { var a = avail(); return staff() && (m === 'all' || !a.wb || !a.ozon); }
    function getModel() {
        var c = S.cab, st = staff(), rule = S.data.tax;
        return month0(model(S.data.days, S.data.ord, function (d, net) { return net * TX.at(rule, d) / 100; }, function (d) { return st && root.NrFinRep.cab() === c ? root.NrFinRep.sum(d, d, null) : 0; }));
    }

    // ===== Левая колонка =====
    function spark(v, color, w, h) {
        if (v.length < 2) return '<svg viewBox="0 0 ' + w + ' ' + h + '"></svg>';
        var mn = Math.min.apply(null, v.concat(0)), mx = Math.max.apply(null, v.concat(mn + 1));
        return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path d="M' + v.map(function (y, i) { return (i / (v.length - 1) * w).toFixed(1) + ' ' + (h - 2 - (y - mn) / (mx - mn) * (h - 4)).toFixed(1); }).join('L') + '" fill="none" stroke="' + color + '" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>';
    }
    function left(M, R, m) {
        var A = M[m], a = R.a, b = R.b, np = sum(A, a, b, 'np'), real = sum(A, a, b, 'real'), mx = Math.max(1, real), D = M.D;
        put('tm-hl', 'Чистая прибыль, ' + span(D[a], D[b]));
        put('tm-big', '<b class="tm-m">' + nf(np) + '</b><small>сом</small>');
        if (R.pa >= 0) {
            var o = sum(A, R.pa, R.pb, 'np'), df = np - o;
            put('tm-dl', '<b class="tm-m ' + sg(df) + '">' + (df > 0 ? '+' : '') + nf(df) + '</b>' + (o > 0 ? '<em class="' + sg(df) + '">' + (df >= 0 ? '+' : '') + pf(df / o * 100) + '</em>' : '') + '<span>к ' + span(D[R.pa], D[R.pb]) + '</span>');
        } else put('tm-dl', '<span>маржа ' + (real > 0 ? pf(np / real * 100) : '–') + '</span>');
        put('tm-rows', ROWS.map(function (r) {
            var k = r[0], v = sum(A, a, b, k), top = k === 'real' || k === 'np', x = top ? v : -v, off = k === 'exp' && !showExp(m) || k === 'tax' && !TX.any(S.data.tax, D[a], D[b]);
            if (off) return '';
            var seg = function (q, c) { return q ? '<i style="width:' + Math.min(100, Math.abs(q) / mx * 100).toFixed(1) + '%;background:var(--' + c + ')"></i>' : ''; };
            var bar = k === 'exp' ? seg(v, 'text-muted') : (m !== 'ozon' ? seg(sum(M.wb, a, b, k), 'wb') : '') + (m !== 'wb' ? seg(sum(M.ozon, a, b, k), 'oz') : '');
            return '<button type="button" data-k="' + k + '" aria-pressed="' + (S.met === k) + '"' + (k === 'np' ? ' class="tot"' : '') + '><span>' + r[1] + '</span><span class="tm-bar">' + bar + '</span><b class="tm-m ' + (k === 'np' || (!top && x > 0) ? sg(x) : '') + '">' + (!top && x > 0 ? '+' : '') + nf(x) + '</b><em>' + (real > 0 ? pf(Math.abs(v) / real * 100, 0) : '–') + '</em></button>';
        }).join(''));
        var av = avail();
        put('tm-mps', [['wb', 'Wildberries', 'WB', 'wb'], ['ozon', 'Ozon', 'OZ', 'oz']].filter(function (x) { return av[x[0]]; }).map(function (x) {
            var X = M[x[0]], v = sum(X, a, b, 'np'), r = sum(X, a, b, 'real'), o = R.pa >= 0 ? sum(X, R.pa, R.pb, 'np') : 0, d = o > 0 ? (v - o) / o * 100 : null, s = 0, cum = [];
            for (var i = a; i <= b; i++) cum.push(s += X[i].np);
            var wt = X[b] && String(X[b].wt || '').indexOf(x[3].charAt(0)) >= 0; /* отчёта за день ещё нет: пометке нужно место мини-графика */
            return '<button type="button" ' + (wt ? 'class="wt" ' : '') + 'data-mp="' + x[0] + '" aria-pressed="' + (m === x[0]) + '"><i class="tm-g" style="background:var(--' + x[3] + ')">' + x[2] + '</i><span><b>' + x[1] + '</b><small>маржа ' + (r > 0 ? pf(v / r * 100) : '–') + (wt ? ', без ' + dm(D[b]) : '') + '</small></span>' + spark(cum, 'var(--' + x[3] + ')', 74, 26) + '<span class="r"><b class="tm-m">' + nf(v) + '</b><small class="' + (d === null ? '' : sg(d)) + '">' + (d === null ? '&nbsp;' : growth(d, v / o)) + '</small></span></button>';
        }).join(''));
    }
    function money() {
        var B = S.data.bal, a = avail(), L = []; if (!B) return;
        if (a.wb) L.push(['wb', 'Баланс WB', B.wb]); if (a.ozon) L.push(['oz', 'Баланс Ozon', B.oz]);
        var v = function (x) { return '<b class="tm-m">' + (x == null ? '—' : nf(x)) + '</b>'; };
        put('tm-cash', L.map(function (x) { return '<div><i class="tm-d" style="background:var(--' + x[0] + ')"></i>' + x[1] + v(x[2]) + '</div>'; }).join('') + (L.length > 1 ? '<div class="t">Всего' + v(B.wb == null || B.oz == null ? null : num(B.wb) + num(B.oz)) + '</div>' : ''));
        put('tm-cd', B.d ? 'на ' + dm(B.d) : '');
        var P = B.pay, t = TX.today(); if (!P) return;
        put('tm-pay', L.map(function (x) { var p = P[x[0]] || {}; return '<div><i class="tm-d" style="background:var(--' + x[0] + ')"></i>' + (x[0] === 'wb' ? 'WB' : 'Ozon') + ' <span style="color:var(--text-muted)">' + (p.d === t ? 'сегодня' : p.d ? dm(p.d) : '') + '</span><b class="tm-m">' + (p.v == null ? '—' : (p.about ? '≈ ' : '') + nf(p.v)) + '</b></div>'; }).join(''));
    }
    /** Ближайшие выплаты. WB: неделя пн–вс приходит в понедельник через неделю (сверено с падением баланса кабинета).
     *  Ozon: 16–конец месяца платит 15-го, 1–15 платит 30-го. a..b период, за который платят. */
    function payDates(t) {
        var dow = (new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7, m = shift(t, dow ? 7 - dow : 0), ym = t.slice(0, 7), day = +t.slice(8), oz;
        var last = function (s) { return new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0)).toISOString().slice(0, 10); }, le = last(ym), p30 = le.slice(8) < '30' ? le : ym + '-30';
        if (day <= 15) oz = { d: ym + '-15', b: shift(ym + '-01', -1) };
        else if (t <= p30) oz = { d: p30, b: ym + '-15' };
        else oz = { d: shift(le, 15), b: le };
        return { wb: { d: m, a: shift(m, -14), b: shift(m, -8) }, oz: oz };
    }
    /** К выплате WB за неделю: перечисление минус все удержания, но не больше баланса (bal): при минусе WB не платит.
     *  about, если отчёт до воскресенья ещё не дошёл. rows: дни с начала недели и позже. */
    function wbPay(rows, p, bal) {
        var full = false, n = 0, s = 0;
        (rows || []).forEach(function (r) {
            var t = r.wb && r.wb.tot; if (!t || !(num(t.to_transfer) || num(t.delivery) || num(t.storage))) return;
            var d = String(r.d).slice(0, 10); if (d >= p.b) full = true; if (d < p.a || d > p.b) return;
            n++; s += num(t.to_transfer) + num(t.additional) - num(t.delivery) - num(t.storage) - num(t.penalty) - num(t.acceptance) - num(t.deduction);
        });
        return { d: p.d, v: n ? Math.max(0, bal == null ? s : Math.min(s, bal)) : null, about: !full };
    }
    function stockNow() {
        try {
            var rows = _dashStockByWarehouse; if (!rows || !rows.length || rows === S.oldSt) return; // eslint-disable-line no-undef
            var s = { wb: 0, oz: 0 }; rows.forEach(function (w) { s[/^Ozon\b/i.test(String(w.warehouse_name || '')) ? 'oz' : 'wb'] += num(w.qty); });
            if (s.wb + s.oz > 0) S.data.st = s;
        } catch (e) { /* остатки ещё не пришли */ }
    }
    function tick(M, m) {
        var A = M[m], n = A.length - 1, t = A[n], y = A[n - 1] || t, s = S.data.st, D = M.D[n];
        var ch = function (a, b) { return b ? '<em class="' + sg(a - b) + '">' + (a >= b ? '+' : '') + pf((a - b) / b * 100) + '</em>' : ''; };
        var L = [['Заказы ' + dm(D), S.data.ord && S.data.ord[D] ? nf(t.ord) + ' шт' : '<i class="nrs"></i>', ch(t.ord, y.ord)], ['Реализация', '<span class="tm-m">' + nf(t.real) + '</span>', ch(t.real, y.real)], ['Реклама от реализации', t.real > 0 ? pf(t.ad / t.real * 100) : '—', '']];
        L.push(['Остаток', s ? nf(m === 'wb' ? s.wb : m === 'ozon' ? s.oz : s.wb + s.oz) + ' шт' : S.late ? '—' : '<i class="nrs"></i>', '']);
        put('tm-tick', L.map(function (x) { return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b>' + x[2] + '</div>'; }).join(''));
    }

    // ===== Товары =====
    function goods(M, R, m) {
        var key = S.per + '|' + m, list = null, nm = S.nm, D = M.D, a = R.a, b = R.b, from = R.pa >= 0 ? D[R.pa] : D[a];
        if (nm && nm.from <= from && S.arts) {
            list = Object.keys(nm.by).map(function (id) {
                var x = nm.by[id], n = b - a + 1, st = Math.max(1, Math.round(n / 14)), v = [], q = 0, p = 0, i;
                for (i = a; i <= b; i++) { var c = num(x.q[D[i]]); q += c; if ((i - a) % st === 0) v.push(0); v[v.length - 1] += c / Math.min(st, b - i + 1 + (i - a) % st); }
                if (R.pa >= 0) for (i = R.pa; i <= R.pb; i++) p += num(x.q[D[i]]);
                var art = S.arts[id] || {}; return { id: id, m: x.m, q: q, p: p, v: v.map(function (y) { return Math.round(y * 10) / 10; }), n: art.n || '', u: art.u || '' };
            }).filter(function (x) { return x.q > 0 && (m === 'all' || x.m === m); }).sort(function (x, y) { return y.q - x.q; }).slice(0, 8);
            S.data.goods = S.data.goods || {}; S.data.goods[key] = list; remember();
        } else list = S.data.goods && S.data.goods[key];
        if (!list) { var g = $('tm-gl'); if (g && g.__sk === undefined) g.__sk = g.innerHTML; if (g && g.__h) { g.innerHTML = g.__sk; g.__h = ''; } return; }
        put('tm-gl', list.length ? list.map(function (x) {
            var d = x.p > 0 ? (x.q - x.p) / x.p * 100 : null, c = x.m === 'wb' ? 'wb' : 'oz';
            return '<div class="tm-gc">' + (x.u ? '<img src="' + esc(x.u) + '" alt="" loading="lazy">' : '<i class="ph"></i>') + '<div class="n"><i class="tm-d" style="background:var(--' + c + ')"></i><span title="' + esc(x.n) + '">' + esc(pretty(x.n)) + '</span></div><div class="q">' + nf(x.q) + (d === null ? '' : ' <em class="' + sg(d) + '">' + growth(d, x.q / x.p) + '</em>') + '</div>' + spark(x.v, 'var(--text-muted)', 110, 16) + '</div>';
        }).join('') : '<div class="tm-no">За этот период заказов нет</div>');
    }

    // ===== График =====
    var libP = null;
    function lib() {
        if (root.LightweightCharts) return Promise.resolve(root.LightweightCharts);
        return libP || (libP = new Promise(function (ok, bad) { var s = doc.createElement('script'); s.src = LIB; s.onload = function () { ok(root.LightweightCharts); }; s.onerror = function () { libP = null; s.remove(); bad(new Error('график не загрузился')); }; doc.head.appendChild(s); }));
    }
    /** Токен темы → цвет, который понимает холст (rgb), с прозрачностью. */
    var cx = null;
    function color(v, al) {
        var c = root.getComputedStyle($('nr-term')).getPropertyValue(v).trim() || '#888';
        cx = cx || doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
        cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#888'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
        var p = cx.getImageData(0, 0, 1, 1).data; return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + (al === undefined ? 1 : al) + ')';
    }
    function drop() { root.cancelAnimationFrame(raf); if (S.ch) { try { S.ch.remove(); } catch (e) { /* уже убран */ } S.ch = null; } }
    function chart(M, R, m) {
        var L = root.LightweightCharts, host = $('tm-ch'); if (!L || !host || !host.clientWidth) return;
        var A = M[m], D = M.D, a = R.a, b = R.b, k = S.met, isC = S.mode === 'cum', days = D.slice(a, b + 1), two = m === 'all' && k !== 'exp', plain = k !== 'np';
        var c = { ink: color('--text-primary'), mut: color('--text-muted'), line: color('--border'), wb: color('--wb'), oz: color('--oz'), up: color('--green'), dn: color('--red') };
        drop();
        var ch = S.ch = L.createChart(host, {
            autoSize: true, layout: { background: { color: 'rgba(0,0,0,0)' }, textColor: c.mut, fontFamily: root.getComputedStyle(host).fontFamily, fontSize: 12, attributionLogo: false, panes: { separatorColor: c.line, separatorHoverColor: c.line, enableResize: false } },
            grid: { vertLines: { color: 'rgba(0,0,0,0)' }, horzLines: { color: color('--border', 0.55) } }, rightPriceScale: { borderVisible: false, minimumWidth: 74 },
            timeScale: { borderColor: c.line, fixLeftEdge: true, fixRightEdge: true, tickMarkFormatter: function (t, ty) { var s = typeof t === 'string' ? t : t.year + '-' + String(t.month).padStart(2, '0') + '-' + String(t.day).padStart(2, '0'); return ty < 2 ? MON[+s.slice(5, 7) - 1] : String(+s.slice(8)); } },
            crosshair: { mode: 0, vertLine: { color: c.mut, width: 1, style: 2, labelBackgroundColor: c.ink }, horzLine: { color: c.mut, width: 1, style: 2, labelBackgroundColor: c.ink } },
            localization: { locale: 'ru-RU', timeFormatter: function (t) { return dm(String(t)); } }, handleScroll: { mouseWheel: false, vertTouchDrag: false }, handleScale: { mouseWheel: false, axisPressedMouseMove: { price: false } }
        });
        var base = { priceFormat: { type: 'custom', minMove: 1, formatter: kf }, priceLineVisible: false, crosshairMarkerRadius: 4 };
        var line = function (o) { return ch.addSeries(L.LineSeries, Object.assign({ lineWidth: 1.8, lastValueVisible: false }, base, o)); };
        var seq = function (X) { var s = 0; return days.map(function (t, j) { s += X[a + j][k]; return { time: t, value: isC ? s : X[a + j][k] }; }); };
        var main = seq(A), col = plain ? '--text-primary' : '--green', s0 = 0, i;
        if (isC && S.on.prev && R.pa >= 0) { var pv = []; for (i = R.pa; i <= R.pb && i - R.pa < days.length; i++) pv.push({ time: days[i - R.pa], value: s0 += A[i][k] }); line({ color: c.mut, lineStyle: 2, lineWidth: 1.5 }).setData(pv); }
        var top = isC ? ch.addSeries(L.BaselineSeries, Object.assign({}, base, { baseValue: { type: 'price', price: 0 }, topLineColor: color(col), topFillColor1: color(col, 0.26), topFillColor2: color(col, 0.02), bottomLineColor: c.dn, bottomFillColor1: color('--red', 0.02), bottomFillColor2: color('--red', 0.2), lineWidth: 2.5, lastValueVisible: true }))
            : ch.addSeries(L.HistogramSeries, Object.assign({}, base, { base: 0, lastValueVisible: false }));
        top.setData(isC ? main : main.map(function (x) { return { time: x.time, value: x.value, color: plain ? color('--text-primary', 0.3) : x.value < 0 ? c.dn : color('--green', 0.42) }; }));
        if (two && S.on.wb) line({ color: c.wb, lastValueVisible: isC }).setData(seq(M.wb));
        if (two && S.on.oz) line({ color: c.oz, lastValueVisible: isC }).setData(seq(M.ozon));
        if (!isC && S.on.avg) line({ color: c.ink, lineWidth: 2, lineType: 2 }).setData(days.map(function (t, j) { var e = a + j, f = Math.max(0, e - 6); return { time: t, value: sum(A, f, e, k) / (e - f + 1) }; }));
        var end = null, hasFc = S.per === 'm0' && isC && k !== 'exp' && D[b] < monthEnd(D[b]);
        if (hasFc && S.on.fc) { var v0 = main[main.length - 1].value, f = forecast(A, D, k); end = v0 + f[f.length - 1][1]; line({ color: color(k === 'np' && end < 0 ? '--red' : col), lineStyle: 1, lineWidth: 2, lastValueVisible: true }).setData([{ time: D[b], value: v0 }].concat(f.map(function (x) { return { time: x[0], value: v0 + x[1] }; }))); }
        var mk = [];
        if (isC && m === 'all' && (k === 'np' || k === 'exp')) days.forEach(function (t, j) { var e = A[a + j].exp; if (e > 50000) mk.push({ time: t, position: 'aboveBar', shape: 'arrowDown', color: c.dn, text: 'Расходы ' + kf(e) }); });
        if (!isC && k === 'np' && main.length > 6) { var bst = main.reduce(function (x, y) { return y.value > x.value ? y : x; }); mk.push({ time: bst.time, position: 'aboveBar', shape: 'circle', color: c.up, text: 'Лучший день ' + kf(bst.value) }); }
        if (mk.length) L.createSeriesMarkers(top, mk);
        // заказы: столбик Ozon стоит за столбиком WB, вместе это стопка
        var H = function (o, f2) { ch.addSeries(L.HistogramSeries, Object.assign({ priceFormat: { type: 'custom', minMove: 1, formatter: nf }, priceLineVisible: false, lastValueVisible: false }, o), 1).setData(days.map(function (t, j) { return { time: t, value: f2(a + j) }; })); };
        if (m !== 'wb') H({ color: c.oz }, function (e) { return M[m][e].ord; });
        if (m !== 'ozon') H({ color: c.wb }, function (e) { return M.wb[e].ord; });
        var ad = days.map(function (t, j) { var e = a + j, f3 = Math.max(0, e - 2), r = sum(A, f3, e, 'real'); return { time: t, value: r > 0 ? sum(A, f3, e, 'ad') / r * 100 : 0 }; }), av = sum(A, a, b, 'ad') / Math.max(1, sum(A, a, b, 'real')) * 100;
        var al = ch.addSeries(L.LineSeries, { color: c.ink, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'custom', minMove: 0.1, formatter: function (v) { return pf(v); } } }, 2);
        al.setData(ad); al.createPriceLine({ price: av, color: c.mut, lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        ch.panes().forEach(function (p, n) { p.setStretchFactor([62, 20, 18][n]); p.priceScale('right').applyOptions({ scaleMargins: [{ top: 0.13, bottom: 0.04 }, { top: 0.28, bottom: 0 }, { top: 0.36, bottom: 0.12 }][n] }); });
        ch.timeScale().fitContent();
        var read = function (j) {
            var e = a + j, q = main[j].value, z = function (x, n) { return '<span>' + x + ' ' + n + '</span>'; }, bb = function (v, cl) { return '<b class="tm-m ' + (cl || '') + '">' + nf(v) + '</b>'; }, one = A[e][k];
            var h = '<b>' + dm(D[e]) + '</b>' + z(isC ? 'С начала' : 'За день', bb(q, plain ? '' : sg(q)));
            if (isC) h += z('за день', bb(one, plain ? '' : sg(one)));
            if (two) h += z('<i class="tm-d" style="background:var(--wb)"></i>WB', bb(isC ? sum(M.wb, a, e, k) : M.wb[e][k])) + z('<i class="tm-d" style="background:var(--oz)"></i>Ozon', bb(isC ? sum(M.ozon, a, e, k) : M.ozon[e][k]));
            if (end !== null) h += z('к ' + dm(monthEnd(D[b])), bb(end));
            put('tm-ro', h);
            put('tm-p1', 'Заказы <b>' + nf(A[e].ord) + '</b>' + (m === 'all' ? ' · WB <b>' + nf(M.wb[e].ord) + '</b> · Ozon <b>' + nf(M.ozon[e].ord) + '</b>' : ''));
            put('tm-p2', 'Реклама от реализации <b>' + pf(ad[j].value) + '</b> · среднее ' + pf(av));
        };
        read(days.length - 1);
        ch.subscribeCrosshairMove(function (e) { var j = e.time ? days.indexOf(e.time) : -1; read(j < 0 ? days.length - 1 : j); });
        place(); root.requestAnimationFrame(function () { root.requestAnimationFrame(place); });
        host.classList.add('on');
    }
    function place() { if (!S.ch) return; var z = Number(root.getComputedStyle($('tm-ch')).zoom) || 1, h = S.ch.panes().map(function (p) { return p.getHeight() * z; }); if (!h[0]) return; $('tm-p1').style.top = h[0] + 7 + 'px'; $('tm-p2').style.top = h[0] + h[1] + 8 + 'px'; }
    function legend(M, R, m) {
        var k = S.met, isC = S.mode === 'cum', L = [], D = M.D, prev = S.per[0] === 'm' ? perName('m' + (Number(S.per[1]) + 1), D[D.length - 1]) : 'Прошлый период';
        if (m === 'all' && k !== 'exp') L.push(['wb', 'Wildberries', '--wb'], ['oz', 'Ozon', '--oz']);
        if (!isC) L.push(['avg', 'Среднее 7 дней', '--text-primary']);
        if (isC && R.pa >= 0) L.push(['prev', prev, '--text-muted', 1]);
        if (isC && S.per === 'm0' && k !== 'exp' && D[R.b] < monthEnd(D[R.b])) { var ft = forecast(M[m], D, k); L.push(['fc', 'Прогноз', k !== 'np' ? '--text-primary' : sum(M[m], R.a, R.b, k) + ft[ft.length - 1][1] < 0 ? '--red' : '--green', 1]); }
        put('tm-leg', L.map(function (x) { return '<button type="button" data-l="' + x[0] + '" aria-pressed="' + !!S.on[x[0]] + '"><i style="border-top:2px ' + (x[3] ? 'dashed' : 'solid') + ' var(' + x[2] + ')"></i>' + x[1] + '</button>'; }).join(''));
        put('tm-ct', ROWS.filter(function (x) { return x[0] === k; })[0][1]);
    }

    // ===== Показ =====
    function press(sel, at, v) { $('nr-term').querySelectorAll(sel).forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute(at) === v); }); }
    var lastSig = '', raf = 0;
    function paint() {
        var h = $('nr-term'); if (!h || guest()) return;
        h.classList.toggle('tm-hid', !!S.hid); var m = mp(), a = avail();
        press('#tm-mode button', 'data-v', S.mode); press('#tm-mp button', 'data-mp', m); $('tm-mp').hidden = !(a.wb && a.ozon);
        var got = !!(S.data && S.data.days), ok = got && S.data.days.length; h.classList.toggle('tm-ld', !got); h.classList.toggle('tm-empty', got && !ok);
        if (!ok) { put('tm-hl', got ? 'Цифры появятся после первых продаж' : 'Чистая прибыль'); return; }
        stockNow(); var M = getModel(), D = M.D, lastD = D[D.length - 1];
        put('tm-per', ['7', '14', '28', 'm0', 'm1', 'm2', 'all'].filter(function (p) { return range(D, p).b >= 0; }).map(function (p) { return '<button type="button" data-v="' + p + '">' + perName(p, lastD) + '</button>'; }).join(''));
        var R = range(D, S.per); if (R.b < 0) { S.per = 'm0'; R = range(D, 'm0'); }
        press('#tm-per button', 'data-v', S.per);
        if (S.met === 'exp' && !showExp(m) || S.met === 'tax' && !num(S.data.tax)) S.met = 'np';
        if (!a.ozon) { M.wb = M.all; } // одна площадка: расходы кабинета вычитаем из неё
        if (!a.wb) { M.ozon = M.all; }
        left(M, R, m); money(); tick(M, m); goods(M, R, m); legend(M, R, m);
        var sig = JSON.stringify([m, S.per, S.mode, S.met, S.on, R, doc.documentElement.getAttribute('data-theme'), M[m].slice(R.pa >= 0 ? R.pa : R.a).map(function (x) { return [Math.round(x[S.met]), x.ord, Math.round(x.ad)]; })]);
        if (sig === lastSig) return;
        if (!root.LightweightCharts) { lib().then(function () { lastSig = ''; paint(); }, function () { setTimeout(function () { if (!S.ch) paint(); }, 5000); }); return; }
        // Кнопка отвечает сразу, график рисуется следующим кадром
        lastSig = sig; root.cancelAnimationFrame(raf); raf = root.requestAnimationFrame(function () { chart(M, R, m); if (!S.ch) lastSig = ''; });
    }

    // ===== Данные =====
    function key(c) { return 'nr_tm_v1_' + c; }
    var remT = 0;
    function remember() { clearTimeout(remT); var c = S.cab, d = S.data; remT = setTimeout(function () { if (c && d && d.days) try { localStorage.setItem(key(c), JSON.stringify(d)); } catch (e) { /* без памяти */ } }, 400); }
    function list(d) { return Array.isArray(d) ? d : d && typeof d === 'object' ? Object.keys(d).map(function (k) { return d[k]; }) : []; }
    function mergeOrd(rows, i, from, to) {
        var o = S.data.ord = S.data.ord || {}, z = {};
        list(rows).forEach(function (r) { var d = String(r.order_date).slice(0, 10); if (d >= from && d <= to) z[d] = (z[d] || 0) + num(r.orders_count); });
        for (var d = from; d <= to; d = addDays(d, 1)) { o[d] = (o[d] || [0, 0]).slice(); o[d][i] = z[d] || 0; }
    }
    /** Заказы по дням и артикулам за отрезок: те же функции, что у РНП; длинный отрезок частями по 31 дню, чтобы не держать базу. */
    function loadOrders(sb, c, from, to) {
        if (!S.nm || S.nm.to !== to) S.nm = { from: addDays(to, 1), to: to, by: {} };
        var nm = S.nm, run = function () { return pull(sb, c, nm, from); };
        return nm.p = (nm.p || Promise.resolve()).then(run, run); // по одному, иначе дни сложатся дважды
    }
    async function pull(sb, c, nm, from) {
        var a = avail();
        while (nm.from > from) {
            var t = addDays(nm.from, -1), f = addDays(t, -30); if (f < from) f = from;
            var r = await Promise.all([a.wb ? sb.rpc('rnp_orders_daily', { p_cabinet_id: c, p_from: f, p_to: t }) : { data: [] }, a.ozon ? sb.rpc('ozon_orders_daily', { p_cabinet: c, p_from: f, p_to: t }) : { data: [] }]);
            if (S.cab !== c || S.nm !== nm) return; r.forEach(function (x) { if (x.error) throw x.error; });
            r.forEach(function (x, i) {
                mergeOrd(x.data, i, f, t);
                list(x.data).forEach(function (q) { var n = num(q.orders_count); if (!n) return; var y = nm.by[q.nm_id] = nm.by[q.nm_id] || { m: i ? 'ozon' : 'wb', q: {} }, d = String(q.order_date).slice(0, 10); y.q[d] = (y.q[d] || 0) + n; });
            });
            nm.from = f; remember(); paint();
        }
    }
    async function loadArts(sb, c) {
        var a = avail(), r = await Promise.all([a.wb ? sb.from('rnp_articles').select('nm_id,name,photo_url').eq('cabinet_id', c).limit(1000) : { data: [] }, a.ozon ? sb.rpc('ozon_rnp_articles', { p_cabinet: c }) : { data: [] }]);
        if (S.cab !== c) return; var o = {};
        r.forEach(function (x) { if (x.error) throw x.error; list(x.data).forEach(function (q) { o[q.nm_id] = { n: q.name, u: String(q.photo_url || '').replace('/images/big/', '/images/c246x328/') }; }); });
        S.arts = o;
    }
    async function loadMoney(sb, c) {
        var q = function (t, s, k) { return sb.from(t).select(s).eq('cabinet_id', c).order(k, { ascending: false }).limit(1); };
        var pd = payDates(TX.today()), r = await Promise.all([q('wb_balance_daily', 'date,current', 'date'), q('ozon_balance_daily', 'd,closing', 'd'), sb.from('exchange_rates').select('rate').eq('pair', 'RUB_KGS').order('date', { ascending: false }).limit(1),
            sb.from('dash_fin_daily').select('d,wb').eq('cabinet_id', c).gte('d', pd.wb.a).order('d').limit(20), sb.from('ozon_cashflow').select('period_end,eb:detail->>end_balance_amount').eq('cabinet_id', c).eq('period_end', pd.oz.b).limit(1), sb.from('ozon_balance_daily').select('opening').eq('cabinet_id', c).eq('d', shift(pd.oz.b, 1)).limit(1)]);
        if (S.cab !== c) return; var f = function (x) { return !x.error && x.data && x.data[0] || null; }, w = f(r[0]), o = f(r[1]), k = f(r[2]), old = S.data.bal || {};
        S.data.bal = { d: String(w ? w.date : o ? o.d : old.d || '').slice(0, 10), wb: w ? num(w.current) : old.wb, oz: o && k ? num(o.closing) * num(k.rate) : old.oz };
        // Сумма Ozon: в новом месяце она уже зафиксирована (opening 1-го числа), иначе конец периода по отчёту, иначе баланс сейчас. Платит по своему курсу, он ниже НБКР примерно на 1,7%
        var op = f(r[5]), cf = f(r[4]), rub = shift(pd.oz.b, 1).slice(8) === '01' && op && num(op.opening) || cf && num(cf.eb) || o && num(o.closing);
        S.data.bal.pay = { wb: r[3].error ? { d: pd.wb.d, v: null } : wbPay(r[3].data, pd.wb, w ? num(w.current) : null), oz: { d: pd.oz.d, v: rub && k ? rub * num(k.rate) * 0.983 : null, about: true } };
    }
    function need(c) { if (!S.data || !S.data.days || !S.data.days.length) return; var D = S.data.days.map(function (x) { return x.d; }), R = range(D, S.per), from = R.b < 0 ? D[0] : R.pa >= 0 ? D[R.pa] : D[R.a], sb = db(); if (sb) return loadOrders(sb, c, from, D[D.length - 1]); }
    async function refresh(force) {
        var h = $('nr-term'), c = cab(), sb = db(); if (!h || guest() || !c) return;
        if (S.cab !== c) {
            S.cab = c; S.at = 0; try { S.oldSt = _dashStockByWarehouse; } catch (e) { S.oldSt = null; } // eslint-disable-line no-undef
             S.nm = null; S.arts = null; drop(); lastSig = ''; $('tm-ch').classList.remove('on');
            try { S.data = JSON.parse(localStorage.getItem(key(c)) || 'null'); } catch (e) { S.data = null; }
            if (!S.data) skeleton(); paint();
        }
        if (!sb || !root.NrFin || root.document.hidden && S.data || !force && Date.now() - S.at < 60000) return;
        var seq = ++S.seq; S.at = Date.now();
        try {
            if (staff()) root.NrFinRep.load(c).catch(function () { /* расходы из памяти */ });
            var r = await Promise.all([sb.from('dash_fin_daily').select('d,wb,oz,cost_wb,cost_oz').eq('cabinet_id', c).order('d', { ascending: false }).limit(400), sb.from('rnp_settings').select('options').eq('cabinet_id', c).maybeSingle(), sb.from('dash_snapshots').select('kind,payload,d_from,d_to').eq('cabinet_id', c).in('kind', ['ob', 'ob3'])]);
            if (seq !== S.seq || S.cab !== c) return; r.slice(0, 2).forEach(root.NrFin.need); if (r[0].error) throw r[0].error; // без налога или дней итог был бы неверным
            var opt = r[1].data && r[1].data.options || {}; S.data = S.data || {};
            S.data.days = compact(r[0].data, root.NrFin, yesterday()); S.data.tax = TX.rule(opt);
            list(r[2].data).sort(function (x) { return x.kind === 'ob3' ? -1 : 1; }).forEach(function (s) { if (s.payload) { mergeOrd(s.payload.wb, 0, String(s.d_from), String(s.d_to)); mergeOrd(s.payload.oz, 1, String(s.d_from), String(s.d_to)); } });
            if (root.NrUi && root.NrUi.failOff) root.NrUi.failOff(h, 'tm');
            remember(); paint();
        } catch (e) {
            if (root.console) console.warn('[nr-term]', e && e.message); if (seq !== S.seq) return; S.at = 0;
            if (!(S.data && S.data.days && S.data.days.length) && root.NrUi && root.NrUi.failOver) root.NrUi.failOver(h, 'tm', function () { refresh(true); });
            return;
        }
        var soft = function (p) { return Promise.resolve(p).then(function () { if (S.cab === c) { remember(); paint(); } }, function (e) { if (root.console) console.warn('[nr-term]', e && e.message); }); };
        soft(loadMoney(sb, c)); soft(loadArts(sb, c)); soft(need(c));
    }
    var SK = null; // каркас из разметки: к нему возвращаемся, когда у другого кабинета ещё нет цифр
    var BOX = ['tm-tick', 'tm-big', 'tm-dl', 'tm-rows', 'tm-mps', 'tm-cash', 'tm-pay', 'tm-gl', 'tm-ro', 'tm-p1', 'tm-p2'];
    function skeleton() { BOX.forEach(function (id) { var e = $(id); if (e && SK) { e.innerHTML = SK[id]; e.__h = undefined; } }); }

    function onClick(e) {
        var b = e.target.closest ? e.target.closest('button') : null; if (!b) return; var p = b.parentNode && b.parentNode.id;
        if (b.id === 'tm-eye') { S.hid = S.hid ? 0 : 1; b.setAttribute('aria-pressed', !!S.hid); keep(); return paint(); }
        if (p === 'tm-per') { S.per = b.getAttribute('data-v'); keep(); paint(); var c = S.cab; Promise.resolve(need(c)).then(function () { if (S.cab === c) paint(); }, function () { /* товары останутся прежними */ }); }
        else if (p === 'tm-mode') { S.mode = b.getAttribute('data-v'); keep(); paint(); }
        else if (p === 'tm-mp') setMp(b.getAttribute('data-mp'));
        else if (p === 'tm-mps') { var m = b.getAttribute('data-mp'), a = avail(); if (a.wb && a.ozon) setMp(mp() === m ? 'all' : m); }
        else if (p === 'tm-rows') { S.met = b.getAttribute('data-k'); paint(); }
        else if (p === 'tm-leg') { var l = b.getAttribute('data-l'); S.on[l] = S.on[l] ? 0 : 1; paint(); }
    }
    function init() {
        var h = $('nr-term'); if (!h) return;
        SK = {}; BOX.forEach(function (id) { SK[id] = $(id).innerHTML; }); $('tm-eye').setAttribute('aria-pressed', !!S.hid);
        h.addEventListener('click', onClick);
        ['nr-period', 'cabinet-changed'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(refresh, 0); }); });
        ['nr-mp-change', 'nr-expenses'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(paint, 0); }); });
        doc.addEventListener('nr-tax', function (e) { if (S.data && S.cab === cab()) { S.data.tax = e.detail; remember(); setTimeout(paint, 0); } }); // налог включили или выключили в настройках РНП
        doc.addEventListener('visibilitychange', function () { if (!doc.hidden) refresh(); });
        new MutationObserver(function () { setTimeout(paint, 60); }).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-viewer'] });
        if (root.ResizeObserver) new ResizeObserver(function () { if (S.ch) root.requestAnimationFrame(place); else if (S.data) paint(); }).observe($('tm-ch')); // вкладка открылась или изменился размер
        refresh(); setTimeout(refresh, 0); setTimeout(refresh, 1500); [3000, 6000, 12000].forEach(function (t) { setTimeout(function () { S.late = t === 12000; if (S.data) paint(); }, t); }); // остатки считает общий загрузчик дашборда
    }
    var api = { payDates: payDates, wbPay: wbPay, compact: compact, spreadAds: spreadAds, model: model, range: range, sum: sum, forecast: forecast, pretty: pretty, perName: perName, span: span, growth: growth, kf: kf, refresh: refresh, paint: paint, _S: S };
    root.NrTerm = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (!doc) return;
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
