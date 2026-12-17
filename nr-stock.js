/* «Логистика → Запас» (владелец, 17 декабря 2026, «переноси запас в логистику»): по каждому артикулу и размеру остаток,
 * продажи в день за 14 дней, дни запаса, дата, когда закончится, и подсказка «Что делать». Данные из analytics_stock (WB и Ozon).
 * Каркас (подсказка, четыре карточки, шапка и строки) рисуется сразу при открытии, цифры из памяти устройства, свежие подставляются тихо. */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc) return;
    var DAYS = 14;
    var COLS = ['Артикул', 'Размер', 'Остаток', 'Продаж в день', 'Дней запаса', 'Закончится', 'Что делать'];
    var KPI = ['Размеров в ноль', 'Дней запаса, среднее', 'Закончится за 14 дней', 'Заморожено, сом'];
    var S = { host: null, sb: null, cab: '', rows: null, busy: false, at: 0, subscribed: false };

    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function mpMode() { var m = root.NrMp && root.NrMp.get ? root.NrMp.get() : 'all'; return m === 'wb' || m === 'ozon' ? m : 'all'; }
    function fmtN(v) { return Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' '); }
    function ddmm(days) { var d = new Date(Date.now() + Math.round(days) * 864e5); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2); }
    function pill(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px;border-radius:6px"></i>'; }

    /** Строки rpc → показатели и строки таблицы (чистая функция, проверяется тестом). */
    function stockCalc(rows, mode) {
        var list = (rows || []).filter(function (r) { return mode === 'all' || r.mp === mode; }).map(function (r) {
            var qty = Math.max(0, Number(r.qty) || 0), pd = Number(r.per_day) || 0;
            var days = pd > 0 ? qty / pd : null;
            var act = '—';
            if (pd > 0 && qty === 0) act = 'Нет в наличии: срочно в поставку';
            else if (days != null && days < 7) act = 'Срочно допоставить';
            else if (days != null && days < 14) act = 'Запланировать поставку';
            else if (days != null && days > 90) act = 'Избыток: снизить цену или рекламу';
            else if (pd === 0 && qty > 0) act = 'Нет продаж';
            return { mp: r.mp, label: r.label, size: r.size, qty: qty, inWay: Number(r.in_way) || 0, pd: pd, days: days, act: act, cost: r.cost == null ? null : Number(r.cost) };
        }).filter(function (x) { return x.qty > 0 || x.pd > 0; });
        list.sort(function (a, b) {
            var ka = a.pd > 0 ? a.days : 1e9, kb = b.pd > 0 ? b.days : 1e9;
            return ka - kb || b.pd - a.pd;
        });
        var zero = list.filter(function (x) { return x.qty === 0 && x.pd > 0; }).length;
        var sold = list.filter(function (x) { return x.pd > 0; });
        var sq = sold.reduce(function (t, x) { return t + x.qty; }, 0), sp = sold.reduce(function (t, x) { return t + x.pd; }, 0);
        var soon = list.filter(function (x) { return x.days != null && x.qty > 0 && x.days <= 14; }).length;
        var frozen = list.reduce(function (t, x) { return t + ((x.pd === 0 || (x.days != null && x.days > 90)) && x.cost ? x.qty * x.cost : 0); }, 0);
        return { list: list, zero: zero, avgDays: sp > 0 ? sq / sp : null, soon: soon, frozen: frozen };
    }

    function frame() {
        var n = COLS.length, o = '<p class="an2-hint">Дни запаса по артикулам и размерам и дата, когда размер закончится при продажах за ' + DAYS + ' дней. «Заморожено» считается по себестоимости WB.</p>';
        o += '<div class="an2-kpis">' + KPI.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll"><div class="an2-t" style="--an-cols:' + n + '"><div class="an2-r an2-h">' + COLS.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
        for (var r = 0; r < 12; r++) o += '<div class="an2-r">' + COLS.map(function (c, ci) { return '<span>' + pill(ci === 0 ? '78%' : '70%', 12) + '</span>'; }).join('') + '</div>';
        return o + '</div></div></div>';
    }

    function paint() {
        var host = S.host; if (!host || !S.rows) return;
        var c = stockCalc(S.rows, mpMode());
        var vals = [fmtN(c.zero), c.avgDays == null ? '—' : fmtN(c.avgDays), fmtN(c.soon), fmtN(c.frozen)];
        Array.prototype.forEach.call(host.querySelectorAll('.an2-kv'), function (el, i) { el.textContent = vals[i]; });
        var t = host.querySelector('.an2-t'); if (!t) return;
        var head = t.querySelector('.an2-h'), o = head ? head.outerHTML : '';
        var show = c.list.slice(0, 300);
        show.forEach(function (x) {
            var dl = x.pd > 0 ? (x.qty === 0 ? '0' : fmtN(x.days)) : '—';
            var end = x.pd > 0 ? (x.qty === 0 ? 'Уже нет' : (x.days <= 60 ? ddmm(x.days) : '—')) : '—';
            o += '<div class="an2-r"><span class="an2-lb" title="' + esc(x.label) + '"><i class="an2-dot an2-dot-' + x.mp + '"></i>' + esc(x.label) + '</span><span>' + esc(x.size) + '</span><span>' + fmtN(x.qty) + '</span><span>' +
                (x.pd > 0 ? (Math.round(x.pd * 10) / 10).toLocaleString('ru-RU') : '0') + '</span><span class="an2-num' + (x.pd > 0 && x.days < 7 ? ' an2-bad' : '') + '">' + dl + '</span><span>' + end + '</span><span class="an2-act">' + esc(x.act) + '</span></div>';
        });
        if (!show.length) o += '<div class="an2-empty">Остатков и продаж за ' + DAYS + ' дней нет.</div>';
        t.innerHTML = o;
        var sheet = host.querySelector('.an2-sheet'); if (sheet) sheet.setAttribute('data-live', '1');
    }

    function load(force) {
        var host = S.host, db = S.sb, c = S.cab; if (!host || !db || !c) return;
        if (S.busy || (!force && S.rows && Date.now() - S.at < 60000)) return;
        S.busy = true;
        Promise.resolve(db.rpc('analytics_stock', { p_cabinet: c, p_days: DAYS })).then(function (r) {
            if (S.cab !== c || !r || r.error || !Array.isArray(r.data)) return;
            S.rows = r.data; S.at = Date.now(); paint();
            try { root.localStorage.setItem('nr_an_stock_' + c, JSON.stringify({ at: Date.now(), rows: r.data })); } catch (e) { /* без кэша */ }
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
            var ch = null; try { ch = JSON.parse(root.localStorage.getItem('nr_an_stock_' + S.cab) || 'null'); } catch (e) { ch = null; }
            if (ch && ch.rows) { S.rows = ch.rows; paint(); }
        } else if (S.rows) paint();
        if (!S.subscribed && root.NrMp && root.NrMp.onChange) { S.subscribed = true; root.NrMp.onChange(function () { if (S.host && S.host.offsetParent) paint(); }); }
        load(false);
    }

    root.NrStock = { show: show, stockCalc: stockCalc };
})(window);
