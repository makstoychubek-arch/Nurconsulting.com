/* «Продвижение → Кампании»: деньги рекламы WB (владелец, 1 января 2027: «баланс рекламы и объяснение, как списывают»).
   Полоса: баланс, сколько накопилось и когда удержат, последнее списание. Нажатие открывает список документов.
   Данные: действие advert_money в wb-proxy (счёт, баланс, бонусы; списания с номером документа). Память устройства показываем сразу. */
(function (root) {
    'use strict';
    var doc = root.document, MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    function num(v) { return Number(v) || 0; }
    function nf(n) { n = Math.round(num(n)); return (n < 0 ? '−' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function dm(d) { return +d.slice(8) + ' ' + MON[+d.slice(5, 7) - 1]; }
    function shift(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
    function span(a, b) { return a === b ? dm(a) : a.slice(0, 7) === b.slice(0, 7) ? +a.slice(8) + '–' + dm(b) : dm(a) + ' – ' + dm(b); }
    function lastOfMonth(d) { return shift(d, 1).slice(8) === '01'; }
    /** Когда WB закроет документ: ближайшее воскресенье или последний день месяца */
    function nextCharge(t) { for (var d = t; ; d = shift(d, 1)) if (new Date(d + 'T00:00:00Z').getUTCDay() === 0 || lastOfMonth(d)) return d; }
    /** Списания WB → документы (новые сверху) и то, что ещё копится. from: начало запроса, самый старый документ обрезан им и не показывается */
    function docs(list, from) {
        var by = {}, open = { sum: 0, a: '', b: '' }, src = {};
        (list || []).forEach(function (x) {
            var d = String(x.updTime || '').slice(0, 10), s = num(x.updSum); if (!d) return; src[x.paymentType] = (src[x.paymentType] || 0) + s;
            var o = num(x.updNum) ? by[x.updNum] = by[x.updNum] || { n: x.updNum, sum: 0, a: d, b: d, days: {} } : open;
            o.sum += s; if (!o.a || d < o.a) o.a = d; if (!o.b || d > o.b) o.b = d; if (o.days) o.days[d] = (o.days[d] || 0) + s;
        });
        var L = Object.keys(by).map(function (k) { var o = by[k]; o.month = lastOfMonth(o.b); return o; }).sort(function (a, b) { return a.b < b.b ? 1 : a.b > b.b ? -1 : 0; });
        if (L.length && L[L.length - 1].a <= shift(from, 1)) L.pop();
        return { docs: L, open: open, src: src };
    }
    /** Две даты закрытия ближе недели друг к другу: пример для объяснения */
    function pair(L) { for (var i = 0; i + 1 < L.length; i++) if (Date.parse(L[i].b) - Date.parse(L[i + 1].b) < 6.5 * 864e5) return [L[i + 1], L[i]]; return null; }
    /** Кошельки: сколько всего доступно рекламе */
    function wallet(b) { return b ? { all: num(b.balance) + num(b.net) + num(b.bonus), acc: num(b.balance), net: num(b.net), bonus: num(b.bonus), cur: b.currency === 'RUB' ? '₽' : 'сом' } : null; }
    var api = { docs: docs, nextCharge: nextCharge, pair: pair, wallet: wallet, span: span };
    root.NrAdBal = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;

    var A = { cab: '', at: 0, d: null, win: null };
    /** Рисунок недели для девушки: два документа и их дни. Настоящие, если такие были, иначе пример */
    api.weekHtml = function () {
        var p = A.d && pair(A.d.docs) || [{ a: '2026-11-23', b: '2026-11-29', sum: 70000 }, { a: '2026-11-30', b: '2026-11-30', sum: 9000 }], h = '', d = p[0].a;
        for (var i = 0; d <= p[1].b && i < 16; d = shift(d, 1), i++) h += '<i class="' + (d < p[0].b ? 'x' : d === p[0].b ? 'x e' : d === p[1].b ? 'y e' : 'y') + '">' + +d.slice(8) + '</i>';
        return '<div class="nrlg-calc ng-w"><div class="ng-d">' + h + '</div>' + p.map(function (x, k) { return '<div class="nrlg-cr"><span><i class="' + (k ? 'y' : 'x') + '"></i>' + span(x.a, x.b) + '</span><b>' + nf(x.sum) + '</b></div>'; }).join('') + '<div class="nrlg-cr tot"><span>Вместе</span><b>' + nf(p[0].sum + p[1].sum) + '</b></div></div>';
    };
    if (!doc) return;
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function put(id, h) { var e = doc.getElementById(id); if (e && e.__h !== h) { e.__h = h; e.innerHTML = h; } }
    function paint() {
        var d = A.d, t = root.NrTax.today(), host = doc.getElementById('nr-adb'); if (!host) return;
        if (!d) { if (A.fail) ['adb-b', 'adb-n', 'adb-l'].forEach(function (i) { put(i, '—'); }); return; }
        var w = d.w, L = d.docs[0];
        put('adb-b', w ? nf(w.all) + ' <small>' + w.cur + '</small>' : '—'); host.classList.toggle('low', !!w && w.all < 1000);
        put('adb-nd', 'спишут ' + dm(nextCharge(t))); put('adb-n', nf(d.open.sum)); put('adb-ld', L ? dm(L.b) : ''); put('adb-l', L ? nf(L.sum) : '—'); draw();
    }
    async function load(force) {
        var c = cab(), host = doc.getElementById('nr-adb'); if (!c || !host || root.NrViewer && root.NrViewer.on || typeof root.callWbProxy !== 'function') return;
        if (A.cab !== c) { A.cab = c; A.at = 0; A.d = null; A.fail = false; try { A.d = JSON.parse(localStorage.getItem('nr_adb_' + c) || 'null'); } catch (e) { /* без памяти */ } if (!A.d) ['adb-b', 'adb-n', 'adb-l'].forEach(function (i) { put(i, '<i class="nrs" style="width:84px;height:18px"></i>'); }); paint(); }
        if (!force && Date.now() - A.at < 600000 || !host.getClientRects().length) return; A.at = Date.now();
        try {
            var t = root.NrTax.today(), from = shift(t, -30), r = await root.callWbProxy('advert_money', { from: from, to: t }, c); if (A.cab !== c) return;
            if (!r || r.spend && r.spend.error) throw new Error('WB ' + (r && r.spend.error));
            var d = docs(r.spend.data, from); d.w = wallet(r.balance && r.balance.data) || A.d && A.d.w || null; A.d = d; A.fail = false;
            try { localStorage.setItem('nr_adb_' + c, JSON.stringify(d)); } catch (e) { /* без памяти */ }
        } catch (e) { if (root.console) console.warn('[nr-adbal]', e && e.message); if (A.cab === c) { A.fail = true; A.at = Date.now() - 540000; } }
        if (A.cab === c) paint();
    }
    function winHtml() {
        var d = A.d; if (!d) return '<p class="pp-n">' + (A.fail ? 'WB сейчас не ответил. Откройте ещё раз через минуту.' : 'Списания загружаются, подождите пару секунд.') + '</p>';
        var t = root.NrTax.today(), w = d.w;
        return (w ? '<div class="pp-m adb-w"><div><span>Баланс</span><b>' + nf(w.net) + '</b><small>из продаж</small></div><div><span>Счёт</span><b>' + nf(w.acc) + '</b><small>ваши деньги</small></div><div><span>Бонусы</span><b>' + nf(w.bonus) + '</b><small>от WB</small></div></div>' : '') +
            '<ul class="pp-l adb-l"><li class="next"><span>' + dm(nextCharge(t)) + '</span><em>' + (d.open.a ? 'копится с ' + dm(d.open.a) : 'пока ничего') + '</em><b>' + nf(d.open.sum) + '</b></li>' +
            d.docs.map(function (x) { return '<li title="Документ №' + x.n + '"><span>' + dm(x.b) + '</span><em>за ' + span(x.a, x.b) + (x.month ? '<small>конец месяца</small>' : '') + '</em><b>' + nf(x.sum) + '</b></li>'; }).join('') + '</ul>' +
            '<button type="button" class="adb-g" data-guide="Списания рекламы"><img src="/assets/guide/face.webp" alt=""><span>Объяснить, как списывают</span></button>';
    }
    function draw() { var b = A.win && A.win.el.querySelector('.pp'); if (b) { var h = winHtml(); if (b.__h !== h) { b.__h = h; b.innerHTML = h; } } }
    api.open = function () { if (A.win || !root.NrUi) return; A.win = root.NrUi.dialog({ title: 'Списания рекламы WB', size: 's', body: '<div class="pp"></div>', onClose: function () { A.win = null; } }); A.win.el.classList.add('pp-win'); draw(); if (!A.d) load(true); };
    api.load = load;
    doc.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-adb]'); if (b) api.open(); });
    function init() {
        var h = doc.getElementById('nr-adb'); if (!h) return;
        if (root.IntersectionObserver) new IntersectionObserver(function (l) { if (l[l.length - 1].isIntersecting) load(); }).observe(h);
        doc.addEventListener('cabinet-changed', function () { setTimeout(load, 0); }); doc.addEventListener('visibilitychange', function () { if (!doc.hidden) load(); }); load();
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
