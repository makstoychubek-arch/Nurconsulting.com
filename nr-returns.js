/* «Логистика → Возвраты» (владелец, 17 декабря 2026, «делай возвраты»): по артикулам за 28 дней заказы, отказы, продажи и возвраты
 * из отчёта WB, % возврата, сколько денег вернули покупателям. Данные из analytics_returns (только WB: у Ozon возвратов по артикулам в базе нет).
 * Каркас сразу, цифры из памяти устройства, свежие подставляются тихо. */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc) return;
    var DAYS = 28;
    var COLS = ['Артикул', 'Заказов', 'Отказов', 'Продаж', 'Возвратов', '% возврата', 'Возвращено, сом'];
    var KPI = ['Возвратов', '% возврата', 'Отказов', 'Возвращено, сом'];
    var S = { host: null, sb: null, cab: '', rows: null, busy: false, at: 0 };

    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function fmtN(v) { return Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' '); }
    function pill(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px;border-radius:6px"></i>'; }

    /** Строки rpc → итоги и строки таблицы (чистая функция, проверяется тестом). % возврата = возвраты / (продажи + возвраты). */
    function returnsCalc(rows) {
        var list = (rows || []).map(function (r) {
            var s = Math.max(0, Number(r.sales) || 0), rt = Math.max(0, Number(r.returns) || 0);
            return { label: r.label, orders: Number(r.orders) || 0, cancels: Number(r.cancels) || 0, sales: s, returns: rt,
                pct: s + rt > 0 ? rt / (s + rt) * 100 : null, refunded: Math.abs(Number(r.refunded) || 0) };
        }).filter(function (x) { return x.returns > 0 || x.cancels > 0; });
        list.sort(function (a, b) { return b.refunded - a.refunded || b.returns - a.returns; });
        var all = rows || [];
        var tr = all.reduce(function (t, r) { return t + (Number(r.returns) || 0); }, 0), ts = all.reduce(function (t, r) { return t + (Number(r.sales) || 0); }, 0);
        return { list: list, returns: tr, pct: ts + tr > 0 ? tr / (ts + tr) * 100 : null,
            cancels: all.reduce(function (t, r) { return t + (Number(r.cancels) || 0); }, 0),
            refunded: list.reduce(function (t, x) { return t + x.refunded; }, 0) };
    }

    function frame() {
        var n = COLS.length, o = '<p class="an2-hint">Какие артикулы чаще возвращают за ' + DAYS + ' дней и сколько денег вернули покупателям. Только Wildberries, по отчёту о реализации. % возврата = возвраты / (продажи + возвраты).</p>';
        o += '<div class="an2-kpis">' + KPI.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll"><div class="an2-t" style="--an-cols:' + n + '"><div class="an2-r an2-h">' + COLS.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
        for (var r = 0; r < 12; r++) o += '<div class="an2-r">' + COLS.map(function (c, ci) { return '<span>' + pill(ci === 0 ? '78%' : '70%', 12) + '</span>'; }).join('') + '</div>';
        return o + '</div></div></div>';
    }

    function paint() {
        var host = S.host; if (!host || !S.rows) return;
        var c = returnsCalc(S.rows);
        var vals = [fmtN(c.returns), c.pct == null ? '—' : (Math.round(c.pct * 10) / 10).toLocaleString('ru-RU') + '%', fmtN(c.cancels), fmtN(c.refunded)];
        Array.prototype.forEach.call(host.querySelectorAll('.an2-kv'), function (el, i) { el.textContent = vals[i]; });
        var t = host.querySelector('.an2-t'); if (!t) return;
        var head = t.querySelector('.an2-h'), o = head ? head.outerHTML : '';
        c.list.slice(0, 300).forEach(function (x) {
            o += '<div class="an2-r"><span class="an2-lb" title="' + esc(x.label) + '"><i class="an2-dot an2-dot-wb"></i>' + esc(x.label) + '</span><span>' + fmtN(x.orders) + '</span><span>' + fmtN(x.cancels) +
                '</span><span>' + fmtN(x.sales) + '</span><span>' + fmtN(x.returns) + '</span><span class="an2-num' + (x.pct != null && x.pct >= 15 ? ' an2-bad' : '') + '">' +
                (x.pct == null ? '—' : (Math.round(x.pct * 10) / 10).toLocaleString('ru-RU') + '%') + '</span><span>' + fmtN(x.refunded) + '</span></div>';
        });
        if (!c.list.length) o += '<div class="an2-empty">Возвратов и отказов за ' + DAYS + ' дней нет.</div>';
        t.innerHTML = o;
        var sheet = host.querySelector('.an2-sheet'); if (sheet) sheet.setAttribute('data-live', '1');
    }

    function load(force) {
        var host = S.host, db = S.sb, c = S.cab; if (!host || !db || !c) return;
        if (S.busy || (!force && S.rows && Date.now() - S.at < 60000)) return;
        S.busy = true;
        Promise.resolve(db.rpc('analytics_returns', { p_cabinet: c, p_days: DAYS })).then(function (r) {
            if (S.cab !== c || !r || r.error || !Array.isArray(r.data)) return;
            S.rows = r.data; S.at = Date.now(); paint();
            try { root.localStorage.setItem('nr_an_ret_' + c, JSON.stringify({ at: Date.now(), rows: r.data })); } catch (e) { /* без кэша */ }
        }).catch(function () { /* оставляем прежнее на экране */ }).then(function () { S.busy = false; });
    }

    function show(o) {
        o = o || {};
        if (!o.host) return;
        var same = S.host === o.host && S.cab === o.cabinetId;
        S.host = o.host; S.sb = o.supabase;
        if (!same) {
            S.cab = o.cabinetId; S.rows = null; S.at = 0;
            S.host.innerHTML = frame();
            var ch = null; try { ch = JSON.parse(root.localStorage.getItem('nr_an_ret_' + S.cab) || 'null'); } catch (e) { ch = null; }
            if (ch && ch.rows) { S.rows = ch.rows; paint(); }
        } else if (S.rows) paint();
        load(false);
    }

    root.NrReturns = { show: show, returnsCalc: returnsCalc };
})(window);
