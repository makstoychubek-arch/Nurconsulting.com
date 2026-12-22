/* Дашборд: «Куда уходит выручка» живым стеклом (владелец, 15 декабря 2026, макеты dash-glass и «в стиле Apple»).
   Плитка на каждую статью, размер по доле реализации, плавное перестроение при смене площадки и периода. Кнопка «Детализация» открывает недельный отчёт,
   его итог «Операционная прибыль» равен плитке. Цифры те же, что в «Финансы» (NrFin.load: РНП для WB, ozon_finance_daily для Ozon).
   Налог: от «К выводу» (без налога), до 1 января 2027 это 2%, с 1 января 0,75%. Каркас стоит в dashboard.html (#nr-gpl) фиксированной высоты. */
(function (root) {
    'use strict';
    var doc = root.document;
    var S = { data: null, key: '', seq: 0, mode: '' };
    var DEF = [['comm', 'Комиссия'], ['logi', 'Логистика и хранение'], ['pen', 'Штрафы'], ['other', 'Прочие удержания'], ['ad', 'Реклама'], ['cost', 'Себестоимость'], ['tax', 'Налог'], ['profit', 'Операционная прибыль']];
    function $(s) { return doc.querySelector(s); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return root.NrFin ? root.NrFin.nf(n) : String(Math.round(n)); }
    function mode() { return root.NrMp && root.NrMp.get ? root.NrMp.get() : 'wb'; }
    function bothOn() { var a = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true }; return a.wb !== false && a.ozon !== false; }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } } // eslint-disable-line no-undef
    function viewer() { return !!(root.NrViewer && root.NrViewer.on); }
    function ck(c, f, t) { return 'nr_gpl_v1_' + c + '_' + f + '_' + t; }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    function rate(to) { return String(to) < '2027-01-01' ? 2 : 0.75; }
    /** Сводит строки площадок в одну: real, статьи, К выводу (до налога), налог, опер. прибыль. */
    function pick(d, m, to) {
        var a = m === 'wb' ? [d.wb] : m === 'ozon' ? [d.oz] : [d.wb, d.oz], x = { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0, cost: 0, pre: 0 };
        a.forEach(function (s) { if (!s) return; ['real', 'comm', 'logi', 'pen', 'other', 'ad', 'cost'].forEach(function (k) { x[k] += +s[k] || 0; }); x.pre += (+s.net || 0) + (+s.tax || 0); });
        x.tax = Math.round(x.pre * rate(to) / 100); x.profit = Math.round(x.pre - x.cost - x.tax);
        return x;
    }
    function squarify(items, W, H) {
        var out = [], rest = items.slice(), x = 0, y = 0, w = W, h = H;
        function worst(row, side) { var s = row.reduce(function (a, b) { return a + b.v; }, 0), mx = Math.max.apply(null, row.map(function (r) { return r.v; })), mn = Math.min.apply(null, row.map(function (r) { return r.v; })); return Math.max(side * side * mx / (s * s), s * s / (side * side * mn)); }
        var tot = rest.reduce(function (a, b) { return a + b.v; }, 0) || 1, k = W * H / tot; rest.forEach(function (r) { r.a = r.v * k; });
        while (rest.length) {
            var side = Math.min(w, h), row = [rest[0]], i = 1;
            while (i < rest.length) { var t = row.concat([rest[i]]); if (worst(t.map(function (r) { return { v: r.a }; }), side) <= worst(row.map(function (r) { return { v: r.a }; }), side)) { row = t; i++; } else break; }
            rest = rest.slice(row.length);
            var s = row.reduce(function (a, b) { return a + b.a; }, 0);
            if (w >= h) { var cw = s / h, cy = y; row.forEach(function (r) { var rh = r.a / cw; out.push({ it: r, x: x, y: cy, w: cw, h: rh }); cy += rh; }); x += cw; w -= cw; }
            else { var ch = s / w, cx = x; row.forEach(function (r) { var rw = r.a / ch; out.push({ it: r, x: cx, y: y, w: rw, h: ch }); cx += rw; }); y += ch; h -= ch; }
        }
        return out;
    }
    var TONE = { profit: 'g', cost: 'cost', logi: 'logi', comm: 'comm', ad: 'ad', other: 'sb', tax: 'sb', pen: 'sb' };
    function host() { return $('#nr-gpl'); }
    function skel() { return '<div class="gpl-hd"><div><div class="gpl-t">Куда уходит выручка</div><div class="gpl-big nr-skel">0 000 000</div></div></div><div class="gpl-stage"><div class="gpl-skm" aria-hidden="true"><i class="nrs" style="grid-area:t1"></i><i class="nrs" style="grid-area:t2"></i><i class="nrs" style="grid-area:t3"></i><i class="nrs" style="grid-area:t4"></i><i class="nrs" style="grid-area:t5"></i><i class="nrs" style="grid-area:t6"></i><i class="nrs" style="grid-area:t7"></i><i class="nrs" style="grid-area:t8"></i></div></div>'; }
    function paint() {
        var h = host(); if (!h) return;
        var r = range();
        if (!S.data) { if (!h.__sk) { h.innerHTML = skel(); h.__sk = 1; h.__tiles = null; } return; }
        var m = mode(); if (m === 'all' && !bothOn()) m = 'wb';
        var x = pick(S.data, m, r[1]);
        if (!h.__tiles) {
            h.innerHTML = '<div class="gpl-hd"><div><div class="gpl-t" id="gpl-t"></div></div><div class="gpl-tot"><span class="gpl-big" id="gpl-big"></span><span class="gpl-sub" id="gpl-sub"></span></div><div class="gpl-side"><button type="button" class="gpl-btn" id="gpl-det">Детализация</button><div class="gpl-kp" id="gpl-kp"></div></div></div><div class="gpl-stage" id="gpl-stage"></div>';
            h.__tiles = {}; h.__sk = 0;
            $('#gpl-det').addEventListener('click', openDetail);
        }
        $('#gpl-t').textContent = 'Реализация' + (m === 'all' ? ' · вместе' : m === 'ozon' ? ' · Ozon' : ' · Wildberries');
        $('#gpl-big').textContent = nf(x.real);
        $('#gpl-sub').textContent = x.real ? 'маржа ' + (x.profit / x.real * 100).toFixed(1).replace('.', ',') + '%' : '';
        var kp = [], ob = root.NrOb && root.NrOb.totals ? root.NrOb.totals() : null;
        if (ob && ob.o > 0) kp.push('Выкуп <b>' + (ob.b / ob.o * 100).toFixed(1).replace('.', ',') + '%</b>');
        var wk = S.week && S.week.m === m ? S.week.v : null;
        kp.push('Штрафы за 7 дн <b>' + (wk == null ? '—' : nf(wk)) + '</b>');
        $('#gpl-kp').innerHTML = kp.map(function (x) { return '<span>' + x + '</span>'; }).join('');
        var st = $('#gpl-stage'), W = st.clientWidth, H = st.clientHeight; if (!W || !H) return;
        var items = DEF.map(function (d) { return { k: d[0], n: d[1], v: Math.max(Math.abs(x[d[0]]), x.real * 0.07) || 1, val: x[d[0]] }; }).sort(function (a, b) { return b.v - a.v; });
        var skm = st.querySelector('.gpl-skm'); if (skm) skm.remove();
        var lay = squarify(items, W, H), gap = 6, xw = m === 'all' ? pick(S.data, 'wb', r[1]) : {}, xo = m === 'all' ? pick(S.data, 'ozon', r[1]) : {};
        lay.forEach(function (c) {
            var el = h.__tiles[c.it.k];
            if (!el) { el = doc.createElement('div'); el.className = 'gpl-tile gpl-' + (TONE[c.it.k] || 'r'); el.innerHTML = '<span class="gpl-n"></span><div class="gpl-bt"><b class="gpl-v"></b><em class="gpl-p"></em><div class="gpl-sp"><i></i><i></i></div></div>'; st.appendChild(el); h.__tiles[c.it.k] = el; }
            var sm = c.w < 110 || c.h < 105;
            el.style.cssText = 'left:' + (c.x + gap / 2) + 'px;top:' + (c.y + gap / 2) + 'px;width:' + Math.max(0, c.w - gap) + 'px;height:' + Math.max(0, c.h - gap) + 'px';
            el.classList.toggle('sm', sm); el.classList.toggle('xs', c.w < 84);
            if (c.it.k === 'profit') { el.classList.toggle('gpl-g', c.it.val >= 0); el.classList.toggle('gpl-loss', c.it.val < 0); } // убыток не бывает зелёным
            var neg = c.it.k !== 'profit' && c.it.val > 0;
            el.querySelector('.gpl-n').textContent = c.it.n; var vt = (neg ? '\u2212' : '') + nf(c.it.val), ve = el.querySelector('.gpl-v'); ve.textContent = vt; ve.style.fontSize = Math.max(11, Math.min(root.matchMedia && root.matchMedia('(max-width: 768px)').matches ? 24 : 46, Math.floor((c.w - 34) / (vt.length * 0.6)))) + 'px';
            var a = Math.abs(xw[c.it.k] || 0), b = Math.abs(xo[c.it.k] || 0), sp = el.querySelector('.gpl-sp'), pw = a + b > 0 ? a / (a + b) * 100 : 50;
            sp.style.display = m === 'all' ? '' : 'none'; sp.children[0].style.width = pw.toFixed(1) + '%'; sp.children[1].style.width = (100 - pw).toFixed(1) + '%';
            el.querySelector('.gpl-p').textContent = x.real ? (c.it.val / x.real * 100).toFixed(1).replace('.', ',') + '%' : '';
        });
        h.__x = x;
    }
    function weeks(f, t) {
        var out = [], d = new Date(f + 'T00:00:00Z'), end = new Date(t + 'T00:00:00Z');
        while (d <= end) {
            var dow = (d.getUTCDay() + 6) % 7, e = new Date(d.getTime() + (6 - dow) * 864e5); if (e > end) e = end;
            out.push([d.toISOString().slice(0, 10), e.toISOString().slice(0, 10)]); d = new Date(e.getTime() + 864e5);
        }
        return out;
    }
    function dm(s) { return s.slice(8, 10) + '.' + s.slice(5, 7); }
    var ROWS = [['real', 'Реализация'], ['comm', 'Комиссия'], ['logi', 'Логистика и хранение'], ['pen', 'Штрафы'], ['other', 'Прочие удержания'], ['ad', 'Реклама'], ['pre', 'К выводу'], ['cost', 'Себестоимость'], ['tax', 'Налог']];
    async function openDetail() {
        var r = range(), c = cab(), m = mode(); if (m === 'all' && !bothOn()) m = 'wb';
        var ov = doc.createElement('div'); ov.className = 'gpl-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="gpl-md"><div class="gpl-mh"><b>Детализация по неделям</b><button type="button" class="gpl-x" aria-label="Закрыть">×</button></div><div class="gpl-mb"><div class="gpl-load">Считаем недели…</div></div></div>';
        doc.body.appendChild(ov);
        var close = function () { ov.remove(); };
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); }); ov.querySelector('.gpl-x').addEventListener('click', close);
        var W = weeks(r[0], r[1]);
        var cols = await Promise.all(W.map(function (w) { return root.NrFin.load(c, w[0], w[1]).then(function (d) { return pick(d, m, w[1]); }).catch(function () { return null; }); }));
        var tot = h2(); function h2() { return host() && host().__x; }
        var th = '<tr><th></th>' + W.map(function (w) { return '<th>' + dm(w[0]) + '–' + dm(w[1]) + '</th>'; }).join('') + '<th>Итого</th></tr>';
        function line(k, n) { return '<tr><td>' + n + '</td>' + cols.map(function (x) { return '<td>' + (x ? nf(x[k]) : '—') + '</td>'; }).join('') + '<td><b>' + (tot ? nf(tot[k]) : '—') + '</b></td></tr>'; }
        var body = ROWS.map(function (q) { return line(q[0], q[1]); }).join('') +
            '<tr class="gpl-fin"><td>Операционная прибыль</td>' + cols.map(function (x) { return '<td>' + (x ? nf(x.profit) : '—') + '</td>'; }).join('') + '<td><b>' + (tot ? nf(tot.profit) : '—') + '</b></td></tr>';
        ov.querySelector('.gpl-mb').innerHTML = '<div class="gpl-tw"><table class="gpl-tb">' + th + body + '</table></div><div class="gpl-ok">Итог равен плитке «Операционная прибыль»: ' + (tot ? nf(tot.profit) : '—') + '. Налог: ' + rate(r[1]).toString().replace('.', ',') + '% от «К выводу».</div>';
    }
    async function loadWeek(c, to, seq) {
        try {
            var f = new Date(new Date(to + 'T00:00:00Z').getTime() - 6 * 864e5).toISOString().slice(0, 10), m = mode(); if (m === 'all' && !bothOn()) m = 'wb';
            var d = await root.NrFin.load(c, f, to); if (seq !== S.seq) return;
            S.week = { m: m, v: pick(d, m, to).pen }; paint();
        } catch (e) { /* без цифры */ }
    }
    async function refresh() {
        var c = cab(), r = range(); if (!host() || !c || !r[0] || !r[1] || viewer() || root.getComputedStyle(host()).display === 'none') return; // блок скрыт: лишних запросов не делаем
        var key = ck(c, r[0], r[1]);
        if (S.key !== key) { S.key = key; S.data = rd(key); }
        paint();
        if (!root.NrFin || !root.NrFin.load) return;
        var seq = ++S.seq;
        loadWeek(c, r[1], seq);
        try { var d = await root.NrFin.load(c, r[0], r[1]); if (seq !== S.seq) return; wr(key, d); S.data = d; if (root.NrUi && root.NrUi.failOff) root.NrUi.failOff(host(), 'gpl'); paint(); } catch (e) { if (root.console) console.warn('[nr-glass-pl]', e && e.message); if (seq === S.seq && !S.data && root.NrUi && root.NrUi.failOver) root.NrUi.failOver(host(), 'gpl', refresh); }
    }
    function init() {
        if (!host()) return;
        ['nr-period', 'cabinet-changed'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(refresh, 0); }); });
        doc.addEventListener('nr-mp-change', function () { setTimeout(function () { S.week = null; paint(); refresh(); }, 0); });
        doc.addEventListener('nr-ob-paint', function () { setTimeout(paint, 0); });
        root.addEventListener('resize', function () { var h = host(); if (h) setTimeout(paint, 0); });
        setTimeout(refresh, 0); setTimeout(refresh, 1500);
    }
    root.NrGlassPl = { refresh: refresh, paint: paint, pick: pick, rate: rate, _S: S };
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(window);
