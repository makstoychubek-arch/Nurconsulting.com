/* NR Motion JS: счётчик чисел, плашка вкладок, удержание, копирование, свайп, конфетти. */
(function (root) {
    'use strict';
    var doc = root.document;
    var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function easeOut(t) { return 1 - Math.pow(1 - t, 4); }
    /* Число плавно меняется; рост подсвечивается зелёным, падение красным */
    function count(el, to, o) {
        o = o || {};
        var from = parseFloat(el.getAttribute('data-v')); if (isNaN(from)) from = o.from != null ? o.from : 0;
        var fmt = o.format || function (v) { return Math.round(v).toLocaleString('ru-RU'); };
        el.setAttribute('data-v', to);
        if (reduce || from === to) { el.textContent = fmt(to); return; }
        var t0 = null, dur = o.duration || 450;
        el.classList.remove('nrm-up', 'nrm-down'); void el.offsetWidth;
        if (o.flash !== false && from !== to && el.__nrmSeen) el.classList.add(to > from ? 'nrm-up' : 'nrm-down');
        el.__nrmSeen = true;
        function step(ts) { if (t0 == null) t0 = ts; var p = Math.min(1, (ts - t0) / dur); el.textContent = fmt(from + (to - from) * easeOut(p)); if (p < 1) root.requestAnimationFrame(step); }
        root.requestAnimationFrame(step);
    }
    /* Слот-машина: цифры крутятся барабанами и останавливаются по очереди справа налево */
    function slot(el, text, o) {
        o = o || {};
        text = String(text);
        var old = el.getAttribute('data-slot'); if (old == null) old = el.textContent || '';
        el.setAttribute('data-slot', text);
        if (reduce || old === text || !el.offsetParent) { el.textContent = text; return; }
        var a = old.split(''), b = text.split(''), n = b.length, dur = o.duration || 450, gap = 35;
        el.textContent = '';
        el.classList.remove('nrm-up', 'nrm-down'); void el.offsetWidth;
        if (o.flash) el.classList.add(o.flash === 'down' ? 'nrm-down' : 'nrm-up');
        var strips = [];
        b.forEach(function (ch, i) {
            if (!/\d/.test(ch)) { el.appendChild(doc.createTextNode(ch)); return; }
            var oc = a[a.length - n + i], from = /\d/.test(oc || '') ? +oc : Math.floor(Math.random() * 10), to = +ch;
            var steps = ((to - from + 10) % 10) + 10, reel = doc.createElement('span'), strip = doc.createElement('span');
            reel.className = 'nrm-reel'; strip.className = 'nrm-strip';
            for (var k = 0; k <= steps; k++) { var d = doc.createElement('span'); d.textContent = String((from + k) % 10); strip.appendChild(d); }
            reel.appendChild(strip); el.appendChild(reel); strips.push([strip, steps, n - 1 - i]);
        });
        void el.offsetWidth;
        strips.forEach(function (x) {
            x[0].style.transition = 'transform ' + (dur + x[2] * gap) + 'ms cubic-bezier(.2,.8,.2,1)';
            x[0].style.transform = 'translateY(-' + x[1] + 'em)';
        });
        clearTimeout(el.__nrmSlotT);
        el.__nrmSlotT = setTimeout(function () { el.textContent = text; }, dur + n * gap + 80);
    }
    /* Плашка скользит под активной вкладкой */
    function pill(box, onChange) {
        var p = box.querySelector('.pill') || box.appendChild(Object.assign(doc.createElement('span'), { className: 'pill' }));
        function place(btn) { p.style.width = btn.offsetWidth + 'px'; p.style.transform = 'translateX(' + (btn.offsetLeft) + 'px)'; }
        box.querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { box.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); place(b); onChange && onChange(b); }); });
        var on = box.querySelector('button.on') || box.querySelector('button'); on.classList.add('on'); place(on);
    }
    /* Удержать кнопку, чтобы подтвердить опасное действие */
    function hold(btn, onDone, ms) {
        ms = ms || 900; var t = null;
        if (!btn.querySelector('i')) btn.appendChild(doc.createElement('i'));
        function start(e) { e.preventDefault(); btn.classList.add('holding'); t = setTimeout(function () { btn.classList.remove('holding'); onDone && onDone(); }, ms); }
        function stop() { clearTimeout(t); btn.classList.remove('holding'); }
        btn.addEventListener('pointerdown', start); ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { btn.addEventListener(ev, stop); });
    }
    function copy(btn, text) {
        btn.addEventListener('click', function () { try { root.navigator.clipboard && root.navigator.clipboard.writeText(text); } catch (e) {} btn.classList.add('done'); setTimeout(function () { btn.classList.remove('done'); }, 1600); });
    }
    /* Смахнуть карточку вбок, чтобы убрать */
    function drag(el, onGone) {
        var x0 = null, dx = 0;
        el.classList.add('nrm-drag');
        el.addEventListener('pointerdown', function (e) { x0 = e.clientX; dx = 0; el.classList.add('dragging'); el.setPointerCapture(e.pointerId); });
        el.addEventListener('pointermove', function (e) { if (x0 == null) return; dx = e.clientX - x0; el.style.transform = 'translateX(' + dx + 'px)'; el.style.opacity = String(1 - Math.min(.7, Math.abs(dx) / 300)); });
        function end() { if (x0 == null) return; x0 = null; el.classList.remove('dragging'); if (Math.abs(dx) > 110) { el.classList.add('gone'); el.style.transform = 'translateX(' + (dx > 0 ? 400 : -400) + 'px)'; setTimeout(function () { onGone && onGone(); }, 260); } else { el.style.transition = 'transform .3s cubic-bezier(.34,1.56,.64,1),opacity .3s'; el.style.transform = ''; el.style.opacity = ''; setTimeout(function () { el.style.transition = ''; }, 320); } }
        el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    }
    /* Конфетти (лёгкое, на canvas) */
    function confetti(x, y, n) {
        if (reduce) return;
        var c = doc.createElement('canvas'); c.width = root.innerWidth; c.height = root.innerHeight; c.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:100005';
        doc.body.appendChild(c); var g = c.getContext('2d'), P = [], cols = ['#f97316', '#3b82f6', '#16a34a', '#eab308', '#ec4899'];
        for (var i = 0; i < (n || 60); i++) { var a = Math.random() * Math.PI * 2, s = 4 + Math.random() * 7; P.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 4, r: 3 + Math.random() * 4, c: cols[i % 5], rot: Math.random() * 6, life: 1 }); }
        (function tick() { g.clearRect(0, 0, c.width, c.height); var alive = false; P.forEach(function (p) { p.vy += .28; p.x += p.vx; p.y += p.vy; p.vx *= .99; p.life -= .014; if (p.life > 0) { alive = true; g.globalAlpha = Math.max(0, p.life); g.fillStyle = p.c; g.save(); g.translate(p.x, p.y); g.rotate(p.rot += .1); g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); g.restore(); } }); if (alive) root.requestAnimationFrame(tick); else c.remove(); })();
    }
    /* Тряска поля или кнопки */
    function shake(el) { if (!el || reduce) return; el.classList.remove('nrm-shake'); void el.offsetWidth; el.classList.add('nrm-shake'); setTimeout(function () { el.classList.remove('nrm-shake'); }, 500); }
    /* Невалидное поле встряхивается само */
    doc.addEventListener('invalid', function (e) { var t = e.target; if (t && t.classList) { shake(t); t.classList.add('nrm-bad'); t.addEventListener('input', function f() { t.classList.remove('nrm-bad'); t.removeEventListener('input', f); }); } }, true);
    /* Числа в карточках показателей плавно меняются на месте, рост зелёным, падение красным */
    var NUM = /^([^\d\-−]*)([−\-]?\d(?:[\d\s\u00a0.,]*\d)?)(.*)$/;
    function parseNum(s) { var m = NUM.exec(s); if (!m) return null; var raw = m[2].replace(/[\s\u00a0]/g, ''); var dec = /[.,](\d+)$/.exec(raw); var v = parseFloat(raw.replace(/^−/, '-').replace(',', '.')); if (isNaN(v)) return null; return { pre: m[1], suf: m[3], v: v, dec: dec ? dec[1].length : 0, sep: /\u00a0/.test(m[2]) ? '\u00a0' : (/ /.test(m[2]) ? ' ' : ''), comma: /,\d+$/.test(raw) }; }
    function fmtNum(p, v) { var neg = v < 0, a = Math.abs(v).toFixed(p.dec), parts = a.split('.'); if (p.sep) parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, p.sep); return p.pre + (neg ? '-' : '') + parts.join(p.comma ? ',' : '.') + p.suf; }
    var VAL = '.metric-card-value,.kpi-hero-value,.adv-kpi-tile-value,.ads-hq-kpi-value', busy = false;
    function watchValues() {
        if (reduce || !root.MutationObserver) return;
        var prev = new WeakMap();
        new MutationObserver(function (list) {
            if (busy) return;
            list.forEach(function (m) {
                var el = (m.target.nodeType === 3 ? m.target.parentNode : m.target); if (!el || !el.closest) return; el = el.closest(VAL); if (!el || el.children.length) return;
                var now = el.textContent, was = prev.get(el); prev.set(el, now);
                if (was == null || was === now) return;
                var a = parseNum(was), b = parseNum(now);
                if (!a || !b || a.pre !== b.pre || a.suf !== b.suf || a.v === b.v || el.offsetParent === null) return;
                busy = true; var t0 = null, dur = 400;
                el.classList.remove('nrm-up', 'nrm-down'); void el.offsetWidth; el.classList.add(b.v > a.v ? 'nrm-up' : 'nrm-down');
                (function step(ts) { if (t0 == null) t0 = ts; var p = Math.min(1, (ts - t0) / dur); busy = true; el.textContent = fmtNum(b, a.v + (b.v - a.v) * easeOut(p)); setTimeout(function () { busy = false; }, 0); if (p < 1) root.requestAnimationFrame(step); else { el.textContent = now; prev.set(el, now); } })(performance.now());
            });
        }).observe(doc.body, { childList: true, characterData: true, subtree: true });
        doc.querySelectorAll(VAL).forEach(function (e) { prev.set(e, e.textContent); });
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', watchValues); else watchValues();
    /* Прокрутка после F5: запоминаем место у каждого прокручиваемого блока и возвращаем, когда контент дорисован.
     * Только для «Обновить страницу»: переход по ссылке всегда открывает страницу сверху. */
    (function keepScroll() {
        var KEY = 'nr_scroll_v1:' + location.pathname, st = {}, isReload = false;
        try { var nv = performance.getEntriesByType('navigation')[0]; isReload = !!nv && nv.type === 'reload'; } catch (e) { /* нет API */ }
        try { if (isReload) st = JSON.parse(sessionStorage.getItem(KEY) || '{}') || {}; else sessionStorage.removeItem(KEY); } catch (e) { st = {}; }
        var saved = {}; Object.keys(st).forEach(function (k) { saved[k] = st[k]; });
        function idOf(el) {
            if (!el || el === doc || el === doc.documentElement || el === doc.body || el === doc.scrollingElement) return '#win';
            if (el.id) return '#' + el.id;
            var cl = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(function (x) { return /^[A-Za-z0-9_-]+$/.test(x); }) : [];
            return cl.length ? el.tagName.toLowerCase() + '.' + cl.join('.') : null;
        }
        var timer = 0;
        doc.addEventListener('scroll', function (ev) {
            var id = idOf(ev.target); if (!id) return;
            st[id] = Math.round(id === '#win' ? (root.pageYOffset || 0) : ev.target.scrollTop);
            clearTimeout(timer);
            timer = setTimeout(function () { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* без хранилища не запомним */ } }, 250);
        }, true);
        if (!isReload) return;
        var stop = false, tries = 0;
        ['wheel', 'touchstart', 'mousedown', 'keydown'].forEach(function (t) { doc.addEventListener(t, function () { stop = true; }, { passive: true, capture: true, once: true }); });
        function find(id) {
            if (id === '#win') return doc.scrollingElement || doc.documentElement;
            var list = doc.querySelectorAll(id), i;
            for (i = 0; i < list.length; i++) if (list[i].offsetParent !== null) return list[i];
            return null;
        }
        (function tick() {
            if (stop || ++tries > 30) return;
            Object.keys(saved).forEach(function (id) {
                var top = saved[id]; if (!(top > 0)) { delete saved[id]; return; }
                var el = find(id);
                if (el && el.scrollHeight - el.clientHeight >= top - 2) { el.scrollTop = top; delete saved[id]; }
            });
            if (Object.keys(saved).length) setTimeout(tick, 200);
        })();
    })();
    /* Телефон: кнопка меню слева в шапке открывает ту же боковую панель, что и на сайте */
    (function () {
        document.addEventListener('click', function (e) {
            var t = e.target; if (!t || !t.closest || !root.innerWidth || root.innerWidth > 768) return;
            var sb = document.getElementById('sidebar-app'), ov = document.getElementById('mobile-overlay');
            if (!sb) return;
            if (t.closest('#mobile-menu-btn')) {
                e.stopPropagation(); e.preventDefault();
                var open = sb.classList.toggle('mobile-open');
                if (ov) ov.classList.toggle('active', open);
                return;
            }
            if (sb.classList.contains('mobile-open') && t.closest('#sidebar-app .rail-btn[data-flyout="fly-beta"]')) {
                e.stopPropagation(); e.preventDefault();
                if (root.closeMobileMenu) root.closeMobileMenu();
                if (root.toggleBetaSheet) root.toggleBetaSheet();
                return;
            }
            if (sb.classList.contains('mobile-open') && t.closest('#sidebar-app .rail-btn') && !t.closest('#sidebar-app .rail-btn[data-flyout]')) setTimeout(function () { if (root.closeMobileMenu) root.closeMobileMenu(); }, 60);
        }, true);
    })();
    /* Дашборд на телефоне: компактный вид (как в WB). Числа берём из уже посчитанных блоков дашборда,
       баланс и «к выводу» читаем из базы в фоне; на экране всё остаётся, пока подтягивается новое. */
    (function () {
        var doc = document, mq = root.matchMedia ? root.matchMedia('(max-width: 768px)') : null;
        if (!mq) return;
        var S = { tab: 'orders', money: {}, last: '' };
        var ICON = {
            chart: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2v10h10A10 10 0 0 0 12 2z"/><path d="M10 4a9 9 0 1 0 10 10H10z"/></svg>',
            ad: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 3c4 0 7 3 7 7-3 0-5 1-7 3l-3-3c2-2 3-4 3-7zM5 14l5 5c-2 1-5 1-7 0 0-2 0-4 2-5z"/></svg>',
            box: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l5 3-5 3-5-3zM7 7l5 3v6l-5-3zM17 7v6l-5 3v-6zM2 13l5 3v5l-5-3zM12 17l5-3 5 3-5 3z"/></svg>',
            warn: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l10 18H2zM11 10v5h2v-5zm0 6.5v2h2v-2z" fill-rule="evenodd"/></svg>'
        };
        function $(s) { return doc.querySelector(s); }
        function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
        // Некоторые числа на столе (pnl-profit и т.п.) крутятся слот-машиной (NrMotion.slot): пока едут барабаны,
        // textContent — это куча цифр-заготовок в reel-дорожках, не готовое значение. slot() всегда синхронно
        // кладёт итоговый текст в data-slot, поэтому читаем сначала его.
        function txt(sel) {
            var e = $(sel); if (!e) return '';
            var ds = e.getAttribute && e.getAttribute('data-slot');
            if (ds != null) return ds.replace(/\s+/g, ' ').trim();
            var wow = e.hasAttribute && e.hasAttribute('data-nr-text') ? e : (e.querySelector && e.querySelector('[data-nr-text]'));
            if (wow) return wow.getAttribute('data-nr-text').replace(/\s+/g, ' ').trim();
            return (e.textContent || '').replace(/\s+/g, ' ').trim();
        }
        // Защита от мусора: если в тексте попалась цифровая лесенка «…012345…6 подряд по возрастанию»
        // (так выглядит textContent заготовки слот-машины, пока не готово настоящее значение), это
        // не настоящее число: реальная сумма или процент такой последовательности не даёт.
        // Проверяем и до парсинга (num), и при показе готового текста (ok).
        var LADDER = /(?:0123456|1234567|2345678|3456789)/;
        function num(s) { var str = String(s || ''); if (LADDER.test(str)) return NaN; var m = str.replace(/[\s ]/g, '').replace(/[−–]/g, '-').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; }
        function fmt(n) { return isFinite(n) ? Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ') : '—'; }
        function ok(s) { return !!s && s !== '—' && !/^н\/д$/i.test(s) && !LADDER.test(s); }
        function cabId() { try { return localStorage.getItem('selected_cabinet_id') || (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || ''; } catch (e) { return ''; } }
        function viewer() { return root.NrViewer && root.NrViewer.on ? root.NrViewer : null; }
        function allowed(tab) { var v = viewer(); return !v || (v.tabs && v.tabs.has(tab)); }
        function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
        function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } }
        function chipNow() {
            // Ночной пакет: последний день периода вчерашний, «сегодня» на сайте нет
            var r = range(), t = new Date(), y = new Date(t.getTime() - 864e5), w = new Date(y.getTime() - 6 * 864e5), m1 = new Date(y.getFullYear(), y.getMonth(), 1);
            if (r[0] === iso(y) && r[1] === iso(y)) return 'yday';
            if (r[0] === iso(w) && r[1] === iso(y)) return 'week';
            if (r[0] === iso(m1) && r[1] === iso(y)) return 'month';
            return 'own';
        }
        function days() { var r = range(); if (!r[0] || !r[1]) return 0; return Math.max(1, Math.round((new Date(r[1]) - new Date(r[0])) / 864e5) + 1); }
        function series(id) {
            try { var c = root.Chart && root.Chart.getChart && root.Chart.getChart(id); var d = c && c.data && c.data.datasets && c.data.datasets[0]; return d ? { v: d.data.map(Number), l: c.data.labels || [] } : null; } catch (e) { return null; }
        }
        function bars(sr) {
            if (!sr || !sr.v.length) return '<div class="nmd-chart nmd-empty"></div>';
            var mx = Math.max.apply(null, sr.v.map(Math.abs)) || 1, n = sr.v.length;
            return '<div class="nmd-chart">' + sr.v.map(function (v, i) { return '<i class="' + (i >= n - 3 ? 'hl' : '') + '" style="height:' + Math.max(4, Math.round(Math.abs(v) / mx * 100)) + '%"></i>'; }).join('') + '</div>' +
                '<div class="nmd-xl"><span>' + esc(dayLbl(sr.l[0])) + '</span><span>' + esc(dayLbl(sr.l[Math.floor(n / 2)])) + '</span><span>' + esc(dayLbl(sr.l[n - 1])) + '</span></div>';
        }
        /** Подпись дня под графиком: «11-01» из графика показываем как «01.11». */
        function dayLbl(l) { var m = String(l == null ? '' : l).match(/^(?:\d{4}-)?(\d{2})-(\d{2})$/); return m ? m[2] + '.' + m[1] : String(l == null ? '' : l); }
        /** Доля без знака («88.8», «21») → «88,8%». */
        function pctTxt(t) { return ok(t) && /^-?[\d\s.,]+$/.test(t) ? t.replace('.', ',') + '%' : t; }
        function tag(c, t) { return '<span class="nmd-tag nmd-' + c + '">' + esc(t) + '</span>'; }
        function trendTag(sel) {
            var t = txt(sel); if (!ok(t)) return '';
            // Падение приходит как «↓ 12.8%» без минуса: раньше такое число считалось ростом и красилось зелёным.
            var n = num(t), down = /[↓▼]/.test(t) || (isFinite(n) && n < 0);
            return tag(down ? 'r' : 'g', t.replace(/(\d)\.(\d)/g, '$1,$2'));
        }
        function loadMoney() {
            var cab = cabId(), sb = root.supabase; if (!cab || !sb || viewer()) return;
            var m = S.money[cab] || (S.money[cab] = { at: 0 });
            if (Date.now() - m.at < 120000) return;
            m.at = Date.now();
            Promise.resolve(sb.from('wb_balance_daily').select('date,current,for_withdraw').eq('cabinet_id', cab).order('date', { ascending: false }).limit(1)).then(function (r) { m.bal = r && r.data && r.data[0] || m.bal; paint(); }).catch(function () {});
            Promise.resolve(sb.rpc('rnp_cabinet_payouts', { p_cabinet: cab, p_weeks: 8 })).then(function (r) {
                var today = iso(new Date()), list = (r && r.data || []).filter(function (p) { return p.closed && String(p.pay_date) >= today; }).sort(function (a, b) { return String(a.pay_date).localeCompare(String(b.pay_date)); });
                m.next = list[0] || null; paint();
            }).catch(function () {});
        }
        function loadAdBalance() {
            var cab = cabId(); if (!cab || !allowed('advertising') || typeof callWbProxy !== 'function') return;
            var m = S.money[cab] || (S.money[cab] = { at: 0 });
            if (Date.now() - (m.advAt || 0) < 300000) return;
            m.advAt = Date.now();
            Promise.resolve(callWbProxy('advert_balance', {}, cab)).then(function (res) {
                var b = res && (res.balance != null ? res.balance : res.net); if (b != null) { m.adv = Number(b); paint(); }
            }).catch(function () {});
        }
        // Остатки на телефоне (владелец, 1 декабря 2026, макет «Остатки на телефоне»): «Вместе» итог, полоса долей и четыре цифры; одна площадка итог и склады списком.
        function stockCard() {
            var rows, tot;
            try { rows = _dashStockByWarehouse; tot = _dashStockTotals; } catch (e) { return ''; }
            if (!rows || !rows.length || !tot || !(tot.total > 0)) return '';
            var mode = root.NrMp && root.NrMp.get ? root.NrMp.get() : 'wb', wb = 0, oz = 0, fbo = 0, fbs = 0;
            rows.forEach(function (w) { var q = Number(w.qty) || 0; if (/^Ozon\b/i.test(String(w.warehouse_name || ''))) oz += q; else wb += q; if (w.scheme === 'fbs') fbs += q; else fbo += q; });
            var total = wb + oz, pw = total ? wb / total * 100 : 0, c = '';
            if (mode === 'all') {
                c = '<div class="nmd-st-bar"><i style="width:' + pw.toFixed(1) + '%;background:var(--wb,#8b3dff)"></i><i style="width:' + (total ? 100 - pw : 0).toFixed(1) + '%;background:var(--oz,#005bff)"></i></div><div class="nmd-st-grid">' +
                    '<div><span><u style="background:var(--wb,#8b3dff)"></u>Wildberries</span><b>' + fmt(wb) + '</b></div><div><span><u style="background:var(--oz,#005bff)"></u>Ozon</span><b>' + fmt(oz) + '</b></div>' +
                    '<div><span>FBO</span><b>' + fmt(fbo) + '</b></div><div><span>FBS</span><b>' + fmt(fbs) + '</b></div></div>';
            } else {
                var list = rows.filter(function (w) { return Number(w.qty) > 0; }).sort(function (a, b) { return b.qty - a.qty; });
                c = '<div class="nmd-st-list">' + list.slice(0, 4).map(function (w) { return '<div class="nmd-st-row"><span>' + esc(w.warehouse_name) + '<em>' + (w.scheme === 'fbs' ? 'FBS' : 'FBO') + '</em></span><b>' + fmt(w.qty) + '</b></div>'; }).join('') +
                    (list.length > 4 ? '<div data-nmd="go:goods-groups" class="nmd-st-row nmd-st-more"><span>Все склады (' + list.length + ')</span><b>›</b></div>' : '') + '</div>';
            }
            return '<div data-nmd="go:goods-groups" class="nmd-card nmd-stock"><div class="nmd-lbl">Остатки' + (mode === 'all' ? ' · вместе' : mode === 'ozon' ? ' · Ozon' : ' · Wildberries') + '</div><span class="nmd-st-arrow">↗</span><div class="nmd-big">' + fmt(total) + ' <small>шт.</small></div>' + c + '</div>';
        }
        function build() {
            var cab = cabId(), M = S.money[cab] || {};
            var t = { orders: ['#m-orders-sum', '#m-orders-count', '#trend-m-orders-sum', 'spark-orders'], sales: ['#m-sales-sum', '#m-sales-count', '#trend-m-sales-sum', 'spark-sales'], profit: ['#m-profit', '#m-margin', '#trend-m-profit', 'spark-profit'] }[S.tab];
            var big = txt(t[0]), sub = txt(t[1]);
            if (!ok(big)) return null;
            var h = '';
            var tb = function (k, l) { return '<span data-nmd="tab:' + k + '" class="nmd-pill ' + (S.tab === k ? 'on' : '') + '">' + l + '</span>'; };
            h += '<div class="nmd-card nmd-hero"><div class="nmd-tabs">' + tb('orders', 'Заказы') + tb('sales', 'Выкупы') + tb('profit', 'Прибыль') + '</div>' +
                '<div class="nmd-big">' + esc(big) + '</div><div class="nmd-sm">' + esc(ok(sub) ? sub : '') + ' ' + trendTag(t[2]) + '</div>' + bars(series(t[3])) + '</div>';
            var tiles = [['rnp', 'РНП', 'chart'], ['advertising', 'РК', 'ad'], ['goods-groups', 'Остатки', 'box'], ['deductions', 'Штрафы', 'warn']].filter(function (x) { return allowed(x[0] === 'deductions' ? 'dashboard' : x[0]); });
            var pen = num(txt('#m-dash-penalty'));
            h += '<div class="nmd-sheet"><div class="nmd-tiles">' + tiles.map(function (x) { return '<div data-nmd="go:' + x[0] + '" class="nmd-tile">' + (x[0] === 'deductions' && pen > 0 ? '<em>!</em>' : '') + '<div class="nmd-sq">' + ICON[x[2]] + '</div><span>' + x[1] + '</span></div>'; }).join('') + '</div>';
            var prof = txt('#pnl-profit'), marg = txt('#pnl-margin'), roi = pctTxt(txt('#m-roi'));
            h += '<div class="nmd-two"><div class="nmd-card nmd-green"><div class="nmd-lbl">Операц. прибыль</div><div class="nmd-big">' + esc(ok(prof) ? prof : '—') + '</div><div class="nmd-sm">' + (ok(marg) ? 'маржа ' + esc(marg) : '') + (ok(roi) ? ' · ROI ' + esc(roi) : '') + '</div></div>';
            if (!viewer()) {
                var bal = M.bal ? fmt(M.bal.current) : '—', nx = M.next ? fmt(M.next.to_withdraw) : (M.bal && M.bal.for_withdraw != null ? fmt(M.bal.for_withdraw) : '—');
                var nl = M.next ? 'К выводу ' + String(M.next.pay_date).slice(8, 10) + '.' + String(M.next.pay_date).slice(5, 7) : 'Доступно к выводу';
                h += '<div class="nmd-card nmd-bal"><div class="nmd-lbl">Баланс WB</div><div class="nmd-big">' + bal + ' <small>сом</small></div><div class="nmd-dash"><div class="nmd-lbl">' + nl + '</div><div class="nmd-mid">' + nx + ' <small>сом</small></div></div></div>';
            }
            h += '</div>';
            var ordSum = num(txt('#m-orders-sum')), adsTxt = txt('#m-ads'), ads = num(adsTxt), drr = ordSum > 0 && isFinite(ads) ? ads / ordSum * 100 : NaN, d = days();
            if (M.adv != null) {
                var perDay = isFinite(ads) && d ? ads / d : 0, left = perDay > 0 ? M.adv / perDay : null;
                h += '<div class="nmd-card nmd-adbal"><div><div class="nmd-lbl">Баланс рекламы</div><div class="nmd-mid">' + fmt(M.adv) + ' <small>сом</small></div>' +
                    (left != null ? '<div class="nmd-sm">расход ≈ ' + fmt(perDay) + ' в день · хватит на <b class="' + (left < 3 ? 'nmd-neg' : '') + '">' + (left < 10 ? left.toFixed(1).replace('.', ',') : Math.round(left)) + ' дн.</b></div>' : '') + '</div>' +
                    '<div data-nmd="go:advertising" class="nmd-btn">+ Пополнить</div></div>';
            }
            var k4 = [['Выкуп', pctTxt(txt('#m-conversion')), ''], ['ДРР', isFinite(drr) ? drr.toFixed(1).replace('.', ',') + '%' : '—', isFinite(drr) ? (drr > 12 ? tag('o', 'выше цели') : tag('g', 'норма')) : ''], ['ROI', roi, ''], ['Возвраты', txt('#m-returns'), '']];
            h += '<div class="nmd-card nmd-k4">' + k4.map(function (x) { return '<div><div class="nmd-lbl">' + x[0] + '</div><b>' + esc(ok(x[1]) ? x[1] : '—') + '</b>' + x[2] + '</div>'; }).join('') + '</div>';
            h += stockCard();
            var real = num(txt('#pnl-real')), pm = root.__pnlM, comm = pm ? Math.round((Number(pm.commissionSum) || 0) + (Number(pm.acquiringSum) || 0)) : Math.abs(num(txt('#tab-dashboard [data-metric="commission"]'))), lg = Math.abs(num(txt('#m-logistics'))), cs = Math.abs(num(txt('#tab-dashboard [data-metric="cost-of-sales"]'))), pr = num(prof);
            var parts = [['Комиссия WB', comm, '#f59e0b'], ['Логистика', lg, '#7dd3fc'], ['Реклама', ads, '#a855f7'], ['Себестоимость', cs, '#fb7185'], ['Остаётся', pr, '#22c55e']].filter(function (x) { return isFinite(x[1]) && x[1] > 0; });
            if (real > 0 && parts.length) {
                h += '<div class="nmd-card"><div class="nmd-row"><b>Куда уходит выручка</b>' + tag('b', fmt(real)) + '</div><div class="nmd-seg">' + parts.map(function (x) { return '<i style="width:' + (x[1] / real * 100).toFixed(1) + '%;background:' + x[2] + '"></i>'; }).join('') + '</div>' +
                    parts.map(function (x) { return '<div class="nmd-leg"><u style="background:' + x[2] + '"></u>' + x[0] + '<b>' + fmt(x[1]) + '</b><em>' + Math.round(x[1] / real * 100) + '%</em></div>'; }).join('') + '</div>';
            }
            var at = [];
            if (pen > 0) at.push([ICON.warn, 'Штрафы ' + fmt(pen) + ' сом', 'удержания ' + txt('#m-dash-deduction'), tag('r', 'срочно')]);
            if (isFinite(drr) && drr > 12) at.push([ICON.chart, 'ДРР ' + drr.toFixed(1).replace('.', ',') + '%', 'выше цели 12%', tag('o', 'проверить')]);
            if (M.adv != null && isFinite(ads) && d && ads / d > 0 && M.adv / (ads / d) < 3) at.push([ICON.ad, 'Баланс рекламы заканчивается', 'пополните, чтобы РК не встали', tag('r', 'пополнить')]);
            h += '<div class="nmd-card"><div class="nmd-row"><b>Требует внимания</b>' + (at.length ? tag('r', String(at.length)) : tag('g', 'всё хорошо')) + '</div>' +
                at.map(function (x) { return '<div class="nmd-att"><span>' + x[0] + '</span><div><b>' + esc(x[1]) + '</b><div class="nmd-lbl">' + esc(x[2]) + '</div></div>' + x[3] + '</div>'; }).join('') + '</div>';
            return h;
        }
        // Пока не пришли первые цифры, держим скелет не дольше ~9 с: если за это время build() так и не
        // собрался (на этот период и правда нечего показать, не просто «ещё грузится»), честно говорим
        // об этом вместо вечных пустых полосок — по тому же правилу, что и везде на сайте.
        var EMPTY_TIMEOUT = 9000;
        function paint() {
            var tab = $('#tab-dashboard'); if (!tab) return;
            if (!mq.matches) { tab.classList.remove('nmd-on'); return; }
            var host = $('#nr-md');
            if (!host) { host = doc.createElement('div'); host.id = 'nr-md'; host.className = 'nmd'; tab.insertBefore(host, tab.firstChild); }
            var h = build();
            if (h == null) {
                if (S.emptySince == null) S.emptySince = Date.now();
                if (!host.innerHTML) host.innerHTML = '<div class="nmd-card nmd-skel"></div><div class="nmd-card nmd-skel"></div>';
                else if (host.querySelector('.nmd-skel') && Date.now() - S.emptySince > EMPTY_TIMEOUT) {
                    host.innerHTML = '<div class="nmd-card nmd-empty-msg">Нет данных за этот период.<br>Попробуйте другой диапазон дат или кабинет.</div>';
                }
                tab.classList.add('nmd-on');
                return;
            }
            S.emptySince = null;
            if (h !== S.last) { S.last = h; host.innerHTML = h; }
            tab.classList.add('nmd-on');
        }
        var tmr = null;
        function later() { clearTimeout(tmr); tmr = setTimeout(function () { paint(); loadMoney(); loadAdBalance(); }, 160); }
        // Пока держим скелет — больше ничего в DOM может и не измениться (нет данных на этот период),
        // а наблюдатель ниже молчит без мутаций. Перепроверяем сами, чтобы таймаут выше вообще сработал.
        setInterval(function () { if (S.emptySince != null && !document.hidden) paint(); }, 2000);
        doc.addEventListener('click', function (e) {
            var a = e.target.closest && e.target.closest('#nr-md [data-nmd]'); if (!a) return;
            var p = a.getAttribute('data-nmd').split(':');
            if (p[0] === 'go') { if (root.showTab) root.showTab(p[1]); }
            else if (p[0] === 'tab') { S.tab = p[1]; paint(); }
            else if (p[0] === 'chip') {
                var k = p[1];
                try {
                    if (k === 'today') root.setQuickPicker(0, 'today'); else if (k === 'week') root.setQuickPicker(7); else if (k === 'month') root.setQuickPicker(0, 'month');
                    else if (k === 'yday') { var y = new Date(Date.now() - 864e5); pickerState.fromDate = y; pickerState.toDate = y; applyPicker(); }
                    else if (root.toggleDatePicker) root.toggleDatePicker(e);
                } catch (err) { /* период не переключился, остаётся прежний */ }
                paint();
            }
        });
        var ready = function () {
            var tab = $('#tab-dashboard'); if (!tab) { setTimeout(ready, 400); return; }
            new MutationObserver(later).observe(tab, { childList: true, subtree: true, characterData: true });
            if (mq.addEventListener) mq.addEventListener('change', later);
            later();
        };
        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', ready); else ready();
    })();
    /* Телефон: любой прокручиваемый блок (РК, панели, таблицы) едет по одной оси за жест и не тянется за край,
       как таблица РНП. Таблица РНП и план/факт держат это сами. */
    (function () {
        if (!doc || !root.matchMedia) return;
        var mq = root.matchMedia('(max-width: 768px)');
        var el = null, x0 = 0, y0 = 0, px = 0, py = 0, axis = '', saved = null, timer = 0, touching = false;
        /* Вторую ось держим на запомненной позиции, а не отключаем через overflow:hidden: на iPhone смена overflow
           сбрасывала горизонтальную позицию в начало (после сдвига вбок любой свайп вниз возвращал к первой колонке). */
        var SELF = { __nrmX: false, __nrmY: false };
        function scrollable(n) {
            while (n && n !== doc.body && n !== doc.documentElement) {
                if (n.nodeType === 1) {
                    if (n.__rnpAxisLock || n.__pfLock) return SELF;
                    var cs = root.getComputedStyle(n);
                    var ox = /(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1;
                    var oy = /(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1;
                    if (ox || oy) { n.__nrmX = ox; n.__nrmY = oy; return n; }
                }
                n = n.parentNode;
            }
            return null;
        }
        function restore() {
            clearTimeout(timer);
            saved = null;
            axis = '';
        }
        var free = false;
        doc.addEventListener('touchstart', function (e) {
            if (!mq.matches || !e.touches || e.touches.length !== 1) { el = null; free = false; return; }
            restore(); touching = true;
            el = scrollable(e.target);
            // Жест начался не на прокручиваемом блоке: сам экран вбок не уезжает (кроме полей ввода и холстов).
            free = !el && !(e.target.closest && e.target.closest('input,textarea,select,canvas,[contenteditable],[data-nr-hswipe]'));
            x0 = px = e.touches[0].clientX; y0 = py = e.touches[0].clientY;
        }, { passive: true, capture: true });
        doc.addEventListener('touchmove', function (e) {
            if ((!el && !free) || !e.touches || e.touches.length !== 1) return;
            var x = e.touches[0].clientX, y = e.touches[0].clientY, dx = x - px, dy = y - py;
            px = x; py = y;
            if (!axis) {
                var ax = Math.abs(x - x0), ay = Math.abs(y - y0);
                if (Math.max(ax, ay) < 6) return;
                axis = ax > ay ? 'x' : 'y';
                if (el && el.__nrmX && el.__nrmY) {
                    saved = { n: el, l: el.scrollLeft, t: el.scrollTop };
                }
            }
            if (!e.cancelable || axis !== 'x') return;
            if (free) { e.preventDefault(); return; }
            if (el.__nrmX && ((dx > 0 && el.scrollLeft <= 0) || (dx < 0 && el.scrollLeft >= el.scrollWidth - el.clientWidth - 1))) e.preventDefault();
        }, { passive: false, capture: true });
        function end() { touching = false; clearTimeout(timer); timer = setTimeout(restore, 160); }
        doc.addEventListener('touchend', end, { passive: true, capture: true });
        doc.addEventListener('touchcancel', function () { touching = false; restore(); }, { passive: true, capture: true });
        doc.addEventListener('scroll', function (e) {
            if (saved && e.target === saved.n) {
                if (axis === 'y' && saved.n.scrollLeft !== saved.l) saved.n.scrollLeft = saved.l;
                else if (axis === 'x' && saved.n.scrollTop !== saved.t) saved.n.scrollTop = saved.t;
            }
            if (saved && !touching) { clearTimeout(timer); timer = setTimeout(restore, 160); }
        }, { passive: true, capture: true });
    })();
    root.NrMotion = { shake: shake, count: count, slot: slot, pill: pill, hold: hold, copy: copy, drag: drag, confetti: confetti };
})(typeof window !== 'undefined' ? window : globalThis);
