/* Аналитика (только команда, BETA), каркас (владелец, 17 декабря 2026: «красивый переключатель в одном листе, в стиле РНП»).
 * Шесть разделов на одном листе: Запас, Возвраты, Реклама, ABC, Сезонность, Цены. Сверху таблетка-переключатель как в РНП
 * (значок у каждого раздела, у выбранного подпись), под ней полоса из четырёх карточек и таблица. Названия карточек и колонок
 * настоящие, цифры пока плашки с бликом: данные подключаем по разделам следующими шагами.
 * Подраздел из левого меню: кнопки переключателя лежат в #an2-tabs с атрибутом data-an (их кликает nr-nav.js). */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc) return;

    var I = {
        stock: '<path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2L12 3z"/><path d="M4.3 7.4L12 11.5l7.7-4.1M12 11.5V21"/>',
        returns: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
        ads: '<path d="M4 10v4a1 1 0 0 0 1 1h2.5l7 4.5V5.5L7.5 10H5a1 1 0 0 0-1 0z"/><path d="M18.5 9.5a4 4 0 0 1 0 5"/>',
        abc: '<path d="M4 20h16"/><path d="M6 20v-8M11 20V6M16 20v-5"/>',
        season: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8 3v4M16 3v4"/>',
        price: '<path d="M4 12.5V5h7.5l8.5 8.5-7.5 7.5L4 12.5z"/><circle cx="8.5" cy="9" r="1.3"/>'
    };

    /* kpi: подписи четырёх карточек; cols: колонки таблицы (первая шире); rows: сколько строк-заготовок; hint: что покажет раздел */
    var SECTIONS = [
        { id: 'stock', title: 'Запас', hint: 'Дни запаса по размерам и дата, когда размер закончится при текущих продажах.',
            kpi: ['Размеров в ноль', 'Дней запаса, среднее', 'Закончится за 14 дней', 'Заморожено, сом'],
            cols: ['Артикул', 'Размер', 'Остаток', 'Продаж в день', 'Дней запаса', 'Закончится', 'Что делать'], rows: 12 },
        { id: 'returns', title: 'Возвраты', hint: 'Размеры и артикулы с самым высоким возвратом и отказом, потери в сомах.',
            kpi: ['Возвратов', '% возврата', 'Отказов', 'Потеряно, сом'],
            cols: ['Артикул', 'Размер', 'Заказов', 'Возвратов', '% возврата', 'Отказов', 'Потеряно'], rows: 12 },
        { id: 'ads', title: 'Реклама', hint: 'Окупаемость по кампаниям и артикулам: ДРР, прибыль после рекламы, кампании в минус.',
            kpi: ['Расход', 'ДРР', 'Прибыль после рекламы', 'Кампаний в минус'],
            cols: ['Кампания', 'Артикул', 'Расход', 'Заказы', 'ДРР', 'Прибыль', 'Статус'], rows: 12 },
        { id: 'abc', title: 'ABC', hint: 'Какие артикулы дают 80% прибыли (A), следующие 15% (B) и остальные 5% (C).',
            kpi: ['Класс A', 'Класс B', 'Класс C', 'Доля прибыли класса A'],
            cols: ['Артикул', 'Прибыль', 'Доля', 'Накоплено', 'Класс', 'Остаток', 'Что делать'], rows: 12 },
        { id: 'season', title: 'Сезонность', hint: 'По каким дням недели и числам месяца заказы и прибыль выше, для рекламы и раздач.',
            kpi: ['Лучший день недели', 'Худший день недели', 'Пик месяца', 'Разброс заказов'],
            cols: ['Показатель', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], rows: 8 },
        { id: 'price', title: 'Цены', hint: 'Как менялись заказы после смены цены, по каждому артикулу.',
            kpi: ['Смен цены', 'Эластичность', 'Лучшая цена', 'Заказов после смены'],
            cols: ['Артикул', 'Дата смены', 'Было', 'Стало', 'Заказов до', 'Заказов после', 'Эффект'], rows: 12 }
    ];

    function pill(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px;border-radius:6px"></i>'; }

    function frame(s) {
        var n = s.cols.length;
        var o = '<p class="an2-hint">' + s.hint + '</p>';
        o += '<div class="an2-kpis">' + s.kpi.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll"><div class="an2-t" style="--an-cols:' + n + '">';
        o += '<div class="an2-r an2-h">' + s.cols.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
        for (var r = 0; r < s.rows; r++) {
            o += '<div class="an2-r">' + s.cols.map(function (c, ci) {
                if (s.id === 'season' && ci === 0) return '<span class="an2-lb">' + ['Заказы', 'Выкупы', 'Выручка', 'Прибыль', 'ДРР', 'Реклама', 'Возвраты', 'Остаток'][r] + '</span>';
                return '<span>' + pill(ci === 0 ? '78%' : '70%', 12) + '</span>';
            }).join('') + '</div>';
        }
        return o + '</div></div></div>';
    }


    /* ===== Запас: живые данные (analytics_stock). Дни запаса = остаток / продаж в день за 14 дней. ===== */
    var STOCK_DAYS = 14, stockState = { cab: '', rows: null, busy: false, at: 0 };
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || root.localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function mpMode() { var m = root.NrMp && root.NrMp.get ? root.NrMp.get() : 'all'; return m === 'wb' || m === 'ozon' ? m : 'all'; }
    function sb() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }
    function fmtN(v) { return Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' '); }
    function ddmm(days) { var d = new Date(Date.now() + Math.round(days) * 864e5); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2); }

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

    function stockPaint() {
        var pane = doc.getElementById('an-stock'); if (!pane || !stockState.rows) return;
        var c = stockCalc(stockState.rows, mpMode());
        var kv = pane.querySelectorAll('.an2-kv');
        var vals = [fmtN(c.zero), c.avgDays == null ? '—' : fmtN(c.avgDays), fmtN(c.soon), fmtN(c.frozen)];
        Array.prototype.forEach.call(kv, function (el, i) { el.textContent = vals[i]; });
        var t = pane.querySelector('.an2-t'); if (!t) return;
        var head = t.querySelector('.an2-h'); var o = head ? head.outerHTML : '';
        var show = c.list.slice(0, 300);
        show.forEach(function (x) {
            var dot = '<i class="an2-dot an2-dot-' + x.mp + '"></i>';
            var dl = x.pd > 0 ? (x.qty === 0 ? '0' : fmtN(x.days)) : '—';
            var end = x.pd > 0 ? (x.qty === 0 ? 'Уже нет' : (x.days <= 60 ? ddmm(x.days) : '—')) : '—';
            var warn = x.pd > 0 && x.days < 7 ? ' an2-bad' : '';
            o += '<div class="an2-r"><span class="an2-lb" title="' + esc(x.label) + '">' + dot + esc(x.label) + '</span><span>' + esc(x.size) + '</span><span>' + fmtN(x.qty) + '</span><span>' +
                (x.pd > 0 ? (Math.round(x.pd * 10) / 10).toLocaleString('ru-RU') : '0') + '</span><span class="an2-num' + warn + '">' + dl + '</span><span>' + end + '</span><span class="an2-act">' + esc(x.act) + '</span></div>';
        });
        if (!show.length) o += '<div class="an2-empty">Остатков и продаж за ' + STOCK_DAYS + ' дней нет.</div>';
        t.innerHTML = o;
        var sheet = pane.querySelector('.an2-sheet'); if (sheet) sheet.setAttribute('data-live', '1');
    }

    function stockLoad(force) {
        var c = cab(), db = sb(); if (!c || !db) return;
        if (stockState.cab !== c) { stockState.cab = c; stockState.rows = null; var ch = null; try { ch = JSON.parse(root.localStorage.getItem('nr_an_stock_' + c) || 'null'); } catch (e) { ch = null; } if (ch && ch.rows) { stockState.rows = ch.rows; stockPaint(); } }
        else if (stockState.rows && !force) { stockPaint(); }
        if (stockState.busy || (!force && stockState.rows && Date.now() - stockState.at < 60000)) return; stockState.busy = true;
        Promise.resolve(db.rpc('analytics_stock', { p_cabinet: c, p_days: STOCK_DAYS })).then(function (r) {
            if (stockState.cab !== c || !r || r.error || !Array.isArray(r.data)) return;
            stockState.rows = r.data; stockState.at = Date.now(); stockPaint();
            try { root.localStorage.setItem('nr_an_stock_' + c, JSON.stringify({ at: Date.now(), rows: r.data })); } catch (e) { /* без кэша */ }
        }).catch(function () { /* оставляем прежнее на экране */ }).then(function () { stockState.busy = false; });
    }

    function mount() {
        var host = doc.getElementById('tab-analytics');
        if (!host || host.getAttribute('data-ready')) return;
        host.setAttribute('data-ready', '1');
        host.innerHTML = '<div class="an2">' +
            '<div class="an2-top"><div class="an2-pill" id="an2-tabs" role="tablist" aria-label="Разделы аналитики">' +
            SECTIONS.map(function (s, i) {
                return '<button type="button" class="an2-b' + (i === 0 ? ' on' : '') + '" role="tab" aria-selected="' + (i === 0) + '" data-an="' + s.id + '" title="' + s.title + '">' +
                    '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[s.id] + '</svg><span>' + s.title + '</span></button>';
            }).join('') + '</div><span class="an2-per" id="an2-per"></span></div>' +
            SECTIONS.map(function (s, i) { return '<div class="an2-pane" id="an-' + s.id + '"' + (i ? ' hidden' : '') + '>' + frame(s) + '</div>'; }).join('') +
            '<p class="an2-note">Запас считается по данным WB и Ozon; остальные разделы пока каркас, цифры подключаем по очереди.</p></div>';
        host.querySelector('#an2-tabs').addEventListener('click', function (e) {
            var b = e.target.closest('[data-an]'); if (!b) return;
            Array.prototype.forEach.call(host.querySelectorAll('.an2-b'), function (x) {
                var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
                var pane = doc.getElementById('an-' + x.getAttribute('data-an')); if (pane) pane.hidden = !on;
            });
        });
        period();
        var vis = function () { return !!(host.offsetParent || host.getClientRects().length); };
        var kick = function () { if (vis()) stockLoad(false); };
        try { new MutationObserver(kick).observe(host, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] }); } catch (e) { /* без наблюдателя */ }
        if (root.NrMp && root.NrMp.onChange) root.NrMp.onChange(function () { if (vis()) stockPaint(); });
        var cc = function () { stockState.cab = ''; kick(); };
        doc.addEventListener('cabinet-changed', cc); root.addEventListener('nr-cabinet-changed', cc);
        setInterval(kick, 1500);
    }

    function period() {
        var el = doc.getElementById('an2-per'); if (!el) return;
        try {
            var r = typeof root.getActiveDateRange === 'function' ? root.getActiveDateRange() : null;
            if (r && r.from) el.textContent = r.from.split('-').reverse().join('.') + ' – ' + r.to.split('-').reverse().join('.');
        } catch (e) { /* период покажем позже */ }
    }

    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount); else mount();
    doc.addEventListener('date-range-changed', period);
    root.NrAnalytics = { sections: SECTIONS, mount: mount, stockCalc: stockCalc, stockLoad: stockLoad };
})(window);
