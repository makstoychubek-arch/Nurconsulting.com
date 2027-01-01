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
        function cabId() { try { return root.currentCabinetId || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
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
            Promise.resolve(sb.from('wb_balance_daily').select('date,current,for_withdraw').eq('cabinet_id', cab).order('date', { ascending: false }).limit(9)).then(function (r) { if (!r || r.error) { m.at = Date.now() - 90000; return; } m.wbHist = r.data || m.wbHist || []; m.bal = m.wbHist[0] || m.bal; paint(); }).catch(function () { m.at = Date.now() - 90000; /* баланс не пришёл: повторим через 30 секунд, а не через 2 минуты */ });
            // WB: снимки баланса по часам (журнал wb-balance-log, 8 дней)
            Promise.resolve(sb.from('wb_balance_log').select('at,current,delta').eq('cabinet_id', cab).order('at', { ascending: false }).limit(220)).then(function (r) { m.wbLog = r && r.data || m.wbLog || []; paint(); }).catch(function () {});
            // Ozon: снимки баланса по часам (журнал ozon-balance-log, 8 дней), ближайшая выплата и курс.
            Promise.resolve(sb.from('ozon_balance_log').select('at,closing,delta,diff').eq('cabinet_id', cab).order('at', { ascending: false }).limit(220)).then(function (r) { m.ozLog = r && r.data || m.ozLog || []; paint(); }).catch(function () {});
            Promise.resolve(sb.from('ozon_cashflow').select('period_begin,period_end,eb:detail->>end_balance_amount').eq('cabinet_id', cab).order('period_end', { ascending: false }).limit(8)).then(function (r) {
                if (!r || r.error) return; // сбой не стирает уже известную выплату
                var raw = (r.data || []).filter(function (x) { return x.eb != null; });
                m.ozPays = raw; paint();
                // Сумма выплаты Ozon фиксируется на начало следующего периода (opening на день после конца): поздние начисления в отчёте её не меняют (владелец, 5 декабря 2026: кабинет 971 962 с).
                Promise.resolve(sb.from('ozon_balance_daily').select('d,opening').eq('cabinet_id', cab).order('d', { ascending: false }).limit(70)).then(function (b) {
                    var rows = b && b.data || []; if (!rows.length) return;
                    m.ozPays = raw.map(function (x) { var n = addDays(x.period_end, 1), op = rows.filter(function (o) { return String(o.d).slice(0, 10) === n && o.opening != null && n.slice(8) === '01'; /* opening это начало месяца, 16-го он от прошлой выплаты */ })[0]; return op ? { period_begin: x.period_begin, period_end: x.period_end, eb: String(op.opening) } : x; }); paint();
                }).catch(function () {});
            }).catch(function () {});
            Promise.resolve(sb.from('exchange_rates').select('rate').eq('pair', 'RUB_KGS').order('date', { ascending: false }).limit(1)).then(function (r) { var v = r && r.data && r.data[0]; if (v) { m.rate = Number(v.rate); paint(); } }).catch(function () {});
            Promise.resolve(sb.rpc('rnp_cabinet_payouts', { p_cabinet: cab, p_weeks: 8 })).then(function (r) {
                var today = iso(new Date()), list = (r && r.data || []).filter(function (p) { return p.closed && String(p.pay_date) >= today; }).sort(function (a, b) { return String(a.pay_date).localeCompare(String(b.pay_date)); });
                if (!r || r.error) return; // ошибка не должна стирать уже известную ближайшую выплату
                m.next = list[0] || null; m.pays = r.data || []; paint();
            }).catch(function () {});
        }
        function loadAdBalance() {
            var cab = cabId(); if (!cab || !allowed('advertising') || typeof callWbProxy !== 'function') return;
            var m = S.money[cab] || (S.money[cab] = { at: 0 });
            if (Date.now() - (m.advAt || 0) < 300000) return;
            m.advAt = Date.now();
            Promise.resolve(callWbProxy('advert_balance', {}, cab)).then(function (res) {
                var b = res && root.NrAdBal ? root.NrAdBal.wallet(res).all : null; if (b != null) { m.adv = Number(b); paint(); }
            }).catch(function () {});
        }
        // ===== Остатки: коротко (владелец, 3 декабря 2026, макет «Телефон: весь дашборд»): итог, полоса долей WB и Ozon, две цифры. Подробности в окне. =====
        function stockData() {
            var rows, tot;
            try { rows = _dashStockByWarehouse; tot = _dashStockTotals; } catch (e) { return null; }
            if (!rows || !rows.length || !tot || !(tot.total > 0)) return null;
            var d = { rows: rows, wb: 0, oz: 0, fbo: 0, fbs: 0 };
            rows.forEach(function (w) { var q = Number(w.qty) || 0; if (/^Ozon\b/i.test(String(w.warehouse_name || ''))) d.oz += q; else d.wb += q; if (w.scheme === 'fbs') d.fbs += q; else d.fbo += q; });
            d.total = d.wb + d.oz; return d;
        }
        function stockCard() {
            var d = stockData(); if (!d) return '';
            var mode = root.NrMp && root.NrMp.get ? root.NrMp.get() : 'wb', total = mode === 'all' ? d.total : mode === 'ozon' ? d.oz : d.wb, pw = d.total ? d.wb / d.total * 100 : 0, c = '';
            if (mode === 'all') {
                c = '<div class="nmd-st-bar"><i style="width:' + pw.toFixed(1) + '%;background:var(--wb,#8b3dff)"></i><i style="width:' + (d.total ? 100 - pw : 0).toFixed(1) + '%;background:var(--oz,#005bff)"></i></div><div class="nmd-st-grid nmd-st-two">' +
                    '<div><span><u style="background:var(--wb,#8b3dff)"></u>Wildberries</span><b>' + fmt(d.wb) + '</b></div><div><span><u style="background:var(--oz,#005bff)"></u>Ozon</span><b>' + fmt(d.oz) + '</b></div></div>';
            }
            return '<div data-nmd="sheet:stock" class="nmd-card nmd-stock"><div class="nmd-lbl">Остатки' + (mode === 'all' ? ' · вместе' : mode === 'ozon' ? ' · Ozon' : ' · Wildberries') + '</div><span class="nmd-st-arrow">↗</span><div class="nmd-big">' + fmt(total) + ' <small>шт.</small></div>' + c + (mode === 'ozon' ? '' : '<div class="nmd-sm">Хватит на ' + (root.NrTurn ? root.NrTurn.text(d.wb) : '—') + ' (WB)</div>') + '</div>';
        }
        // ===== Баланс WB и Ozon одной карточкой и окна по нажатию (владелец, 3 декабря 2026) =====
        // Ozon «к выводу» в сомах: в кабинете Ozon за 16–30 нояб показано 971 962 с при балансе отчёта 937 393,04 ₽; формула кабинета нам не известна, пока считаем с этим коэффициентом.
        var PAY_RATE = 971962 / 937393.04; // выплата 15 декабря 2026; будущие: курс НБКР минус 1,7%, как в nr-term.js
        function avail() { var a = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : null; return a || { wb: true, ozon: true }; }
        function dm(d) { var x = String(d || '').slice(0, 10); return x ? x.slice(8, 10) + '.' + x.slice(5, 7) : ''; }
        var MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
        function dmon(d) { var x = String(d || '').slice(0, 10); return x ? Number(x.slice(8, 10)) + ' ' + MON[Number(x.slice(5, 7)) - 1] : ''; }
        function addDays(d, n) { var t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
        function pill(cls, t) { return '<span class="nmd-bpill ' + cls + '">' + esc(t) + '</span>'; }
        function ozNow(M) { return M.ozLog && M.ozLog.length ? M.ozLog[0] : null; }
        function ozHourDelta(M) {
            var l = M.ozLog || []; if (l.length < 2) return null;
            var now = new Date(l[0].at).getTime(), prev = null;
            for (var i = 1; i < l.length; i++) { if (now - new Date(l[i].at).getTime() >= 50 * 60000) { prev = l[i]; break; } }
            return prev ? Number(l[0].closing) - Number(prev.closing) : null;
        }
        function ozNext(M) {
            var today = iso(new Date()), l = (M.ozPays || []).map(function (x) { return { end: String(x.period_end).slice(0, 10), begin: String(x.period_begin).slice(0, 10), eb: Number(x.eb), pay: addDays(x.period_end, 15) }; });
            var f = l.filter(function (x) { return x.pay >= today; }).sort(function (a, b) { return a.pay.localeCompare(b.pay); });
            return f[0] || null;
        }
        // «Долг ФФ» на телефоне (владелец, 5 декабря 2026, «в дашборд добавить мобильный»): читаем уже посчитанную карточку #ff-sum (её считает nr-ff.js),
        // нажатие и кнопки «Оплата» / «Услуги» работают через те же data-ff, что и на ПК.
        function ffCard() {
            var host = $('#ff-sum'); if (!host) return '';
            var pay = host.querySelector('.ff-pay');
            var big = pay && pay.firstChild ? String(pay.firstChild.textContent).trim() : '', un = ((host.querySelector('.ff-un') || {}).textContent || '').trim();
            // Каркас карточки с первого кадра (размытая заглушка), цифры подставляются без сдвига остального.
            if (!/\d/.test(big)) return '<div class="nmd-card nmd-ffc nmd-ffsk"><div class="nmd-lbl">Долг ФФ</div><div class="nmd-big">0 000 000 <small>сом</small></div><div class="nmd-sm">0 000 000 ₽</div><div class="nmd-ffb"><button type="button">Оплата</button><button type="button">Услуги</button></div></div>';
            var som = ((host.querySelector('.ff-som') || {}).textContent || '').trim(), warn = !!host.querySelector('.ff-warn');
            return '<div data-ff="open" class="nmd-card nmd-ffc"><div class="nmd-lbl">Долг ФФ</div><div class="nmd-big">' + esc(big) + ' <small>' + esc(un) + '</small></div>' + (som ? '<div class="nmd-sm">' + esc(som) + '</div>' : '') +
                (host.querySelector('.ff-btns') ? '<div class="nmd-ffb"><button type="button" data-ff="openpay">Оплата</button><button type="button" data-ff="openextra">Услуги</button></div>' : '') + (warn ? '<div class="nmd-sm nmd-ffw">Нет цены у части заказов или коробов</div>' : '') + '</div>';
        }
        function balCard(M) {
            var av = avail(), wbOn = av.wb !== false && !!M.bal, oz = ozNow(M), ozOn = av.ozon !== false && !!oz;
            if (!wbOn && !ozOn) return '';
            var wbc = '', ozc = '', rate = M.rate || 0, total = 0;
            if (wbOn) {
                var h = M.wbHist || [], pv = h[1] && Number(h[1].current) > 0 ? (Number(h[0].current) - Number(h[1].current)) / Number(h[1].current) * 100 : null;
                var nx = M.next, nl = nx ? 'К выводу · ' + dmon(nx.pay_date) : 'Доступно к выводу', nv = nx ? fmt(nx.to_withdraw) : (M.bal.for_withdraw != null ? fmt(M.bal.for_withdraw) : '—');
                var ns = nx ? 'за ' + dm(nx.week_start) + '–' + dm(nx.week_end) + ', закрытая неделя, как в РНП' : '';
                total += Number(M.bal.current) || 0;
                wbc = '<div class="nmd-bcol"><div class="nmd-lbl"><u style="background:var(--wb,#8b3dff)"></u>Wildberries</div><div class="nmd-bbig">' + fmt(M.bal.current) + ' <small>сом</small></div>' +
                    (pv != null ? pill(pv >= 0 ? 'up' : 'dn', (pv >= 0 ? '+' : '−') + Math.abs(pv).toFixed(1).replace('.', ',') + '% за день') : '') +
                    '<div data-nmd="sheet:pay" class="nmd-bpay"><div class="nmd-lbl">' + esc(nl) + ' ›</div><div class="nmd-bmid">' + nv + ' <small>сом</small></div>' + (ns ? '<div class="nmd-bsub">' + esc(ns) + '</div>' : '') + '</div></div>';
            }
            if (ozOn) {
                var dl = ozHourDelta(M), pn = ozNext(M);
                total += rate ? Number(oz.closing) * rate : 0;
                ozc = '<div class="nmd-bcol"><div class="nmd-lbl"><u style="background:var(--oz,#005bff)"></u>Ozon</div><div class="nmd-bbig">' + fmt(Number(oz.closing)) + ' <small>₽</small></div>' +
                    (dl != null ? pill(dl >= 0 ? 'up' : 'dn', (dl >= 0 ? '+' : '−') + fmt(Math.abs(dl)) + ' за час') : '') +
                    (pn ? '<div data-nmd="sheet:pay:oz" class="nmd-bpay"><div class="nmd-lbl">К выводу · ' + esc(dmon(pn.pay)) + ' ›</div><div class="nmd-bmid">' + '≈ ' + fmt(pn.eb * (rate ? rate * 0.983 : PAY_RATE)) + ' <small>с</small></div><div class="nmd-bsub">за ' + dm(pn.begin) + '–' + dm(pn.end) + '</div></div>' : '') + '</div>';
            }
            var both = wbOn && ozOn;
            return '<div data-nmd="sheet:bal" class="nmd-card nmd-bal2"><span class="nmd-st-arrow">↗</span><div class="nmd-lbl">Баланс</div><div class="nmd-bgrid' + (both ? '' : ' one') + '">' + wbc + ozc + '</div>' +
                (both && rate ? '<div class="nmd-btot"><span class="nmd-lbl">Всего в сомах</span><b>≈ ' + fmt(total) + '</b></div>' : '') + '</div>';
        }
        // --- окна ---
        var SH = { open: null, plat: 'wb', daily: {}, dayKey: null };
        function closeSheet() { var o = doc.getElementById('nrx-ov'); if (o) o.remove(); SH.open = null; }
        function openSheet(kind, arg) {
            closeSheet(); SH.open = kind; SH.arg = arg || null;
            var o = doc.createElement('div'); o.id = 'nrx-ov'; o.className = 'nrx-ov'; o.setAttribute('data-nr-blur', '');
            o.innerHTML = '<div class="nrx-sh" role="dialog" aria-modal="true"><div class="nrx-grab"></div><button type="button" class="nrx-x" data-nrx="close" aria-label="Закрыть">×</button><div class="nrx-body" id="nrx-body"></div></div>';
            o.addEventListener('click', function (e) {
                if (e.target === o || (e.target.closest && e.target.closest('[data-nrx="close"]'))) { closeSheet(); return; }
                var a = e.target.closest && e.target.closest('[data-nrx]'); if (!a) return;
                var p = a.getAttribute('data-nrx').split(':');
                if (p[0] === 'plat') { SH.plat = p[1]; SH.dayKey = null; fillSheet(); }
                else if (p[0] === 'day') { SH.dayKey = SH.dayKey === p[1] ? null : p[1]; fillSheet(); }
                else if (p[0] === 'smode') { SH.stockMode = p[1]; fillSheet(); }
                else if (p[0] === 'goto') { closeSheet(); if (root.showTab) root.showTab(p[1]); }
            });
            doc.body.appendChild(o); fillSheet(); loadSheetData();
        }
        doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SH.open) closeSheet(); });
        function loadSheetData() {
            var cab = cabId(); if (!cab || !root.NrFin || !root.NrFin.loadDaily) return;
            var c = SH.daily[cab]; if (c && Date.now() - c.at < 300000) return;
            var to = addDays(iso(new Date()), -1), from = addDays(to, -6);
            Promise.resolve(root.NrFin.loadDaily(cab, from, to)).then(function (rows) { SH.daily[cab] = { at: Date.now(), rows: rows }; if (SH.open === 'bal') fillSheet(); }).catch(function () { SH.daily[cab] = { at: Date.now(), rows: [], err: true }; if (SH.open === 'bal') fillSheet(); });
        }
        function sgn(n) { return (n < 0 ? '−' : '+') + fmt(Math.abs(n)); }
        function trendSvg(vals, col) {
            if (vals.length < 2) return '';
            var mx = Math.max.apply(0, vals.concat([0])), mn = Math.min.apply(0, vals.concat([0])), r = (mx - mn) || 1, z = 95 - ((0 - mn) / r) * 80, step = 330 / (vals.length - 1);
            var pts = vals.map(function (v, i) { return (i * step).toFixed(1) + ',' + (95 - ((v - mn) / r) * 80).toFixed(1); }).join(' ');
            return '<svg viewBox="0 0 330 110" width="100%" class="nrx-svg"><line x1="0" y1="' + z.toFixed(1) + '" x2="330" y2="' + z.toFixed(1) + '" stroke="currentColor" opacity=".25" stroke-dasharray="3 3"/><polyline fill="none" stroke="' + col + '" stroke-width="2.4" points="' + pts + '"/>' +
                vals.map(function (v, i) { return '<circle cx="' + (i * step).toFixed(1) + '" cy="' + (95 - ((v - mn) / r) * 80).toFixed(1) + '" r="' + (v < 0 ? 4 : 2.6) + '" fill="' + (v < 0 ? 'var(--red,#dc2626)' : col) + '"/>'; }).join('') + '</svg>';
        }
        var OZ_WHY = { sales: 'Продажи', service_discount: 'скидки Ozon', logistics: 'логистика', reverse_logistics: 'обратная логистика', cross_docking: 'кросс-докинг', pay_per_click: 'клики', display_advertising_placement: 'медийная реклама', promotion_with_cost_per_order: 'оплата за заказ', returns: 'возвраты', analytics_pro: 'аналитика', seller_bonuses_mailing: 'бонусы продавца', accelerated_review_collection: 'отзывы за баллы' };
        function ozWhy(diff) {
            var out = []; (diff || []).forEach(function (x) {
                var k = String(x.key || ''); if (!/^cashflows\./.test(k) || /amount_details|\.revenue$/.test(k) || !/\.amount$/.test(k)) return;
                var seg = k.split('.'), nm = seg[seg.length - 2]; if (nm === 'sales' || nm === 'returns') nm = nm; out.push([OZ_WHY[nm] || nm, Number(x.delta) || 0]);
            });
            out.sort(function (a, b) { return Math.abs(b[1]) - Math.abs(a[1]); });
            return out.slice(0, 4).filter(function (x) { return Math.abs(x[1]) >= 1; }).map(function (x) { return x[0] + ' ' + sgn(x[1]); }).join(', ');
        }
        function platTabs(av) {
            if (!(av.wb !== false && av.ozon !== false)) return '';
            return '<div class="nrx-tabs"><button type="button" data-nrx="plat:wb" class="' + (SH.plat === 'wb' ? 'on' : '') + '">Wildberries</button><button type="button" data-nrx="plat:oz" class="' + (SH.plat === 'oz' ? 'on' : '') + '">Ozon</button></div>';
        }
        function sheetBal() {
            var cab = cabId(), M = S.money[cab] || {}, av = avail(), d = SH.daily[cab], plat = SH.plat;
            if (av.wb === false) plat = 'oz'; if (av.ozon === false) plat = 'wb'; SH.plat = plat;
            var rows = d && d.rows || [], key = plat === 'wb' ? 'wb' : 'oz', cur = plat === 'wb' ? 'сом' : 'сом', col = plat === 'wb' ? 'var(--wb,#8b3dff)' : 'var(--oz,#005bff)';
            var list = rows.filter(function (r) { return r[key]; }).slice().reverse();
            var h = '<div class="nmd-lbl">Баланс · ' + (plat === 'wb' ? 'Wildberries' : 'Ozon') + '</div>' + platTabs(av);
            if (SH.dayKey) {
                var day = SH.dayKey, r0 = rows.filter(function (r) { return r.d === day; })[0], hrs = [];
                var L = ((plat === 'oz' ? M.ozLog : M.wbLog) || []).slice().sort(function (a, b) { return new Date(a.at) - new Date(b.at); });
                L.forEach(function (x) { var t = new Date(x.at), ld = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); if (ld === day) hrs.push({ t: ('0' + t.getHours()).slice(-2) + ':00', dl: Number(x.delta) || 0, why: plat === 'oz' ? ozWhy(x.diff) : 'баланс ' + fmt(Number(x.current)) + ' сом' }); });
                hrs.reverse();
                h += '<div class="nrx-back" data-nrx="day:' + day + '">‹ все дни</div><div class="nrx-ttl">' + esc(dmon(day)) + ' по часам</div>';
                if (!hrs.length) h += '<div class="nrx-note">' + (plat === 'wb' ? 'Почасовой журнал баланса WB ведётся с 3 декабря, раньше записей нет' + (r0 && r0.wb ? '. Итог дня: к выводу ' + sgn(r0.wb.net) + ' сом, чистая прибыль ' + sgn(r0.wb.profit) + ' сом' : '') : 'Для этого дня почасовых записей нет: журнал хранит 8 последних дней') + '.</div>';
                else h += hrs.map(function (x) { return '<div class="nrx-r nrx-r2"><span class="nrx-t">' + x.t + '</span><span class="nrx-w">' + esc(x.why || '—') + '</span><b class="' + (x.dl < 0 ? 'dn' : 'up') + '">' + sgn(x.dl) + '</b></div>'; }).join('') + '<div class="nrx-note">' + (plat === 'oz' ? 'Суммы в рублях (баланс Ozon).' : 'Суммы в сомах, изменение баланса за час.') + ' Красным часы с минусом.</div>';
                return h;
            }
            if (!d) return h + '<div class="nrx-note">Считаю по дням…</div>';
            if (!list.length) return h + '<div class="nrx-note">' + (d.err ? 'Не получилось загрузить, закройте окно и откройте снова.' : 'За последние 7 дней данных нет.') + '</div>';
            var sumN = list.reduce(function (a, r) { return a + r[key].net; }, 0), sumP = list.reduce(function (a, r) { return a + r[key].profit; }, 0);
            h += '<div class="nrx-sum"><div><div class="nmd-lbl">К выводу за 7 дней</div><b>' + fmt(sumN) + ' ' + cur + '</b></div><div><div class="nmd-lbl">Чистая прибыль</div><b class="' + (sumP < 0 ? 'dn' : 'up') + '">' + sgn(sumP) + ' ' + cur + '</b></div></div>' + trendSvg(list.slice().reverse().map(function (r) { return r[key].net; }), col) +
                '<div class="nrx-r nrx-hd"><span class="nrx-t">День</span><span class="nrx-w">К выводу</span><b>Чистая</b></div>' +
                list.map(function (r) { return '<div class="nrx-r" data-nrx="day:' + r.d + '"><span class="nrx-t">' + esc(dmon(r.d)) + '</span><b class="nrx-w ' + (r[key].net < 0 ? 'dn' : '') + '">' + (r[key].net < 0 ? '−' : '') + fmt(Math.abs(r[key].net)) + ' ' + cur + '</b><b class="' + (r[key].profit < 0 ? 'dn' : 'up') + '">' + sgn(r[key].profit) + '</b></div>'; }).join('') +
                '<div class="nrx-note">«К выводу» это сколько за день копится к выплате: продажи минус комиссия, логистика, хранение, штрафы' + (plat === 'oz' ? ', реклама' : '') + ' и налог. Чистая прибыль после себестоимости. Нажмите на день: по часам.</div>';
            return h;
        }
        function sheetPay() {
            var cab = cabId(), M = S.money[cab] || {}, av = avail(), plat = SH.arg === 'oz' ? 'oz' : (av.wb === false ? 'oz' : SH.plat), today = iso(new Date());
            if (SH.arg === 'oz') SH.plat = 'oz';
            var h = '<div class="nmd-lbl">История выводов</div>' + platTabs(av) + '<button type="button" class="nrx-plan" data-payplan>План вывода</button>', rows = [];
            if (SH.plat === 'wb' && av.wb !== false) {
                rows = (M.pays || []).slice().sort(function (a, b) { return String(b.pay_date).localeCompare(String(a.pay_date)); }).map(function (x) {
                    var paid = String(x.pay_date) < today, st = paid ? 'выплачено' : (x.closed ? 'ожидает' : 'неделя идёт');
                    return [dmon(x.pay_date), fmt(x.to_withdraw) + ' сом', st, paid ? 'up' : (x.closed ? '' : 'mute'), 'за ' + dm(x.week_start) + '–' + dm(x.week_end)];
                });
            } else {
                rows = (M.ozPays || []).map(function (x) { var pay = addDays(x.period_end, 15), paid = pay < today; return [dmon(pay), fmt(Number(x.eb) * (paid || !M.rate ? PAY_RATE : M.rate * 0.983)) + ' с', paid ? 'выплачено' : 'ожидает', paid ? 'up' : '', 'за ' + dm(x.period_begin) + '–' + dm(x.period_end)]; });
            }
            if (!rows.length) return h + '<div class="nrx-note">Выплат пока нет.</div>';
            return h + rows.map(function (r) { return '<div class="nrx-r nrx-r3"><span class="nrx-t">' + esc(r[0]) + '</span><span class="nrx-w"><b>' + esc(r[1]) + '</b><em>' + esc(r[4]) + '</em></span><b class="' + r[3] + '">' + esc(r[2]) + '</b></div>'; }).join('') +
                '<div class="nrx-note">Дата слева: плановая выплата. ' + (SH.plat === 'wb' ? 'По отчёту WB, как «К выводу» в РНП.' : 'Сумма в сомах как в кабинете Ozon, считаем по отчёту Ozon.') + '</div>';
        }
        function sheetStock() {
            var d = stockData(); if (!d) return '<div class="nrx-note">Остатков пока нет.</div>';
            var mode = SH.stockMode || (root.NrMp && root.NrMp.get ? root.NrMp.get() : 'all'); if (mode !== 'wb' && mode !== 'ozon') mode = 'all';
            var rows = d.rows.filter(function (w) { var oz = /^Ozon\b/i.test(String(w.warehouse_name || '')); return mode === 'all' || (mode === 'ozon') === oz; });
            var wb = 0, oz = 0, fbo = 0, fbs = 0; rows.forEach(function (w) { var q = Number(w.qty) || 0; if (/^Ozon\b/i.test(String(w.warehouse_name || ''))) oz += q; else wb += q; if (w.scheme === 'fbs') fbs += q; else fbo += q; });
            var tot = wb + oz, pw = tot ? wb / tot * 100 : 0, list = rows.filter(function (w) { return Number(w.qty) > 0; }).sort(function (a, b) { return b.qty - a.qty; }), mx = list.length ? list[0].qty : 1;
            var tb = function (k, l) { return '<button type="button" data-nrx="smode:' + k + '" class="' + (mode === k ? 'on' : '') + '">' + l + '</button>'; };
            return '<div class="nmd-lbl">Остатки</div><div class="nrx-tabs">' + tb('all', 'Вместе') + tb('wb', 'Wildberries') + tb('ozon', 'Ozon') + '</div><div class="nrx-big">' + fmt(tot) + ' <small>шт.</small></div>' +
                (mode === 'all' ? '<div class="nmd-st-bar"><i style="width:' + pw.toFixed(1) + '%;background:var(--wb,#8b3dff)"></i><i style="width:' + (tot ? 100 - pw : 0).toFixed(1) + '%;background:var(--oz,#005bff)"></i></div>' : '') +
                '<div class="nrx-two"><div><span>FBO</span><b>' + fmt(fbo) + '</b></div><div><span>FBS</span><b>' + fmt(fbs) + '</b></div></div><div class="nmd-lbl" style="margin-top:12px">По складам</div>' +
                list.map(function (w) { var o = /^Ozon\b/i.test(String(w.warehouse_name || '')); return '<div class="nrx-wh"><div><span><u style="background:' + (o ? 'var(--oz,#005bff)' : 'var(--wb,#8b3dff)') + '"></u>' + esc(w.warehouse_name) + '<em>' + (w.scheme === 'fbs' ? 'FBS' : 'FBO') + '</em></span><i style="width:' + Math.max(3, Math.round(w.qty / mx * 100)) + '%;background:' + (o ? 'var(--oz,#005bff)' : 'var(--wb,#8b3dff)') + '"></i></div><b>' + fmt(w.qty) + '</b></div>'; }).join('') +
                '<div data-nrx="goto:goods-groups" class="nrx-more">Страница остатков ›</div>';
        }
        function fillSheet() { var b = doc.getElementById('nrx-body'); if (!b) return; b.innerHTML = SH.open === 'bal' ? sheetBal() : SH.open === 'pay' ? sheetPay() : sheetStock(); }
        function build() {
            var cab = cabId(), M = S.money[cab] || {};
            var t = { orders: ['#m-orders-sum', '#m-orders-count', '#trend-m-orders-sum', 'spark-orders'], sales: ['#m-sales-sum', '#m-sales-count', '#trend-m-sales-sum', 'spark-sales'], profit: ['#m-profit', '#m-margin', '#trend-m-profit', 'spark-profit'] }[S.tab];
            var big = txt(t[0]), sub = txt(t[1]);
            if (!ok(big)) return null;
            var h = '';
            var tb = function (k, l) { return '<span data-nmd="tab:' + k + '" class="nmd-pill ' + (S.tab === k ? 'on' : '') + '">' + l + '</span>'; };
            // Верхняя карточка «Заказы / Выкупы / Прибыль» убрана: заказы и выкупы теперь в блоке #nr-ob (владелец, 1 декабря 2026).
            // Ряд кнопок теперь отдельный статичный блок #nr-tiles под графиком (владелец, 3 декабря 2026); «Штрафы» убраны из ряда.
            var pen = num(txt('#m-dash-penalty'));
            h += '<div class="nmd-sheet">';
            var prof = txt('#pnl-profit'), marg = txt('#pnl-margin'), roi = pctTxt(txt('#m-roi'));
            h += '<div class="nmd-card nmd-green"><div class="nmd-lbl">Операц. прибыль</div><div class="nmd-big">' + esc(ok(prof) ? prof : '—') + '</div><div class="nmd-sm">' + (ok(marg) ? 'маржа ' + esc(marg) : '') + (ok(roi) ? ' · ROI ' + esc(roi) : '') + '</div></div>';
            if (!viewer()) h += balCard(M);
            h += ffCard();
            var ordSum = num(txt('#m-orders-sum')), adsTxt = txt('#m-ads'), ads = num(adsTxt), drr = ordSum > 0 && isFinite(ads) ? ads / ordSum * 100 : NaN, d = days();
            if (M.adv != null) {
                var perDay = isFinite(ads) && d ? ads / d : 0, left = perDay > 0 ? M.adv / perDay : null;
                h += '<div class="nmd-card nmd-adbal"><div><div class="nmd-lbl">Баланс рекламы</div><div class="nmd-mid">' + fmt(M.adv) + ' <small>сом</small></div>' +
                    (left != null ? '<div class="nmd-sm">расход ≈ ' + fmt(perDay) + ' в день · хватит на <b class="' + (left < 3 ? 'nmd-neg' : '') + '">' + (left < 10 ? left.toFixed(1).replace('.', ',') : Math.round(left)) + ' дн.</b></div>' : '') + '</div>' +
                    '<div data-nmd="go:advertising" class="nmd-btn">+ Пополнить</div></div>';
            }
            h += stockCard();
            // «Куда уходит выручка» убрана с дашборда (владелец, 5 декабря 2026): юнит-экономика живёт отдельно в «РНП → Товары»
            var at = [];
            // штрафы теперь отдельной страницей (кнопка «Штрафы»), в «Требует внимания» их нет
            if (isFinite(drr) && drr > 12) at.push([ICON.chart, 'ДРР ' + drr.toFixed(1).replace('.', ',') + '%', 'выше цели 12%', tag('o', 'проверить')]);
            if (M.adv != null && isFinite(ads) && d && ads / d > 0 && M.adv / (ads / d) < 3) at.push([ICON.ad, 'Баланс рекламы заканчивается', 'пополните, чтобы РК не встали', tag('r', 'пополнить')]);
            h += '<div class="nmd-card"><div class="nmd-row"><b>Требует внимания</b>' + (at.length ? tag('r', String(at.length)) : tag('g', 'всё хорошо')) + '</div>' +
                at.map(function (x) { return '<div class="nmd-att"><span>' + x[0] + '</span><div><b>' + esc(x[1]) + '</b><div class="nmd-lbl">' + esc(x[2]) + '</div></div>' + x[3] + '</div>'; }).join('') + '</div>';
            return h;
        }
        // Пока не пришли первые цифры, держим скелет не дольше ~9 с: если за это время build() так и не
        // собрался (на этот период и правда нечего показать, не просто «ещё грузится»), честно говорим
        // об этом вместо вечных пустых полосок — по тому же правилу, что и везде на сайте.
        // Только если сервер ответил (nrDashAnswered): сбой это не «нет данных», его показывает loadFromDB.
        var EMPTY_TIMEOUT = 9000;
        function paint() {
            var tab = $('#tab-dashboard'); if (!tab) return;
            if (!mq.matches) { tab.classList.remove('nmd-on'); return; }
            var host = $('#nr-md');
            if (!host) { host = doc.createElement('div'); host.id = 'nr-md'; host.className = 'nmd'; var ob = $('#nr-tiles'); if (ob && ob.parentNode === tab) ob.after(host); else tab.insertBefore(host, tab.firstChild); }
            var h = build();
            if (h == null) {
                if (S.emptySince == null) S.emptySince = Date.now();
                if (!host.innerHTML) host.innerHTML = '<div class="nmd-card nmd-skel"></div><div class="nmd-card nmd-skel"></div>';
                else if (host.querySelector('.nmd-skel') && root.nrDashAnswered && root.nrDashAnswered === cabId() && Date.now() - S.emptySince > EMPTY_TIMEOUT) {
                    host.innerHTML = '<div class="nmd-card nmd-empty-msg">Нет данных за этот период.<br>Попробуйте другой диапазон дат или кабинет.</div>';
                }
                tab.classList.add('nmd-on');
                return;
            }
            S.emptySince = null;
            syncTiles();
            if (h !== S.last) { S.last = h; host.innerHTML = h; }
            tab.classList.add('nmd-on');
        }
        function syncTiles() { var t = $('#nr-tiles'); if (!t) return; t.querySelectorAll('.nmd-tile').forEach(function (n) { n.hidden = !allowed(n.getAttribute('data-tab')); }); }
        var tmr = null;
        function later() { clearTimeout(tmr); tmr = setTimeout(function () { paint(); if (mq.matches) { loadMoney(); loadAdBalance(); } }, 160); } // на ПК этого экрана нет, запросов не шлём
        // Пока держим скелет — больше ничего в DOM может и не измениться (нет данных на этот период),
        // а наблюдатель ниже молчит без мутаций. Перепроверяем сами, чтобы таймаут выше вообще сработал.
        setInterval(function () { if (S.emptySince != null && !document.hidden) paint(); }, 2000);
        doc.addEventListener('click', function (e) {
            var a = e.target.closest && e.target.closest('#nr-md [data-nmd], #nr-tiles [data-nmd]'); if (!a) return;
            var p = a.getAttribute('data-nmd').split(':');
            if (p[0] === 'go') { if (p[1] === 'planfact' && root.nrOpenRnp) root.nrOpenRnp('planfact'); else if (p[1] === 'rnp-prices' && root.nrOpenRnp) root.nrOpenRnp('prices'); else if (root.showTab) root.showTab(p[1]); }
            else if (p[0] === 'sheet') { openSheet(p[1], p[2]); }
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
    /* ПК, тачпад и колесо (владелец, 28 декабря 2026): таблица едет либо вверх-вниз, либо вбок, наискосок не уезжает.
       Направление берём по первым 4 пикселям жеста и держим до паузы; явно повели в другую сторону, переключаемся.
       Двигаем таблицу сами с первого события: если первое отдать браузеру, остальной жест он уже не даёт отменить и
       уводит её вбок. Колесо мыши (крупные равные шаги по одной оси) оставляем браузеру: у него оно плавное.
       За левый и правый край не тянем, чтобы браузер не листал историю назад. */
    (function () {
        if (!doc || !doc.addEventListener) return;
        var axis = '', at = 0, turn = 0, sx = 0, sy = 0, v = null, held = null;
        function box(n, x) {
            for (; n && n !== doc.documentElement && n.nodeType === 1; n = n.parentNode) {
                if (x ? n.scrollWidth <= n.clientWidth + 1 : n.scrollHeight <= n.clientHeight + 1) continue;
                var cs = root.getComputedStyle(n);
                if (/(auto|scroll)/.test(x ? cs.overflowX : cs.overflowY)) return n;
            }
            return null;
        }
        /** Блок, который ещё может ехать по вертикали в эту сторону: таблица, а у её края страница (если блок это не запретил). */
        function vert(n, d) {
            for (n = box(n, false); n; n = box(n.parentNode, false)) {
                if (d < 0 ? n.scrollTop > 0 : n.scrollTop < n.scrollHeight - n.clientHeight - 1) return n;
                if (/contain|none/.test(root.getComputedStyle(n).overscrollBehaviorY)) return n;
            }
            return doc.scrollingElement;
        }
        function mouse(e) { var w = Math.abs(e.wheelDeltaY || e.wheelDeltaX || 0); return !(e.deltaX && e.deltaY) && w >= 120 && w % 120 === 0; }
        doc.addEventListener('wheel', function (e) {
            if (e.defaultPrevented || e.ctrlKey || e.metaKey || !e.deltaX && !e.deltaY) return;
            var now = Date.now(), ax = Math.abs(e.deltaX), ay = Math.abs(e.deltaY), want = ax > ay ? 'x' : 'y';
            if (now - at > 160) { axis = ''; turn = sx = sy = 0; v = held = null; }
            at = now;
            var h = box(e.target, true);
            if (!h) return;
            var k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, dx = e.deltaX * k, dy = e.deltaY * k;
            if (!axis) {
                sx += dx; sy += dy;
                if (Math.max(Math.abs(sx), Math.abs(sy)) < 4) { if (e.cancelable) e.preventDefault(); return; }
                axis = Math.abs(sx) > Math.abs(sy) ? 'x' : 'y'; dx = sx; dy = sy; held = { n: h, l: h.scrollLeft };
            } else if (want === axis || Math.max(ax, ay) < 2 * Math.min(ax, ay)) turn = 0;
            else if (++turn >= 4 || Math.max(ax, ay) > 20 && Math.max(ax, ay) > 6 * Math.min(ax, ay)) { axis = want; turn = 0; v = null; held = { n: h, l: h.scrollLeft }; }
            if (!e.cancelable || mouse(e)) return;
            e.preventDefault();
            if (axis === 'x') h.scrollBy({ left: dx, behavior: 'instant' });
            else if (dy) { v = v || vert(e.target, dy); if (v) v.scrollBy({ top: dy, behavior: 'instant' }); }
        }, { passive: false });
        // Жест, который браузер всё же ведёт сам: сдвиг вбок возвращаем
        doc.addEventListener('scroll', function (e) {
            if (axis === 'y' && held && e.target === held.n && Date.now() - at < 160 && held.n.scrollLeft !== held.l) held.n.scrollLeft = held.l;
        }, { passive: true, capture: true });
    })();
    root.NrMotion = { shake: shake, count: count, slot: slot, pill: pill, hold: hold, copy: copy, drag: drag, confetti: confetti };
})(typeof window !== 'undefined' ? window : globalThis);
