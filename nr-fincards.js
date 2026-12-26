/* ПК, дашборд: крупные финансовые карточки (владелец, 24 декабря 2026, «дашборд как месяц назад: реализация, далее затраты крупными»).
   Верхний ряд: Реализация − Услуги − Налоги и затраты (с расходами из «Логистики») = Операционная прибыль. Нижний ряд раскладывает «Услуги» на комиссию, логистику, рекламу и остальное.
   Расчёт один с телефонным блоком «Финансы» и РНП (NrFin.load), память устройства тоже общая. «Вместе»: строки WB и Ozon, одна площадка: из чего сложилось.
   Каркас стоит в dashboard.html (#nr-fc) с фиксированной высотой, скрипт меняет только содержимое карточек. */
(function (root) {
    'use strict';
    var doc = root.document, S = { data: null, key: '', cab: '', seq: 0, at: 0, stale: false };
    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
    function nf(n) { var s = String(Math.abs(Math.round(num(n)))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return (Math.round(num(n)) < 0 ? '−' : '') + s; }
    function pct(v, t) { return t > 0 ? (v / t * 100).toFixed(1).replace('.', ',').replace('-', '−') + '%' : '—'; }

    // ===== Расчёт (проверяется тестом) =====
    /** Статьи одной площадки, сложенные по карточкам. */
    function group(x) {
        x = x || {};
        var g = { real: num(x.real), comm: num(x.comm), logi: num(x.logi), ad: num(x.ad), rest: num(x.pen) + num(x.other), tax: num(x.tax), cost: num(x.cost), opx: num(x.opx), net: num(x.net), profit: num(x.profit) };
        g.serv = g.comm + g.logi + g.ad + g.rest; g.exp = g.tax + g.cost + g.opx;
        return g;
    }
    function add(a, b) { var r = {}; Object.keys(a).forEach(function (k) { r[k] = a[k] + b[k]; }); return r; }
    /** Что рисовать: d из NrFin.load, m площадка (wb | ozon | all). */
    function view(d, m) {
        if (m === 'all' && !d.hasOz) m = 'wb';
        var w = group(d.wb), o = group(d.oz), both = m === 'all', t = both ? add(w, o) : m === 'ozon' ? o : w;
        var card = function (k, chip, rows, parts, tone) {
            return { v: t[k], chip: chip, tone: tone || '', rows: both ? [['Wildberries', nf(w[k]), 'wb'], ['Ozon', nf(o[k]), 'oz']] : rows, parts: both ? [[w[k], 'var(--wb)'], [o[k], 'var(--oz)']] : parts };
        };
        var mini = function (k) { return { v: t[k], sub: both ? [['wb', nf(w[k])], ['oz', nf(o[k])]] : null, chip: pct(t[k], t.real) }; };
        return {
            cards: [
                card('real', d.label || '', [['К выводу', nf(t.net)], ['Доля к выводу', pct(t.net, t.real)]], [[t.net, 'var(--mono-1)'], [t.real - t.net, 'var(--mono-4)']]),
                card('serv', pct(t.serv, t.real), [['Комиссия', nf(t.comm)], ['Логистика', nf(t.logi)]], [[t.comm, 'var(--mono-1)'], [t.logi, 'var(--mono-2)'], [t.ad, 'var(--mono-3)'], [t.rest, 'var(--mono-4)']]),
                card('exp', pct(t.exp, t.real), t.opx ? [['Налог и себестоимость', nf(t.tax + t.cost)], ['Расходы', nf(t.opx)]] : [['Налог', nf(t.tax)], ['Себестоимость', nf(t.cost)]], [[t.tax, 'var(--mono-1)'], [t.cost, 'var(--mono-3)'], [t.opx, 'var(--mono-2)']]),
                card('profit', pct(t.profit, t.real), [['Маржинальность', pct(t.profit, t.real)], ['Рентабельность', pct(t.profit, t.cost)]], [[t.profit, t.profit < 0 ? 'var(--red)' : 'var(--green)'], [t.real - Math.abs(t.profit), 'var(--mono-4)']], t.profit < 0 ? 'neg' : 'pos')
            ],
            minis: [mini('comm'), mini('logi'), mini('ad'), mini('rest')]
        };
    }

    // ===== Отрисовка =====
    function bar(parts) { return parts.map(function (p) { var v = Math.max(0, p[0]); return v ? '<i style="flex:' + Math.round(v) + ' 1 0;background:' + p[1] + '"></i>' : ''; }).join(''); }
    function dot(c) { return c ? '<i class="fc-d" style="background:var(--' + c + ')"></i>' : ''; }
    function cardHtml(c) {
        return '<div class="fc-v ' + c.tone + '"><b>' + nf(c.v) + '</b>' + (c.chip ? '<em>' + c.chip + '</em>' : '') + '</div><div class="fc-b">' + bar(c.parts) + '</div>' +
            c.rows.map(function (r) { return '<div class="fc-r">' + dot(r[2]) + '<span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('');
    }
    function miniHtml(c) {
        return '<div class="fc-v"><b>' + nf(c.v) + '</b><em>' + c.chip + '</em></div><div class="fc-s">' + (c.sub ? c.sub.map(function (s) { return '<span>' + dot(s[0]) + s[1] + '</span>'; }).join('') : '<span>от реализации</span>') + '</div>';
    }
    function host() { return doc.getElementById('nr-fc'); }
    function mode() {
        var M = root.NrMp, a = M && M.avail ? M.avail() : {}, m = M && M.get ? M.get() : 'wb';
        return a.wb === false ? 'ozon' : a.ozon === false ? 'wb' : m;
    }
    function put(el, h) { if (el && el.__h !== h) { el.innerHTML = h; el.__h = h; } }
    function paint() {
        var h = host(); if (!h) return;
        h.classList.toggle('fc-stale', !!(S.data && S.stale));
        var r = range(), v = S.data && view(root.NrFin && root.NrFin.withExp ? root.NrFin.withExp(S.data, S.cab, r[0], r[1]) : S.data, mode());
        h.querySelectorAll('.fc-c').forEach(function (el, i) {
            var box = el.lastElementChild; if (box.__sk === undefined) box.__sk = box.innerHTML; // каркас из разметки: к нему возвращаемся при смене кабинета
            put(box, v ? (i < 4 ? cardHtml(v.cards[i]) : miniHtml(v.minis[i - 4])) : box.__sk);
        });
    }

    // ===== Данные =====
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } } // eslint-disable-line no-undef
    function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    async function refresh(force) {
        var h = host(), c = cab(), r = range(); if (!h) return;
        h.hidden = !!(root.NrViewer && root.NrViewer.on);
        if (h.hidden || !c || !r[0] || !r[1] || !root.NrFin || root.getComputedStyle(h).display === 'none') return; // телефон и гости: запросов нет
        var key = 'nr_fin_v1_' + c + '_' + r[0] + '_' + r[1], last = 'nr_fin_last_' + c;
        if (S.key !== key) {
            var hit = read(key), old = S.cab === c ? S.data : null;
            S.key = key; S.cab = c; S.at = 0; S.data = hit || old || read(last); S.stale = !hit; // прежние цифры приглушены, пока не придут свежие
            paint();
        } else if (!force && Date.now() - S.at < 60000) return;
        var seq = ++S.seq; S.at = Date.now();
        try {
            var d = await root.NrFin.load(c, r[0], r[1]); if (seq !== S.seq) return;
            write(key, d); write(last, d); S.data = d; S.stale = false;
            if (root.NrUi && root.NrUi.failOff) root.NrUi.failOff(h, 'fc');
            paint();
        } catch (e) {
            if (root.console) console.warn('[nr-fincards]', e && e.message);
            if (seq !== S.seq) return; S.at = 0;
            if (!S.data && root.NrUi && root.NrUi.failOver) root.NrUi.failOver(h, 'fc', function () { refresh(true); });
        }
    }
    function init() {
        if (!host()) return;
        ['nr-period', 'cabinet-changed'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(refresh, 0); }); });
        ['nr-mp-change', 'nr-expenses'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(paint, 0); }); });
        root.addEventListener('resize', function () { setTimeout(refresh, 0); });
        setTimeout(refresh, 0); setTimeout(refresh, 1500);
    }
    var api = { view: view, group: group, refresh: refresh, paint: paint, _S: S };
    root.NrFinCards = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (!doc) return;
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
