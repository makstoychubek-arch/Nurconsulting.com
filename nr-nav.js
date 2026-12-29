/* Плавная «шторка» при смене площадки и вкладки в РНП (владелец, 2 декабря 2026): поверх вкладки быстро проявляется заливка цвета страницы,
   под ней нарисовываются новые цифры и подгружаются фото, потом шторка мягко уходит. Люди не видят пустой каркас и появление фото.
   Это не View Transitions: те замораживают отрисовку, и страница под ними не успевает дорисоваться. Предел 2,5 с, шторка уходит всегда. */
(function (root) {
    'use strict';
    var doc = root.document;
    function reduced() { try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; } }
    function waitFor(cond, cap) {
        return new Promise(function (res) {
            var t0 = Date.now();
            (function poll() { var ok = false; try { ok = !!cond(); } catch (_) { ok = true; } if (ok || Date.now() - t0 > cap) return res(); setTimeout(poll, 40); })();
        });
    }
    function imagesReady(scope, cap) {
        return waitFor(function () {
            var vh = root.innerHeight || 800;
            return ![].slice.call(doc.querySelectorAll(scope + ' img')).some(function (i) {
                if (i.complete) return false;
                var r = i.getBoundingClientRect();
                return r.bottom > 0 && r.top < vh && r.width > 0;
            });
        }, cap);
    }
    var veil = null;
    function run(update, opts) {
        opts = opts || {};
        var host = doc.querySelector(opts.scope || '#tab-rnp');
        if (!host || reduced() || doc.hidden || veil) return Promise.resolve(update());
        var r = host.getBoundingClientRect();
        if (r.width < 50 || r.height < 50) return Promise.resolve(update());
        var v = doc.createElement('div'); veil = v;
        v.id = 'nr-curtain';
        v.style.cssText = 'position:fixed;z-index:45;left:' + Math.round(r.left) + 'px;top:' + Math.round(r.top) + 'px;width:' + Math.round(r.width) + 'px;height:' + Math.round(r.height) + 'px;background:var(--surface-solid,var(--bg,#fff));opacity:0;transition:opacity .16s ease;pointer-events:all;border-radius:inherit';
        // Посередине шторки логотип NR, чтобы не было пустого серого экрана (владелец, 3 декабря 2026).
        if (!doc.getElementById('nr-curtain-css')) { var cs = doc.createElement('style'); cs.id = 'nr-curtain-css'; cs.textContent = '@keyframes nrcp{0%,100%{opacity:.35;transform:scale(.94)}50%{opacity:.95;transform:scale(1)}}#nr-curtain{display:grid;place-items:center}#nr-curtain img{width:64px;height:64px;animation:nrcp 1.1s ease-in-out infinite;pointer-events:none}'; doc.head.appendChild(cs); }
        var lg = doc.createElement('img'); lg.src = '/icons/logo-nr.svg'; lg.alt = ''; lg.width = 64; lg.height = 64; v.appendChild(lg);
        doc.body.appendChild(v);
        void v.offsetWidth;
        v.style.opacity = '1';
        var done = false;
        function leave() {
            if (done) return; done = true;
            v.style.transition = 'opacity .34s ease'; v.style.opacity = '0';
            setTimeout(function () { try { v.remove(); } catch (_) {} if (veil === v) veil = null; }, 420);
        }
        var hard = setTimeout(leave, 2500);
        return new Promise(function (res) { setTimeout(res, 170); })
            .then(function () { return update(); })
            .then(function () { return opts.ready ? opts.ready() : null; })
            .then(function () { return imagesReady(opts.scope || '#tab-rnp', opts.cap || 1200); })
            .catch(function () {})
            .then(function () { clearTimeout(hard); leave(); });
    }
    root.NrCurtain = { run: run, waitFor: waitFor };
})(window);
/* Меню с подразделами: у «Продвижения», «Логистики» и «Аналитики» выезжает панель подразделов (как у «Инструментов»),
 * а над заголовком страницы появляется цепочка «Раздел › Подраздел» с возвратом. Подпись под логотипом.
 * Панели строятся здесь до инициализации боковых панелей в dashboard.html, чтобы работали их наведение, булавка и закрытие. */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc) return;

    var SVG = '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">';
    var ICO = {
        camp: '<path d="M4 10v4a1 1 0 0 0 1 1h2.5l7 4.5V5.5L7.5 10H5a1 1 0 0 0-1 0z"/><path d="M18.5 9.5a4 4 0 0 1 0 5"/>',
        give: '<rect x="3.5" y="9" width="17" height="11" rx="2"/><path d="M12 9v11M3.5 13h17M12 9c-2-4-6-3-5 0M12 9c2-4 6-3 5 0"/>',
        cont: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.7"/><path d="M4 17l5-4.5 3.5 3 3-2.5L20 17"/>',
        box: '<path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2L12 3z"/><path d="M4.3 7.4L12 11.5l7.7-4.1M12 11.5V21"/>',
        frz: '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/>',
        fbs: '<rect x="3.5" y="7" width="17" height="12" rx="2"/><path d="M8 7V5h8v2"/>',
        ship: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/>',
        srch: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
        cmp: '<path d="M12 4v16M6 8h12M5 8l-2 5h4zM19 8l-2 5h4z"/>',
        rev: '<path d="M4 5h16v11H9l-5 4z"/>',
        tbl: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M9.5 10v9.5"/>',
        calc: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8.5 8h7M8.5 12h2M13.5 12h2M8.5 16h2M13.5 16h2"/>',
        fine: '<path d="M12 4.5L21 19.5H3z"/><path d="M12 10v4.5M12 17h.01"/>',
        price: '<path d="M4 12.5V5h7.5l8.5 8.5-7.5 7.5L4 12.5z"/><circle cx="8.5" cy="9" r="1.3"/>'
    };
    // tab: вкладка сайта; el: кнопка/вкладка подраздела, на которую нажимаем; on: как узнать, что подраздел сейчас открыт
    var SECTIONS = {
        advertising: {
            fly: 'fly-promo', title: 'Продвижение', staffOnly: false,
            items: [
                { id: 'ads', label: 'Кампании', ico: 'camp', sel: '#nr-ads-tabs [data-av="ads"]', on: '#nr-ads-tabs [data-av="ads"].is-on', dflt: true },
                { id: 'promo', label: 'Акции', ico: 'price', sel: '#nr-ads-tabs [data-av="promo"]', on: '#nr-ads-tabs [data-av="promo"].is-on', staff: true },
                { id: 'give', label: 'Раздачи', ico: 'give', sel: '#nr-ads-tabs [data-av="give"]', on: '#nr-ads-tabs [data-av="give"].is-on', staff: true },
                { id: 'content', label: 'Контент', ico: 'cont', badge: 'BETA', sel: '#nr-ads-tabs [data-av="content"]', on: '#nr-ads-tabs [data-av="content"].is-on', staff: true }
            ]
        },
        'goods-groups': {
            fly: 'fly-logi', title: 'Логистика',
            items: [
                { id: 'tasks', label: 'Задачи', ico: 'calc', sel: '.nrp-b[data-nrp="goods-groups:tasks"]', on: '#gg-view-tasks:not([hidden])', staff: true, dflt: true },
                { id: 'exp', label: 'Расходы', ico: 'price', sel: '.nrp-b[data-nrp="goods-groups:exp"]', on: '#gg-view-exp:not([hidden])', staff: true },
                { id: 'fines', label: 'Штрафы', ico: 'fine', page: 'phone-fines', always: true }
            ]
        },
        rnp: {
            fly: 'fly-rnp', title: 'РНП',
            items: [
                { id: 'unit', label: 'Юнит-экономика', ico: 'calc', hidden: true, crumb: 'Товары', go: 'unit', sel: '#rnp-views [data-rv="unit"]', on: '#rnp-views [data-rv="unit"].is-on' },
                { id: 'prices', label: 'Товары', ico: 'price', sel: '#rnp-views [data-rv="prices"]', on: '#rnp-views [data-rv="prices"].is-on, #rnp-views [data-rv="unit"].is-on, #rnp-views [data-rv="orders"].is-on, #rnp-views [data-rv="gtin"].is-on, #rnp-views [data-rv="seasons"].is-on, #rnp-views [data-rv="launch"].is-on, #rnp-views [data-rv="top"].is-on' },
                { id: 'seasons', label: 'Сезоны', ico: 'tbl', hidden: true, crumb: 'Товары', go: 'prices', sel: '#rnp-views [data-rv="seasons"]', on: '#rnp-views [data-rv="seasons"].is-on' },
                { id: 'launch', label: 'План запусков', ico: 'tbl', hidden: true, crumb: 'Товары', go: 'prices', sel: '#rnp-views [data-rv="launch"]', on: '#rnp-views [data-rv="launch"].is-on' },
                { id: 'top', label: 'Топ-50', ico: 'tbl', hidden: true, crumb: 'Товары', go: 'prices', sel: '#rnp-views [data-rv="top"]', on: '#rnp-views [data-rv="top"].is-on' },
                { id: 'orders', label: 'Заказ на производство', ico: 'tbl', hidden: true, crumb: 'Товары', go: 'prices', sel: '#rnp-views [data-rv="orders"]', on: '#rnp-views [data-rv="orders"].is-on' },
                { id: 'gtin', label: 'Маркировка', ico: 'tbl', hidden: true, crumb: 'Товары', go: 'prices', sel: '#rnp-views [data-rv="gtin"]', on: '#rnp-views [data-rv="gtin"].is-on' },
                { id: 'planning', label: 'Планирование', ico: 'calc', act: 'openPlanning', always: true },
                { id: 'rnp', label: 'РНП', ico: 'tbl', sel: '#rnp-views [data-rv="rnp"]', on: '#rnp-views [data-rv="rnp"].is-on', dflt: true },
                { id: 'planfact', label: 'План/факт', ico: 'tbl', act: 'openPlanFact', always: true },
                { id: 'finrep', label: 'Финансовый отчёт', ico: 'tbl', act: 'openFinRep', always: true, staff: true }
            ]
        },
        analytics: {
            fly: 'fly-analytics', title: 'Аналитика', staffOnly: true,
            items: [
                { id: 'abc', label: 'ABC', ico: 'tbl', sel: '#an2-tabs [data-an="abc"]', on: '#an2-tabs [data-an="abc"].on', dflt: true },
                { id: 'season', label: 'Сезонность', ico: 'calc', sel: '#an2-tabs [data-an="season"]', on: '#an2-tabs [data-an="season"].on' },
                { id: 'price', label: 'Цены', ico: 'price', sel: '#an2-tabs [data-an="price"]', on: '#an2-tabs [data-an="price"].on' }
            ]
        }
    };

    function isStaffUser() { try { return typeof isStaff !== 'undefined' && !!isStaff; } catch (e) { return false; } }
    function currentUserKnown() { try { return typeof hasUserCabinets !== 'undefined' && !!hasUserCabinets; } catch (e) { return false; } }
    function curTab() { try { return typeof getCurrentActiveTab === 'function' ? getCurrentActiveTab() : ''; } catch (e) { return ''; } }
    function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

    // шторка телефона: пункты РНП открывают страницы План/факт и Планирование
    root.nrOpenRnp = function (id) {
        try { if (typeof root.closeBetaSheet === 'function') root.closeBetaSheet(); else if (typeof root.closeMobileMenu === 'function') root.closeMobileMenu(); } catch (e) { /* шторка уже закрыта */ }
        var go = function () { if (root.NrNav) root.NrNav.go('rnp', id); };
        if (curTab() !== 'rnp') root.showTab('rnp');
        go(); setTimeout(go, 700);
    };

    function buildFlyouts() {
        var app = doc.getElementById('sidebar-app');
        if (!app) return;
        Object.keys(SECTIONS).forEach(function (tab) {
            var s = SECTIONS[tab];
            if (doc.getElementById(s.fly)) return;
            var f = doc.createElement('div');
            f.className = 'sidebar-flyout'; f.id = s.fly; f.setAttribute('data-group', tab);
            f.innerHTML = '<div class="flyout-header"><span class="flyout-title">' + esc(s.title) + '</span></div><div class="flyout-body">' +
                s.items.filter(function (it) { return !it.hidden; }).map(function (it) {
                    return '<div class="nav-item" role="button" tabindex="0" data-nrn="' + tab + ':' + it.id + '"' + (it.staff ? ' data-nrn-staff="1"' : '') + '>' +
                        SVG + ICO[it.ico] + '</svg><span class="nav-item-label">' + esc(it.label) + '</span>' + (it.badge ? '<span class="nav-beta-badge">' + it.badge + '</span>' : '') + '</div>';
                }).join('') + '</div>';
            var after = doc.getElementById('fly-tools') || doc.getElementById('fly-beta');
            if (after && after.parentNode === app) app.insertBefore(f, after); else app.appendChild(f);
            var btn = doc.querySelector('.rail-btn[data-tab="' + tab + '"]');
            // РНП на ПК: списка при наведении нет, все виды в переключателе страницы; панель остаётся для меню телефона
            if (btn && !(tab === 'rnp' && root.matchMedia && root.matchMedia('(min-width: 769px)').matches)) btn.setAttribute('data-flyout', s.fly);
        });
    }

    /** Поиск внутри блока по его id: таблица РНП это десятки тысяч элементов, всю страницу на каждый пункт меню не перебираем */
    function q1(sel) {
        var list = String(sel || '').split(','), i, m, h, r;
        for (i = 0; i < list.length; i++) {
            m = /^\s*#([\w-]+)\s+(.+)$/.exec(list[i]);
            if (m) { h = doc.getElementById(m[1]); r = h && h.querySelector(m[2]); } else r = doc.querySelector(list[i]);
            if (r) return r;
        }
        return null;
    }

    // Какой подраздел открыт сейчас в разделе tab (его id) или '' если не определить.
    function currentItem(tab) {
        var s = SECTIONS[tab]; if (!s) return '';
        for (var i = 0; i < s.items.length; i++) if (s.items[i].on && q1(s.items[i].on)) return s.items[i].id;
        return '';
    }
    // Короткая карточка стоит на высоте своей кнопки (на телефоне панель устроена иначе и не двигается).
    function placeFly(btn) {
        try {
            if (!root.matchMedia || !root.matchMedia('(min-width: 769px)').matches) return;
            var fly = doc.getElementById(btn.getAttribute('data-flyout'));
            if (!fly || !fly.offsetParent) return;
            if (doc.documentElement.getAttribute('data-design') === 'glass') { // меню сверху: список подразделов под своей кнопкой
                var op = fly.offsetParent.getBoundingClientRect(), br = btn.getBoundingClientRect();
                fly.style.top = Math.round(br.bottom - op.top + 6) + 'px'; fly.style.left = Math.max(0, Math.round(br.left - op.left)) + 'px'; return;
            }
            fly.style.left = '';
            fly.style.top = Math.max(0, Math.round(btn.getBoundingClientRect().top - fly.offsetParent.getBoundingClientRect().top - 6)) + 'px';
        } catch (_) {}
    }
    // Телефон: список подразделов под кнопкой раздела (копия пунктов панели, панель на телефоне скрыта).
    function accFor(btn) {
        var fly = doc.getElementById(btn.getAttribute('data-flyout'));
        if (!fly) return null;
        var id = 'nr-acc-' + fly.id, a = doc.getElementById(id);
        if (!a) {
            a = doc.createElement('div'); a.className = 'nr-acc'; a.id = id;
            var inner = doc.createElement('div');
            Array.prototype.forEach.call(fly.querySelectorAll('.flyout-body > .nav-item'), function (n) {
                var c = n.cloneNode(true);
                Array.prototype.forEach.call(c.querySelectorAll('svg'), function (v) { v.remove(); });
                inner.appendChild(c);
            });
            a.appendChild(inner);
            btn.insertAdjacentElement('afterend', a);
            void a.offsetHeight; // без этого при первом раскрытии браузер не видит исходного состояния и анимации нет
        }
        var src = fly.querySelectorAll('.flyout-body > .nav-item'), dst = a.querySelectorAll('.nav-item');
        Array.prototype.forEach.call(dst, function (d, i) {
            d.classList.toggle('active', !!(src[i] && src[i].classList.contains('active')));
            // «Раздачи» и «Контент» только для команды; полоска на странице создаётся позже, поэтому смотрим на статус, а не на неё
            d.style.display = d.hasAttribute('data-nrn-staff') && !isStaffUser() ? 'none' : '';
        });
        return a;
    }
    function go(tab, id) {
        var s = SECTIONS[tab]; if (!s) return;
        var it = s.items.filter(function (x) { return x.id === id; })[0]; if (!it) return;
        if (it.page) { root.showTab(it.page); refresh(); return; }   // своя вкладка сайта
        if (it.act && curTab() === tab + '-' + id) { refresh(); return; }   // страница уже открыта: повторный вызов из меню телефона её не перерисовывает
        if (!it.act) { try { localStorage.setItem('nr_sub_' + tab, id); } catch (_) { /* без памяти */ } }
        try { if (tab === 'advertising' && root._advView === 'detail' && typeof headerGoBack === 'function') headerGoBack(); } catch (e) {}
        var already = curTab() === tab;
        // РНП помнит прошлый вид («Товары» / «Юнит-экономика»): открываем нужный вид ДО показа вкладки, иначе на долю секунды мелькает прошлый
        if (!already && tab === 'rnp' && root.NrRnpPrices && typeof root.NrRnpPrices.setView === 'function') {
            try { root.NrRnpPrices.setView(id === 'prices' || id === 'unit' ? id : 'rnp'); } catch (e) { /* откроется как обычно */ }
        }
        // Нужный подраздел включаем ДО показа вкладки: иначе на долю секунды мелькает прошлый (Раздачи вместо Кампаний, FBS вместо Остатков и т. д.)
        var applyItem = function () {
            if (tab === 'advertising' && root.NrGoodsUi && root.NrGoodsUi.openAdsView) { try { root.NrGoodsUi.openAdsView(id); return true; } catch (e) { return false; } }
            if (tab === 'goods-groups') { if (typeof root.setGoodsView !== 'function') return false; root.setGoodsView(id); return true; }
            var el = q1(it.sel); if (el) { el.click(); return true; }
            return false;
        };
        var pre = false;
        if (!already && !it.act && tab !== 'rnp') { try { pre = applyItem(); } catch (e) { pre = false; } }
        if (!already && typeof root.showTab === 'function') root.showTab(tab, null);
        var press = function () {
            if (it.act) { try { if (root.RNP && typeof root.RNP[it.act] === 'function') root.RNP[it.act](); } catch (e) { /* окно не открылось */ } refresh(); return; }
            applyItem();
            refresh();
        };
        if (already) press(); else if (pre) { refresh(); setTimeout(function () { if (!currentItem(tab) || currentItem(tab) !== id) press(); else refresh(); }, 80); } else setTimeout(press, 60);
        if (root.closeSidebarMenus) root.closeSidebarMenus(false);
    }

    var crumbs = null;
    function ensureCrumbs() {
        if (crumbs && crumbs.isConnected) return crumbs;
        var host = doc.querySelector('.header-page-title'); if (!host) return null;
        crumbs = doc.createElement('div'); crumbs.className = 'nr-crumbs'; crumbs.setAttribute('aria-label', 'Где вы');
        host.insertBefore(crumbs, host.firstChild);
        return crumbs;
    }

    // Подраздел помним: после обновления страницы человек остаётся там, где был (например, Аналитика → Сравнение контента), а не в первом подразделе.
    var restored = {};
    function memKey(tab) { return 'nr_sub_' + tab; }
    function remember(e) {
        if (!e.isTrusted || !e.target || !e.target.closest) return;
        Object.keys(SECTIONS).forEach(function (t) {
            SECTIONS[t].items.forEach(function (it) {
                var sel = it.sel ? it.sel.split(',')[0] : '';
                try { if (sel && e.target.closest(sel)) localStorage.setItem(memKey(t), it.id); } catch (_) { /* без памяти */ }
            });
        });
    }
    doc.addEventListener('click', remember, true);
    function restore(tab) {
        var s = SECTIONS[tab]; if (!s || restored[tab]) return;
        var present = s.items.some(function (it) { return it.sel && q1(it.sel); });
        if (!present) return;           // подразделы ещё не нарисованы: попробуем на следующем проходе
        restored[tab] = true;
        var id = ''; try { id = localStorage.getItem(memKey(tab)) || ''; } catch (_) { /* без памяти */ }
        var it = s.items.filter(function (x) { return x.id === id; })[0];
        if (!it || !it.sel || q1(it.on)) return;
        var el = q1(it.sel);
        if (el && typeof el.click === 'function') el.click();
    }
    // Единые вкладки-таблетки на страницах (разметка в dashboard.html): нажатие открывает подраздел, у выбранного подпись.
    doc.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.nrp-b[data-nrp]') : null; if (!b) return;
        var p = b.getAttribute('data-nrp').split(':');
        Array.prototype.forEach.call(b.parentNode.children, function (x) { x.classList.toggle('on', x === b); }); // отклик сразу
        go(p[0], p[1]);
    });
    function syncBars(tab, staff) {
        var h = doc.documentElement;
        h.classList.toggle('nr-staff', !!staff);
        try { localStorage.setItem('nr_staff_flag', staff ? '1' : '0'); } catch (_) { /* без памяти */ }
        // Гость с ограниченным доступом не видит значков закрытых ему страниц
        var v = root.NrViewer && root.NrViewer.on ? root.NrViewer : null;
        Array.prototype.forEach.call(doc.querySelectorAll('.nrp-b[data-t]'), function (b) { b.hidden = !!v && !v.allows(b.getAttribute('data-t')); });
        Array.prototype.forEach.call(doc.querySelectorAll('.nrp-bar[data-nrp-bar]'), function (bar) {
            var t = bar.getAttribute('data-nrp-bar');
            if (tab !== t) return;
            var cur = currentItem(t) || (SECTIONS[t].items.filter(function (x) { return x.dflt; })[0] || {}).id;
            Array.prototype.forEach.call(bar.querySelectorAll('.nrp-b'), function (b) {
                var on = b.getAttribute('data-nrp') === t + ':' + cur;
                b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
            });
        });
    }
    // «Товары» отдельный пункт меню: это виды цен, заказа на производство, GTIN и сезонов внутри вкладки РНП
    var GOODS = { prices: 1, unit: 1, orders: 1, gtin: 1, seasons: 1, launch: 1, top: 1 };
    function syncGoods(tab) {
        var g = doc.querySelector('.rail-btn[data-go="goods"]'), r = doc.querySelector('.rail-btn[data-tab="rnp"]:not([data-go])');
        if (!g || !r) return;
        var on = tab === 'rnp' && !!GOODS[currentItem('rnp')];
        g.classList.toggle('active', on);
        if (tab === 'rnp') r.classList.toggle('active', !on);
    }
    // «Финансовый отчёт» и расходы в РНП пока видит только команда: класс nr-fr на <html>, помнится, чтобы значок стоял с первого кадра
    function staffFlag(on) { doc.documentElement.classList.toggle('nr-fr', on); try { if (on) localStorage.setItem('nr_fr_on', '1'); else localStorage.removeItem('nr_fr_on'); } catch (_) { /* без памяти */ } }
    try { if (localStorage.getItem('nr_fr_on')) doc.documentElement.classList.add('nr-fr'); } catch (_) { /* без памяти */ }
    function refresh() {
        var tab = curTab(), staff = isStaffUser();
        if (staff !== doc.documentElement.classList.contains('nr-fr') && (staff || currentUserKnown())) staffFlag(staff);
        restore(tab);
        syncBars(tab, staff);
        syncGoods(tab);
        // подсветка пунктов в панелях и скрытие лишних
        Object.keys(SECTIONS).forEach(function (t) {
            var s = SECTIONS[t], f = doc.getElementById(s.fly); if (!f) return;
            var cur = currentItem(t), shown = 0;
            Array.prototype.forEach.call(f.querySelectorAll('[data-nrn]'), function (n) {
                var id = n.getAttribute('data-nrn').split(':')[1];
                var it = s.items.filter(function (x) { return x.id === id; })[0];
                var show = (!it.staff || staff) && (it.dflt || it.always || !!doc.querySelector(it.sel.split(' ')[0]));
                n.style.display = show ? '' : 'none'; if (show) shown++;
                n.classList.toggle('active', tab === t && cur === id);
            });
            f.classList.toggle('nr-one', shown < 2);
        });
        // цепочка и заголовок
        var el = ensureCrumbs(); if (!el) return;
        if (held && tab !== 'advertising') held = '';
        syncTitle();
        var s = SECTIONS[tab], label = '', secTitle = '', go1 = '';
        if (s && !(tab === 'advertising' && root._advView === 'detail')) {
            var cur = currentItem(tab) || (s.items.filter(function (x) { return x.dflt; })[0] || {}).id;
            var it = s.items.filter(function (x) { return x.id === cur; })[0];
            if (it) { label = (tab === 'rnp' && it.id === 'rnp') ? '' : (it.id === 'prices' ? 'Товары' : it.crumb || it.label); secTitle = it.crumb || s.title; go1 = it.go || (s.items.filter(function (x) { return x.dflt; })[0] || it).id; }
        } else if (FIXED_T[tab] && !/^rnp/.test(tab)) { secTitle = FIXED_T[tab][0]; label = FIXED_T[tab][1]; go1 = tab === 'tariffs' ? '*settings' : ''; }
        if (!label) {
            el.innerHTML = ''; el.classList.remove('on'); return;
        }
        el.classList.add('on');
        el.innerHTML = '<button type="button" class="nr-crumb" data-nrc="' + (go1 ? (go1.charAt(0) === '*' ? go1 : tab + ':' + go1) : '') + '">' + esc(secTitle) + '</button><span class="nr-crumb-sep">›</span><span class="nr-crumb-cur">' + esc(label) + '</span>';
    }
    // Название страницы = «Раздел – Подраздел» (владелец, 22 декабря 2026): часть после тире меняется вместе с выбранным значком на всех вкладках.
    var GOODS_T = { prices: 'Цены', unit: 'Юнит-экономика', orders: 'Заказ на производство', gtin: 'Маркировка', seasons: 'Сезоны', launch: 'План запусков', top: 'Топ-50' };
    var FIXED_T = { 'rnp-settings': ['РНП', 'Настройки'], 'rnp-planfact': ['РНП', 'План/факт'], 'rnp-planning': ['РНП', 'Планирование'], 'rnp-finrep': ['РНП', 'Финансовый отчёт'],
        'ab-testing': ['Инструменты', 'А/Б тесты'], 'phone-reviews': ['Инструменты', 'Отзывы'], 'phone-fines': ['Логистика', 'Штрафы'], agents: ['Инструменты', 'Агенты'], akylai: ['Инструменты', 'Агенты'], tariffs: ['Настройки', 'Тарифы'] };
    function titleMem() { try { return JSON.parse(localStorage.getItem('nr_ttl_v1') || '{}') || {}; } catch (_) { return {}; } }
    function compose(tab) {
        if (FIXED_T[tab]) return FIXED_T[tab].join(' – ');
        if (tab === 'settings') { var g = doc.querySelector('#settings-groups .nr-gt-g.on'); return g ? 'Настройки – ' + g.textContent.trim() : (titleMem().settings || ''); }
        var s = SECTIONS[tab]; if (!s) return '';
        if (tab === 'advertising' && root._advView === 'detail') return s.title + ' – Кампания';
        var id = currentItem(tab) || (s.items.filter(function (x) { return x.dflt; })[0] || {}).id;
        if (tab === 'rnp') {
            var rv = doc.documentElement.getAttribute('data-nr-rv') || (GOODS_T[id] ? id : '');   // вид «Товаров» ставит rnp-prices.js сразу при нажатии
            if (GOODS_T[rv]) return 'Товары – ' + GOODS_T[rv];
            var pill = doc.querySelector('#rnp-sheet-tabs .rnp-vpill'), on = pill && pill.querySelector('.rnp-sheet-tab.active'), was = titleMem().rnp || '';
            if (!pill) return was.indexOf('РНП') === 0 ? was : 'РНП – Общий';       // таблица ещё грузится: прошлый вид
            return 'РНП – ' + (!on ? 'Артикул' : on.classList.contains('rnp-tab-byart') ? 'По артикулам' : on.textContent.trim());   // не из title: подсказка сайта забирает этот атрибут
        }
        var it = s.items.filter(function (x) { return x.id === id; })[0];
        return it ? s.title + ' – ' + it.label : '';
    }
    var ttlT = 0;
    function syncTitle() {
        var t = doc.getElementById('page-title'); if (!t) return;
        var tab = curTab(); desired = compose(tab);
        doc.documentElement.classList.toggle('nr-no-period', tab === 'advertising' && /^(promo|give)$/.test(currentItem(tab) || ''));   // «Акции» и «Раздачи» от периода не зависят
        if (desired) { var m = titleMem(); if (m[tab] !== desired) { m[tab] = desired; try { localStorage.setItem('nr_ttl_v1', JSON.stringify(m)); } catch (_) { /* без памяти */ } } }
        var w = held || desired || t.textContent;
        if (t.textContent !== w) t.textContent = w;
        var z = w.length > 24 ? 'l' : w.length > 14 ? 'm' : ''; if ((t.getAttribute('data-len') || '') !== z) t.setAttribute('data-len', z); // телефон: длинное название мельче
        watchTitle(t);
    }
    doc.addEventListener('click', function (e) {
        // значок: сразу; остальное (плитка сезона, фото, кампания) тоже может сменить подраздел
        if (e.target && e.target.closest && e.target.closest('.nrp-pill, .an2-pill, #rnp-sheet-tabs, #settings-groups')) setTimeout(syncTitle, 0);
        clearTimeout(ttlT); ttlT = setTimeout(syncTitle, 150);
    });
    // Другие части сайта тоже пишут заголовок страницы: возвращаем подраздел сразу, без мигания.
    var desired = '', mo = null, watched = null, held = '';
    function watchTitle(title) {
        if (!title || watched === title || !root.MutationObserver) return;
        watched = title;
        mo = new MutationObserver(function () { syncTitle(); mo.takeRecords(); });
        mo.observe(title, { childList: true, characterData: true, subtree: true });
    }

    // Состояния страницы (календарь, список кабинетов, окна, раздел) выставляются классами на <html>.
    // Раньше стили ждали их через html:has(...): браузер перепроверял весь документ на каждое изменение страницы
    // (до 0,5 с пересчёта стилей при открытии «Продвижения» на слабом телефоне).
    function initFlags() {
        var h = doc.documentElement; if (!h.id) h.id = 'nr-root';
        // живые коллекции по классу: браузер ведёт их сам, обращение почти бесплатно (querySelector по всему дереву на каждом кадре был заметен)
        var cOpen = doc.getElementsByClassName('open'), rowOpen = doc.getElementsByClassName('adp2-row open'), isOpen = doc.getElementsByClassName('is-open');
        var OPEN_IS = ['rnp-settings-overlay', 'rnp-plan-fact-overlay', 'rnp-photo-lightbox'], MODALS = ['add-cabinet-modal', 'autobidder-modal', 'supply-detail-modal'];
        function put(c, on) { if (h.classList.contains(c) !== on) h.classList.toggle(c, on); }
        function has(id, cls) { var e = doc.getElementById(id); return !!e && e.classList.contains(cls); }
        function anyCab() { for (var i = 0; i < cOpen.length; i++) if (cOpen[i].classList.contains('cabinet-picker')) return true; return false; }
        function anyMp() { for (var i = 0; i < cOpen.length; i++) if (cOpen[i].classList.contains('nr-mp')) return true; return false; }
        function anyOverlay() {
            for (var i = 0; i < isOpen.length; i++) { var e = isOpen[i]; if (e.id === 'premium-modal') return true; for (var j = 0; j < OPEN_IS.length; j++) if (e.classList.contains(OPEN_IS[j])) return true; }
            for (var k = 0; k < MODALS.length; k++) { var m = doc.getElementById(MODALS[k]); if (m && !m.classList.contains('hidden')) return true; }
            return false;
        }
        function sync() {
            var dp = doc.getElementById('date-picker'), pu = doc.getElementById('adv-pulse');
            put('nr-f-dp', !!dp && !dp.classList.contains('hidden'));
            put('nr-f-cab', anyCab());
            // Пока страница открыта «из памяти» (data-nr-early), флаги раздела ведёт ранний скрипт: иначе при обновлении они мигали (раздел → дашборд → раздел) и содержимое прыгало
            var early = doc.documentElement.getAttribute('data-nr-early');
            // Открытая вкладка атрибутом на <html>: стили вида «если открыт дашборд» больше не перебирают всю страницу
            var act = doc.getElementsByClassName('tab-content active')[0], cur = early || (act && act.id ? act.id.replace('tab-', '') : 'dashboard');
            if (h.getAttribute('data-nr-tab') !== cur) h.setAttribute('data-nr-tab', cur);
            put('nr-f-mp', anyMp());
            put('nr-f-adv', early ? early === 'advertising' : has('tab-advertising', 'active'));
            put('nr-f-gear', has('adv-view-ads', 'ads-gear-open'));
            put('nr-f-row', rowOpen.length > 0);
            put('nr-f-dash', early ? early === 'dashboard' : has('tab-dashboard', 'active'));
            put('nr-f-pulse', !!pu && pu.childElementCount > 0);
            put('nr-f-drawer', has('sidebar-app', 'mobile-open'));
            put('nr-f-ov', anyOverlay());
        }
        var raf = 0;
        function later() { if (raf) return; raf = (root.requestAnimationFrame || root.setTimeout)(function () { raf = 0; sync(); }); }
        sync();
        if (!root.MutationObserver) return;
        new MutationObserver(later).observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
        new MutationObserver(later).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-nr-early'] });
        function watchPulse() { var pu = doc.getElementById('adv-pulse'); if (pu) { new MutationObserver(later).observe(pu, { childList: true }); return true; } return false; }
        if (!watchPulse()) setTimeout(watchPulse, 1500);
        root.NrFlags = { sync: sync };
        // Мышь над меню: раскрытое меню поднимаем над шапкой (раньше .dashboard-app-shell:has(.sidebar-app:hover), пересчёт на каждое движение мыши)
        var app = doc.getElementById('sidebar-app');
        if (app) { app.addEventListener('mouseenter', function () { put('nr-f-railh', true); }); app.addEventListener('mouseleave', function () { put('nr-f-railh', false); }); }
    }
    function boot() {
        buildFlyouts();
        initFlags();
        // Страница не должна уезжать вбок (фокус, выделение мышью, прокрутка к элементу): возвращаем на место.
        doc.addEventListener('scroll', function (e) {
            var t = e.target;
            if (t && t !== doc && t.scrollLeft && t.matches && t.matches('.dashboard-app-shell, .main-rail, .main-content, .tab-content, .rnp-workspace')) t.scrollLeft = 0;
            else if ((t === doc || t === doc.documentElement) && root.scrollX) root.scrollTo(0, root.scrollY);
        }, true);
        // Подпись у кнопок меню уже видна, всплывающий ярлык браузера дублирует её.
        doc.querySelectorAll('#sidebar-app .rail-btn[title]').forEach(function (b) { b.removeAttribute('title'); });
        doc.addEventListener('click', function (e) {
            var n = e.target.closest && e.target.closest('[data-nrn]');
            if (n) { var p = n.getAttribute('data-nrn').split(':'); go(p[0], p[1]); return; }
            var c = e.target.closest && e.target.closest('[data-nrc]');
            if (c && c.getAttribute('data-nrc')) {
                var v = c.getAttribute('data-nrc');
                if (v.charAt(0) === '*') { if (root.showTab) root.showTab(v.slice(1), null); return; }
                var q = v.split(':'); go(q[0], q[1]); return;
            }
            setTimeout(refresh, 80);
        });
        doc.addEventListener('click', function (e) {
            var rb = e.target.closest && e.target.closest('.rail-btn[data-tab="rnp"]');
            if (!rb) return;
            if (rb.hasAttribute('data-go')) go('rnp', 'prices');
            else if (GOODS[currentItem('rnp')]) go('rnp', 'rnp');
        });
        // Телефон: подразделы раскрываются прямо под кнопкой раздела (по одному за раз), пункты ниже плавно сдвигаются.
        doc.addEventListener('click', function (e) {
            if (!root.matchMedia || !root.matchMedia('(max-width: 768px)').matches) return;
            var sub = e.target.closest && e.target.closest('.nr-acc .nav-item');
            if (sub) { setTimeout(function () { if (root.closeMobileMenu) root.closeMobileMenu(); }, 0); return; }
            var rb = e.target.closest && e.target.closest('#sidebar-app .rail-btn[data-flyout]');
            Array.prototype.forEach.call(doc.querySelectorAll('.nr-acc.open'), function (o) { if (!rb || o.previousElementSibling !== rb) o.classList.remove('open'); });
            if (!rb) return;
            // Нажатие на раздел с подразделами только раскрывает список (страница и меню остаются на месте)
            e.stopPropagation();
            var a = accFor(rb); if (!a) return;
            a.classList.toggle('open');
            rb.classList.toggle('nr-acc-on', a.classList.contains('open'));
        }, true);
        // Нажатие на затемнение вокруг меню или Esc закрывает панель; выбор пункта в любой панели тоже закрывает её.
        doc.addEventListener('click', function (e) {
            var rb = e.target.closest && e.target.closest('#sidebar-app .rail-btn[data-flyout]');
            if (rb) placeFly(rb);
            if ((e.target === doc.documentElement || (e.target.id === 'sidebar-app')) && doc.body.classList.contains('flyout-expanded') && root.closeSidebarMenus) root.closeSidebarMenus(true);
            else if (e.target.closest && e.target.closest('.sidebar-flyout .nav-item')) setTimeout(function () { if (root.closeSidebarMenus) root.closeSidebarMenus(true); }, 0);
        });
        // На компьютере панель выезжает при наведении на кнопку раздела (с короткой паузой, чтобы не мигала от случайного проезда),
        // а уходит через секунду после того, как курсор оказался на затемнённой странице (закрытие плавное). Закреплённая и телефонная панели не трогаются.
        if (root.matchMedia && root.matchMedia('(min-width: 769px) and (hover: hover)').matches) {
            var inTimer = null, outTimer = null;
            doc.addEventListener('mouseover', function (e) {
                var t = e.target, btn = t.closest && t.closest('#sidebar-app .rail-btn[data-flyout]');
                if (btn && doc.documentElement.classList.contains('nr-rail-lock')) { clearTimeout(inTimer); return; } // тонкое меню: при наведении только название, список открывает нажатие
                if (btn) {
                    clearTimeout(outTimer); clearTimeout(inTimer);
                    var id = btn.getAttribute('data-flyout');
                    placeFly(btn);
                    var cur = doc.querySelector('.sidebar-flyout.visible');
                    if (cur && cur.id === id) return;
                    inTimer = setTimeout(function () { if (root.openSidebarFlyout) root.openSidebarFlyout(id); }, cur ? 0 : 40);
                    return;
                }
                if (t.closest && t.closest('#sidebar-app .sidebar-flyout, #sidebar-app .sidebar-rail')) { clearTimeout(outTimer); clearTimeout(inTimer); return; }
                clearTimeout(inTimer);
                if ((t.id === 'sidebar-app' || !(t.closest && t.closest('#sidebar-app'))) && doc.body.classList.contains('flyout-expanded')) {
                    clearTimeout(outTimer);
                    outTimer = setTimeout(function () { if (root.closeSidebarMenus) root.closeSidebarMenus(false); }, 80);
                }
            });
        }
        doc.documentElement.addEventListener('mouseleave', function () {
            if (doc.body.classList.contains('flyout-expanded')) { clearTimeout(outTimer); outTimer = setTimeout(function () { if (root.closeSidebarMenus) root.closeSidebarMenus(false); }, 80); }
        });
        doc.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && doc.body.classList.contains('flyout-expanded') && root.closeSidebarMenus) root.closeSidebarMenus(true);
        });
        // Подсказки меню (владелец, 21 декабря 2026): в тонком закреплённом меню при наведении только название раздела, в полном меню подсказок нет.
        (function () {
            var tip = null;
            function strip() {
                Array.prototype.forEach.call(doc.querySelectorAll('#sidebar-app .rail-btn, #sidebar-app .rail-logo'), function (b) {
                    var l = b.querySelector('.rail-btn-lbl'), t = (l && l.textContent.trim()) || b.getAttribute('title') || b.getAttribute('data-tip');
                    if (t) b.setAttribute('data-tip', t); b.removeAttribute('title');
                });
            }
            function hide() { if (tip) tip.classList.remove('on'); }
            doc.addEventListener('mouseover', function (e) {
                strip();
                var b = e.target.closest && e.target.closest('#sidebar-app .rail-btn[data-tip]');
                if (!b || !doc.documentElement.classList.contains('nr-rail-lock')) { hide(); return; }
                if (!tip) { tip = doc.createElement('div'); tip.id = 'nr-rail-tip'; doc.body.appendChild(tip); }
                var r = b.getBoundingClientRect();
                tip.textContent = b.getAttribute('data-tip');
                tip.style.top = (r.top + r.height / 2) + 'px'; tip.style.left = (r.right + 12) + 'px';
                tip.classList.add('on');
            });
            doc.addEventListener('mouseleave', hide); doc.addEventListener('click', hide, true);
            strip();
        })();
        doc.addEventListener('keydown', function (e) {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-nrn]')) { e.preventDefault(); e.target.click(); }
        });
        // каждая смена вкладки сайта обновляет цепочку
        var orig = root.showTab;
        if (typeof orig === 'function' && !orig.__nrNav) {
            var wrapped = function () { var r = orig.apply(this, arguments); refresh(); setTimeout(refresh, 120); return r; };
            wrapped.__nrNav = true; root.showTab = wrapped;
        }
        setTimeout(refresh, 600);
        setInterval(function () { if (!doc.hidden) refresh(); }, 2500);
    }
    // Панели строим сразу (до инициализации боковых панелей), остальное когда страница готова.
    buildFlyouts();
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
    // Экран может на время подменить заголовок страницы (например, название раздачи): holdTitle('текст'), снять holdTitle('')
    function holdTitle(t) { held = String(t || ''); syncTitle(); }
    // Виды РНП со страниц «План/факт» и «Планирование»
    function rnpView(key) { go('rnp', 'rnp'); try { if (root.RNP && root.RNP.pick) root.RNP.pick(key); } catch (_) { /* откроется прошлый вид */ } setTimeout(syncTitle, 0); }
    root.NrNav = { rnpView: rnpView, go: go, refresh: refresh, holdTitle: holdTitle };

    // Телефон: полоска подразделов (Аналитика, Продвижение, Товары) показывает только выбранный, остальные раскрываются по нажатию на него.
    (function () {
        var SEL = '#nr-ads-tabs, .gg-views, #rnp-views';
        function mark() { Array.prototype.forEach.call(doc.querySelectorAll(SEL), function (b) { b.classList.add('nr-subbar'); }); }
        mark();
        doc.addEventListener('click', function (e) {
            if (!root.matchMedia || !root.matchMedia('(max-width: 768px)').matches) return;
            var bar = e.target.closest && e.target.closest('.nr-subbar'); 
            Array.prototype.forEach.call(doc.querySelectorAll('.nr-subbar.nr-open'), function (x) { if (x !== bar || !e.target.closest('.on, .is-on')) x.classList.remove('nr-open'); });
            if (!bar) return;
            var btn = e.target.closest('button'); if (!btn || btn.parentNode !== bar) return;
            if (btn.classList.contains('on') || btn.classList.contains('is-on')) { e.stopPropagation(); e.preventDefault(); bar.classList.toggle('nr-open'); }
        }, true);
        var mt = 0; new MutationObserver(function () { if (mt) return; mt = setTimeout(function () { mt = 0; mark(); }, 300); }).observe(doc.body || doc.documentElement, { childList: true, subtree: true });
    })();

    // ── Переключатель площадки «WB | Ozon | Вместе» (РНП и Дашборд). По умолчанию WB; выбор помнится на устройстве.
    (function () {
        var KEY = 'nr_mp', MODES = ['wb', 'ozon', 'all'], LBL = { wb: 'WB', ozon: 'Ozon', all: 'Вместе' };
        // Логотипы вместо названий: одноцветные (цвет берут у кнопки), WB и Ozon словами-знаками, «Вместе» двумя пересекающимися кругами.
        var LOGO = {
            wb: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="12" y="15.8" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="9.5" fill="currentColor" letter-spacing="-.4">WB</text></svg>',
            ozon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="12" y="15" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="6.8" fill="currentColor" letter-spacing="-.2">ozon</text></svg>',
            all: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="15" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
        };
        var cur = 'all', subs = []; // по умолчанию «Вместе» (владелец, 1 декабря 2026); если на кабинете подключена одна площадка, fit() переключит на неё
        try { var v = localStorage.getItem(KEY); if (MODES.indexOf(v) >= 0) cur = v; } catch (_) { /* без памяти */ }
        function paint() {
            var bar = doc.getElementById('nr-mp'); if (!bar) return;
            Array.prototype.forEach.call(bar.querySelectorAll('button'), function (b) {
                var m = b.getAttribute('data-mp'), on = m === cur, ok = avail()[m] !== false;
                b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
                b.classList.toggle('is-na', !ok); b.setAttribute('aria-disabled', ok ? 'false' : 'true');
                if (!ok) b.title = (m === 'all' ? 'Нужны обе площадки' : LBL[m] + ' не подключён: подключите в Настройки → Интеграции'); else if (b.title && /не подключён|Нужны обе/.test(b.title)) b.removeAttribute('title');
            });
            doc.documentElement.setAttribute('data-mp', cur);
        }
        // Что подключено у выбранного кабинета: WB по токену, Ozon по Client-Id и ключу. Неизвестно (нет данных о кабинете): считаем доступным.
        function avail() {
            var a = { wb: true, ozon: true, all: true };
            try {
                var id = root.currentCabinetId, list = root.nrCabinetList ? root.nrCabinetList() : [];
                var c = list.filter(function (x) { return String(x.id) === String(id); })[0];
                if (c) {
                    if ('wb_token_set' in c) a.wb = !!c.wb_token_set;
                    if ('ozon_api_key_set' in c || 'ozon_client_id' in c) a.ozon = !!(c.ozon_client_id && c.ozon_api_key_set);
                    a.all = a.wb && a.ozon;
                }
            } catch (_) { /* считаем доступным */ }
            return a;
        }
        var pref = cur; // выбор человека; если на этом кабинете он недоступен, показываем доступную, а выбор не теряем
        var mixTmp = false; // на телефонном дашборде временно «Вместе» (выбор человека pref и память не трогаем)
        function fit() {
            if (mixTmp) { paint(); return; }
            var a = avail(), want = a[pref] ? pref : (a.wb ? 'wb' : (a.ozon ? 'ozon' : cur));
            if (want !== cur) { cur = want; paint(); subs.slice().forEach(function (f) { try { f(want); } catch (e) { /* ок */ } }); try { doc.dispatchEvent(new CustomEvent('nr-mp-change', { detail: { mp: want } })); } catch (_) { /* старый браузер */ } }
            else paint();
        }
        function apply(m) {
            pref = m; cur = m; try { localStorage.setItem(KEY, m); } catch (_) { /* без памяти */ }
            paint();
            subs.slice().forEach(function (f) { try { f(m); } catch (e) { if (root.console) console.error('[NrMp]', e); } });
            try { doc.dispatchEvent(new CustomEvent('nr-mp-change', { detail: { mp: m } })); } catch (_) { /* старый браузер */ }
        }
        function set(m) {
            if (MODES.indexOf(m) < 0 || m === cur) return;
            if (!avail()[m]) return; // площадка не подключена: кнопка не нажимается
            // В РНП смена площадки идёт под плавной «шторкой»: прежний экран держится, пока не нарисуются новые цифры и фото, потом мягкий переход
            // (как при смене темы), чтобы люди не видели, как догружаются фото и каркас (владелец, 2 декабря 2026).
            if (root.NrCurtain && doc.querySelector('#tab-rnp.active')) {
                root.NrCurtain.run(function () { apply(m); }, { ready: function () { return root.NrCurtain.waitFor(function () { return !(root.RNP && root.RNP.ready) || root.RNP.ready(); }, 1800); }, scope: '#tab-rnp' });
            } else apply(m);
        }
        doc.addEventListener('cabinet-changed', function () { setTimeout(fit, 0); });
        function emitMp(m) { subs.slice().forEach(function (f) { try { f(m); } catch (e) { /* ок */ } }); try { doc.dispatchEvent(new CustomEvent('nr-mp-change', { detail: { mp: m } })); } catch (_) { /* старый браузер */ } }
        // Телефон: дашборд всегда «Вместе» (владелец, 2 декабря 2026); РНП и Продвижение только раздельно, WB или Ozon (владелец, 3 декабря 2026), кнопки «Вместе» там нет.
        // «План/факт» раздельный и на ПК (владелец, 28 декабря 2026).
        // Выбор человека pref и память не трогаем: на выходе со страницы возвращаем его.
        var SPLIT_TABS = ['rnp', 'rnp-planfact', 'rnp-planning', 'advertising'];
        function dashMix() {
            var phone = !!(root.matchMedia && root.matchMedia('(max-width: 768px)').matches), on = phone && !!doc.querySelector('#tab-dashboard.active'), a = avail();
            var split = !!doc.querySelector('#tab-rnp-planfact.active') || phone && SPLIT_TABS.some(function (id) { return !!doc.querySelector('#tab-' + id + '.active'); });
            if (split) doc.documentElement.setAttribute('data-mp-split', '1'); else doc.documentElement.removeAttribute('data-mp-split');
            if (on && a.all) { if (cur !== 'all') { mixTmp = true; cur = 'all'; paint(); emitMp('all'); } else if (!mixTmp && pref !== 'all') mixTmp = true; }
            else if (split && a.all) { if (cur === 'all') { mixTmp = true; cur = a.wb ? 'wb' : 'ozon'; paint(); emitMp(cur); } else if (!mixTmp && pref === 'all') mixTmp = true; }
            else if (mixTmp) { mixTmp = false; var want = a[pref] ? pref : (a.wb ? 'wb' : (a.ozon ? 'ozon' : cur)); if (want !== cur) { cur = want; paint(); emitMp(want); } }
        }
        (function watchDash() {
            var ids = ['tab-dashboard'].concat(SPLIT_TABS.map(function (x) { return 'tab-' + x; })), els = ids.map(function (id) { return doc.getElementById(id); });
            if (els.some(function (e) { return !e; })) { setTimeout(watchDash, 300); return; }
            els.forEach(function (t) { try { new MutationObserver(dashMix).observe(t, { attributes: true, attributeFilter: ['class'] }); } catch (_) { /* без наблюдателя */ } });
            root.addEventListener('resize', dashMix);
            doc.addEventListener('cabinet-changed', function () { setTimeout(dashMix, 80); });
            dashMix();
        })();
        root.NrMp = { get: function () { return cur; }, set: set, fit: fit, avail: avail, onChange: function (f) { subs.push(f); }, label: function (m) { return LBL[m || cur]; } };
        // ПК: в шапке сразу справа от даты. Телефон: шапка тесная, поэтому отдельной строкой над содержимым.
        function place(bar) {
            var phone = root.matchMedia && root.matchMedia('(max-width: 768px)').matches;
            var date = doc.getElementById('header-date-chip-wrap'), host = doc.querySelector('header.app-header .app-header-main');
            // Телефон: маленький тумблер прямо в верхнем ряду шапки (порядок задаёт CSS), а не отдельной строкой над содержимым
            if (phone && host) { if (bar.parentNode !== host) host.appendChild(bar); }
            else if (date && date.parentNode) { if (date.nextSibling !== bar) date.parentNode.insertBefore(bar, date.nextSibling); }
        }
        if (root.addEventListener) root.addEventListener('resize', function () { var b = doc.getElementById('nr-mp'); if (b) place(b); });
        function mount() {
            var anchor = doc.getElementById('header-date-chip-wrap') || doc.getElementById('nr-zoom'); if (!anchor || doc.getElementById('nr-mp')) { paint(); return; }
            var bar = doc.createElement('div'); bar.id = 'nr-mp'; bar.className = 'nr-mp'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Площадка');
            bar.innerHTML = MODES.map(function (m) { return '<button type="button" data-mp="' + m + '" title="' + LBL[m] + '" aria-label="' + LBL[m] + '">' + LOGO[m] + '</button>'; }).join('');
            // Телефон: круг показывает текущую площадку; по нажатию страница темнеет и выходит список (WB / Ozon / Вместе)
            var dim = doc.createElement('div'); dim.className = 'nr-mp-dim'; doc.body.appendChild(dim);
            function shut() { bar.classList.remove('open'); dim.classList.remove('on'); }
            dim.addEventListener('click', shut);
            // Нажали вне списка (календарь, кабинет и т.д.): список и затемнение закрываем сразу, иначе размытие накладывается дважды
            doc.addEventListener('click', function (e) { if (bar.classList.contains('open') && !bar.contains(e.target) && e.target !== dim) shut(); }, true);
            doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
            bar.addEventListener('click', function (e) {
                var phone = root.matchMedia && root.matchMedia('(max-width: 768px)').matches;
                var b = e.target.closest('button[data-mp]');
                if (phone && !bar.classList.contains('open')) { bar.classList.add('open'); dim.classList.add('on'); return; }
                if (b) set(b.getAttribute('data-mp'));
                shut();
            });
            place(bar); paint();
        }
        // Телефон: дата периода стоит под названием страницы (в круглой кнопке календаря текста нет)
        function syncDate() {
            var dr = doc.getElementById('date-range'), t = doc.getElementById('page-title'); if (!dr || !t || !t.parentNode) return;
            var sd = doc.getElementById('nr-subdate');
            if (!sd) { sd = doc.createElement('span'); sd.id = 'nr-subdate'; sd.className = 'nr-subdate'; t.parentNode.insertBefore(sd, t.nextSibling); }
            var v = (dr.textContent || '').replace(/\s+/g, ' ').trim();
            // Страницы без периода (настройки, агенты, А/Б, остатки): плашка даты скрыта, значит и подписи с датой под названием быть не должно
            var w = doc.getElementById('header-date-chip-wrap'); if (w && (w.offsetParent === null || w.getBoundingClientRect().width < 4)) v = '';
            if (sd.textContent !== v) sd.textContent = v;
        }
        var dt0 = 0; new MutationObserver(function () { if (dt0) return; dt0 = setTimeout(function () { dt0 = 0; syncDate(); }, 60); }).observe(doc.body || doc.documentElement, { childList: true, subtree: true, characterData: true });
        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount); else mount();
        var mt = 0; new MutationObserver(function () { if (mt || doc.getElementById('nr-mp')) return; mt = setTimeout(function () { mt = 0; mount(); }, 200); }).observe(doc.body || doc.documentElement, { childList: true, subtree: true });
    })();
})(typeof window !== 'undefined' ? window : globalThis);
