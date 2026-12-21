/* Инструменты: одна вкладка с двумя разделами («А/Б тесты», «Агенты»), переключатель сверху как в «Аналитике»
   (владелец, 22 декабря 2026, «инструменты сделай 1 вкладку с 2 меню»). Страницы остаются прежними, добавляется только полоса. */
(function (root) {
    'use strict';
    var doc = root.document;
    var PAGES = [
        { tab: 'ab-testing', host: 'tab-ab-testing', title: 'А/Б тесты', svg: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>' },
        { tab: 'agents', host: 'tab-agents', alt: ['tab-akylai'], title: 'Агенты', staff: true, svg: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3.5 20c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5"/><path d="M16 5.4a3 3 0 0 1 0 6M17.5 14.6c2 .6 3.2 2.4 3.2 5.4"/>' },
    ];
    function isStaffNow() { try { return typeof root.isStaff !== 'undefined' ? !!root.isStaff : (typeof isStaff !== 'undefined' && !!isStaff); } catch (_) { return false; } }
    function barHtml(cur) {
        var staff = isStaffNow();
        return '<div class="an2-pill" role="tablist" aria-label="Инструменты">' + PAGES.filter(function (p) { return !p.staff || staff; }).map(function (p) {
            var on = p.tab === cur;
            return '<button type="button" class="an2-b' + (on ? ' on' : '') + '" role="tab" aria-selected="' + on + '" data-ntl="' + p.tab + '" title="' + p.title + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + p.svg + '</svg><span>' + p.title + '</span></button>';
        }).join('') + '</div>';
    }
    function ensure() {
        PAGES.forEach(function (p) {
            [p.host].concat(p.alt || []).forEach(function (id) {
                var h = doc.getElementById(id); if (!h) return;
                var bar = h.querySelector(':scope > .nr-tools-top');
                if (!bar) { bar = doc.createElement('div'); bar.className = 'nr-tools-top'; h.insertBefore(bar, h.firstChild); bar.addEventListener('click', function (e) { var b = e.target.closest('[data-ntl]'); if (b && !b.classList.contains('on') && typeof root.showTab === 'function') root.showTab(b.getAttribute('data-ntl'), null); }); }
                var html = barHtml(p.tab); if (bar.getAttribute('data-h') !== html) { bar.setAttribute('data-h', html); bar.innerHTML = html; }
            });
        });
    }
    function init() {
        ensure();
        if (root.MutationObserver) {
            var t = 0, mo = new root.MutationObserver(function () { if (t) return; t = setTimeout(function () { t = 0; ensure(); }, 120); });
            PAGES.forEach(function (p) { var h = doc.getElementById(p.host); if (h) mo.observe(h, { childList: true, attributes: true, attributeFilter: ['class'] }); });
        }
        setTimeout(ensure, 1500);
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
    root.NrTools = { ensure: ensure, _html: barHtml };
})(typeof window !== 'undefined' ? window : globalThis);
