/* План вывода денег: окно по нажатию на «Ближайшие выплаты» (ПК) и из «Истории выводов» (телефон).
   План лежит в payout_plan (день прихода денег, площадка, сумма; реклама и чистая прибыль недели в строке WB).
   У прошедших и ближайшей выплаты показываем настоящую сумму, рядом серым сколько было в плане. */
(function (root) {
    'use strict';
    var doc = root.document, MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var MONTH = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    function num(v) { return Number(v) || 0; }
    function nf(n) { n = Math.round(num(n)); return (n < 0 ? '−' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function dm(d) { return +d.slice(8) + ' ' + MON[+d.slice(5, 7) - 1]; }
    function mln(v) { return (Math.round(v / 1e4) / 100).toFixed(2).replace('.', ','); }
    var NAME = { wb: 'Wildberries', oz: 'Ozon' };

    /** План по месяцам. rows: строки payout_plan; fact: {'wb|2027-01-04': {v, about}}; t: сегодня. */
    function build(rows, fact, t) {
        var by = {}, out = [], next = {};
        (rows || []).slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.mp < b.mp ? 1 : -1; }).forEach(function (r) {
            var d = String(r.d).slice(0, 10), k = d.slice(0, 7), m = by[k], f = fact && fact[r.mp + '|' + d];
            if (!m) { m = by[k] = { k: k, name: MONTH[+k.slice(5) - 1], sum: 0, ad: 0, profit: 0, rows: [] }; out.push(m); }
            m.sum += num(r.amount); m.ad += num(r.ad); m.profit += num(r.profit);
            var x = { d: d, mp: r.mp, plan: num(r.amount), v: f && f.v != null ? f.v : null, about: !!(f && f.about), past: d < t, next: false };
            if (d >= t && !next[r.mp]) { next[r.mp] = 1; x.next = true; }
            m.rows.push(x);
        });
        return out;
    }
    /** Месяц, который открываем первым: где ближайшая выплата, иначе последний */
    function first(ms) { for (var i = 0; i < ms.length; i++) if (ms[i].rows.some(function (r) { return r.next; })) return ms[i].k; return ms.length ? ms[ms.length - 1].k : ''; }
    /** Какие выплаты плана уже прошли: за какие дни они были */
    function pastDates(rows, t, payDates) {
        return (rows || []).filter(function (r) { return String(r.d).slice(0, 10) < t; }).map(function (r) { var d = String(r.d).slice(0, 10), p = payDates(d)[r.mp]; return p.d === d ? { mp: r.mp, d: d, p: p } : null; }).filter(Boolean);
    }
    var api = { build: build, first: first, pastDates: pastDates, mln: mln };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.NrPayPlan = api;
    if (!doc) return;

    var P = { cab: null, rows: null, fact: {}, m: '', win: null };
    function db() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function today() { return root.NrTax.today(); }
    function fromMemory(c) {
        if (P.cab === c) return;
        P.cab = c; P.rows = null; P.fact = {}; P.m = '';
        try { var o = JSON.parse(localStorage.getItem('nr_payplan_' + c) || 'null'); if (o) { P.rows = o.rows; P.fact = o.fact || {}; } } catch (e) { /* без памяти */ }
    }
    function near() { // ближайшие выплаты уже посчитал дашборд
        var s = root.NrTerm && root.NrTerm._S, p = s && s.cab === P.cab && s.data && s.data.bal && s.data.bal.pay; if (!p) return;
        ['wb', 'oz'].forEach(function (k) { if (p[k] && p[k].v != null) P.fact[k + '|' + p[k].d] = { v: p[k].v, about: p[k].about }; });
    }
    async function load() {
        var c = cab(), sb = db(); if (!c || !sb || root.NrViewer && root.NrViewer.on) return; fromMemory(c);
        try {
            var r = await sb.from('payout_plan').select('d,mp,amount,ad,profit').eq('cabinet_id', c).order('d').limit(400); if (r.error) throw r.error;
            if (P.cab !== c) return; P.rows = r.data || []; near();
            var past = pastDates(P.rows, today(), root.NrTerm.payDates), w = past.filter(function (x) { return x.mp === 'wb'; }), o = past.filter(function (x) { return x.mp === 'oz'; });
            var q = await Promise.all([
                w.length ? sb.from('dash_fin_daily').select('d,wb').eq('cabinet_id', c).gte('d', w[0].p.a).order('d').limit(400) : {},
                o.length ? sb.from('ozon_cashflow').select('period_end,eb:detail->>end_balance_amount').eq('cabinet_id', c).in('period_end', o.map(function (x) { return x.p.b; })) : {},
                o.length ? sb.from('exchange_rates').select('rate').eq('pair', 'RUB_KGS').order('date', { ascending: false }).limit(1) : {}]);
            if (P.cab !== c) return;
            w.forEach(function (x) { var v = root.NrTerm.wbPay(q[0].data, x.p, null); if (v.v != null) P.fact['wb|' + x.d] = { v: v.v, about: v.about }; });
            var k = q[2].data && q[2].data[0]; o.forEach(function (x) { var e = (q[1].data || []).filter(function (y) { return String(y.period_end).slice(0, 10) === x.p.b; })[0]; if (e && k) P.fact['oz|' + x.d] = { v: num(e.eb) * num(k.rate) * 0.983, about: true }; });
            try { localStorage.setItem('nr_payplan_' + c, JSON.stringify({ rows: P.rows, fact: P.fact })); } catch (e) { /* без памяти */ }
        } catch (e) { if (root.console) console.warn('[nr-payplan]', e && e.message); if (!P.rows) P.fail = true; }
        draw();
    }
    function dot(mp) { return '<i class="tm-d" style="background:var(--' + mp + ')"></i>'; }
    function rowHtml(r) {
        var v = r.v != null ? (r.about ? '≈ ' : '') + nf(r.v) : nf(r.plan);
        return '<li class="' + (r.past ? 'past' : r.next ? 'next' : '') + '"><span>' + dm(r.d) + '</span><em>' + dot(r.mp) + NAME[r.mp] + '</em><small>' + (r.v != null && r.plan ? 'план ' + nf(r.plan) : '') + '</small><b>' + v + '</b></li>';
    }
    function html() {
        if (!P.rows && !P.fail) return root.NrSk ? root.NrSk.list(6) : '';
        near();
        var t = today(), ms = build(P.rows, P.fact, t);
        if (!ms.length) { // плана у кабинета нет: показываем ближайшие выплаты
            var l = Object.keys(P.fact).map(function (k) { var a = k.split('|'); return { mp: a[0], d: a[1], plan: 0, v: P.fact[k].v, about: P.fact[k].about, next: true }; }).filter(function (x) { return x.d >= t; });
            return '<ul class="pp-l">' + l.map(rowHtml).join('') + '</ul><p class="pp-n">' + (P.fail ? 'План сейчас не открылся. Закройте окно и откройте ещё раз.' : 'Плана вывода для этого кабинета пока нет.') + '</p>';
        }
        if (!ms.some(function (m) { return m.k === P.m; })) P.m = first(ms);
        var m = ms.filter(function (x) { return x.k === P.m; })[0], most = Math.max.apply(null, ms.map(function (x) { return x.rows.length; }));
        return '<div class="pp-m" role="tablist">' + ms.map(function (x) { return '<button type="button" role="tab" data-pp="' + x.k + '" aria-selected="' + (x.k === P.m) + '"><span>' + x.name + '</span><b>' + mln(x.sum) + '</b><small>млн сом</small></button>'; }).join('') + '</div>' +
            '<ul class="pp-l" style="--n:' + most + '">' + m.rows.map(rowHtml).join('') + '</ul>' +
            '<dl class="pp-f"><div><dt>План на месяц</dt><dd>' + nf(m.sum) + '</dd></div><div><dt>Чистая прибыль</dt><dd>' + nf(m.profit) + '</dd></div><div><dt>Реклама, уже вычтена</dt><dd>' + nf(m.ad) + '</dd></div></dl>';
    }
    function draw() { var b = P.win && P.win.el.querySelector('.pp'); if (!b) return; var h = html(); if (b.__h !== h) { b.__h = h; b.innerHTML = h; } }
    function open() {
        if (P.win || !root.NrUi) return; fromMemory(cab()); P.m = ''; P.fail = false;
        P.win = root.NrUi.dialog({ title: 'План вывода', size: 's', body: '<div class="pp"></div>', onClose: function () { P.win = null; } });
        P.win.el.classList.add('pp-win'); draw(); load();
    }
    api.open = open;
    doc.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target : null; if (!t) return;
        var m = t.closest('[data-pp]'); if (m) { P.m = m.getAttribute('data-pp'); draw(); var n = P.win.el.querySelector('[data-pp="' + P.m + '"]'); if (n) n.focus(); return; }
        if (!t.closest('[data-payplan]')) return;
        var x = doc.querySelector('#nrx-ov [data-nrx="close"]'); if (x) x.click(); // на телефоне окно «История выводов» уступает место
        open();
    });
    doc.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-payplan][tabindex]')) { e.preventDefault(); open(); } });
    setTimeout(load, 5000); doc.addEventListener('cabinet-changed', function () { setTimeout(load, 3000); }); // план уже в памяти к первому нажатию
})(typeof window !== 'undefined' ? window : globalThis);
