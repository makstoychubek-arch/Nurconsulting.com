/* ПК, дашборд: финансовые карточки в режиме «Вместе» показывают итог и строки Wildberries и Ozon (владелец, 3 декабря 2026, макет «Дашборд Вместе»,
   «делай финансовые карточки с Озон и вб»). Верхние карточки «Реализация», «Услуги площадок», «Налоги и затраты», «Операционная прибыль» и малые
   «Логистика», «Реклама». Цифры берём теми же расчётами, что телефонный блок «Финансы» (NrFin.load: РНП «Общий» для WB, ozon_finance_daily для Ozon, сом).
   Родные элементы карточек (число, полоса, строки) не трогаем и не перезаписываем: на время «Вместе» они скрыты, поверх лежит свой блок. Высота карточки
   фиксируется до скрытия, каркас не двигается. Режим одной площадки и телефон остаются как были. Данные из кэша устройства сразу, свежие в фоне. */
(function (root) {
    'use strict';
    var doc = root.document;
    var S = { data: null, key: '', seq: 0, on: false, noOz: false };
    var CARDS = [
        { sel: '#dash-pnl > .pnl-card:nth-child(1)', title: null, f: function (x) { return x.real; } },
        { sel: '#dash-pnl > .pnl-card:nth-child(2)', title: 'Услуги площадок', f: function (x) { return x.comm + x.logi + x.pen + x.other; } },
        { sel: '#dash-pnl > .pnl-card:nth-child(3)', title: null, f: function (x) { return x.tax + x.cost; } },
        { sel: '#dash-pnl > .pnl-card:nth-child(4)', title: null, f: function (x) { return x.profit; }, profit: true },
        { sel: '#pnl-mini > .pnl-mini:nth-child(3)', title: null, f: function (x) { return x.logi; } },
        { sel: '#pnl-mini > .pnl-mini:nth-child(4)', title: null, f: function (x) { return x.ad; } }
    ];

    function $(s) { return doc.querySelector(s); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return root.NrFin ? root.NrFin.nf(n) : String(Math.round(n)); }
    function pcWide() { return !!(root.matchMedia && root.matchMedia('(min-width: 769px)').matches); }
    function mode() { return root.NrMp && root.NrMp.get ? root.NrMp.get() : 'wb'; }
    function bothOn() { var a = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true }; return a.wb !== false && a.ozon !== false; }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } } // eslint-disable-line no-undef
    function viewer() { return !!(root.NrViewer && root.NrViewer.on); }
    function cacheKey(c, f, t) { return 'nr_finpc_v1_' + c + '_' + f + '_' + t; }
    function readCache(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function writeCache(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }

    function rowsHtml(a, b, sk) {
        return '<div class="pnl-rows' + (sk ? ' nrfp-sk' : '') + '"><div class="pnl-row"><span class="pnl-dot" style="background:var(--wb,#8b3dff)"></span><span class="pnl-lbl">Wildberries</span><b>' + a + '</b></div><div class="pnl-row"><span class="pnl-dot" style="background:var(--oz,#005bff)"></span><span class="pnl-lbl">Ozon</span><b>' + b + '</b></div></div>';
    }
    function barHtml(pw) { return '<div class="pnl-bar"><i style="width:' + pw.toFixed(1) + '%;background:var(--wb,#8b3dff)"></i><i style="width:' + (100 - pw).toFixed(1) + '%;background:var(--oz,#005bff)"></i></div>'; }
    function blockHtml(c, d) {
        var a = c.f(d.wb), b = c.f(d.oz), t = a + b, abs = Math.abs(a) + Math.abs(b) || 1, pw = Math.max(0, Math.min(100, Math.abs(a) / abs * 100));
        var cls = c.profit ? (t < 0 ? ' is-neg' : '') : '';
        return '<div class="pnl-big' + cls + '">' + nf(t) + '</div>' + barHtml(pw) + rowsHtml(nf(a), nf(b), false);
    }
    function skelHtml() { return '<div class="pnl-big nrfp-sk">0 000 000</div>' + barHtml(50) + rowsHtml('000 000', '000 000', true); }
    function apply() {
        var want = pcWide() && mode() === 'all' && bothOn() && !viewer() && !S.noOz && !!$('#dash-pnl');
        CARDS.forEach(function (c) {
            var el = $(c.sel); if (!el) return;
            var host = el.querySelector(':scope > .nrfp');
            if (!want) {
                if (host) host.remove();
                if (el.hasAttribute('data-nrfp')) { el.removeAttribute('data-nrfp'); el.style.minHeight = ''; }
                return;
            }
            if (!el.hasAttribute('data-nrfp')) {
                el.style.minHeight = Math.round(el.getBoundingClientRect().height) + 'px'; // высота карточки до скрытия родных блоков
                el.setAttribute('data-nrfp', '1');
            }
            if (c.title) { var tt = el.querySelector('.pnl-title'); if (tt && tt.textContent !== c.title) tt.textContent = c.title; }
            if (!host) { host = doc.createElement('div'); host.className = 'nrfp'; el.appendChild(host); }
            var h = S.data ? blockHtml(c, S.data) : skelHtml();
            if (host.__h !== h) { host.innerHTML = h; host.__h = h; }
        });
        S.on = want;
    }

    async function refresh() {
        var c = cab(), r = range(), key = cacheKey(c, r[0], r[1]);
        if (S.key !== key) { S.key = key; S.noOz = false; S.data = readCache(key); }
        apply();
        if (!S.on || !c || !r[0] || !r[1] || !root.NrFin || !root.NrFin.load) return;
        var seq = ++S.seq;
        try {
            var d = await root.NrFin.load(c, r[0], r[1]);
            if (seq !== S.seq) return;
            if (!d || !d.hasOz) { S.data = null; S.noOz = true; apply(); return; }
            writeCache(key, d); S.data = d; apply();
        } catch (e) { if (root.console) console.warn('[nr-fin-pc]', e && e.message); }
    }
    function init() {
        if (!$('#dash-pnl')) return;
        ['nr-period', 'cabinet-changed', 'nr-mp-change'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(refresh, 0); }); });
        root.addEventListener('resize', function () { setTimeout(apply, 0); });
        setTimeout(refresh, 0); setTimeout(refresh, 1500);
    }
    root.NrFinPc = { refresh: refresh, apply: apply, _S: S };
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(window);
