/* Дашборд: блок «Заказы и выкупы по дням» (владелец, 1 декабря 2026, макеты «Заказы и выкупы по дням» ПК и телефон).
   Одно место для заказов и выкупов: вкладки «Заказано / Выкуплено», выбор периода (7, 14, 28 дней и календарь),
   график по дням, итог по WB и Ozon. Период общий с дашбордом (activeDateFrom / activeDateTo), площадки берутся из переключателя NrMp.
   Каркас блока лежит в dashboard.html и виден с первого кадра (высоты фиксированы, цифры размыты); данные берутся из кэша на устройстве
   и обновляются в фоне без перерисовки каркаса. Заказы WB: wb_orders, выкупы WB: wb_sales; заказы Ozon: ozon_postings (без отменённых),
   выкупы Ozon: отправления со статусом delivered по дате заказа. Дни считаются по Бишкеку (UTC+6). */
(function (root) {
    'use strict';
    var doc = root.document;
    var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    var MONTHS_N = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    var S = { k: 'o', sel: -1, rows: null, key: '', menu: false, pend: null, calY: 0, calM: 0, seq: 0, busy: false };

    function $(id) { return doc.getElementById(id); }
    function nf(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function isoOf(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    function bishkekDay(ts) { var t = new Date(ts).getTime(); return isNaN(t) ? '' : new Date(t + 6 * 3600 * 1000).toISOString().slice(0, 10); }
    function todayIso() { return new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10); }
    function yesterdayIso() { try { if (typeof root.nrYesterday === 'function') { var yv = root.nrYesterday(); if (typeof yv === 'string' && yv.length >= 10) return yv; } } catch (e) { /* свой расчёт */ } return new Date(Date.now() + 6 * 3600 * 1000 - 864e5).toISOString().slice(0, 10); }
    function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); }
    function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5) + 1; }
    function dm(iso) { iso = String(iso || ''); if (iso.length < 10) return ''; return Number(iso.slice(8, 10)) + ' ' + MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3); }
    function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } } // eslint-disable-line no-undef
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function mode() { var m = root.NrMp && root.NrMp.get ? root.NrMp.get() : 'all'; return m === 'ozon' ? 'ozon' : (m === 'wb' ? 'wb' : 'all'); }
    function db() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }

    // ===== Чистые расчёты (проверяются тестом) =====
    function listDays(from, to) {
        var out = [], n = daysBetween(from, to);
        if (!(n > 0) || n > 400) return out;
        for (var i = 0; i < n; i++) out.push(addDays(from, i));
        return out;
    }
    // rows: {wbO: [ts], wbS: [ts], ozO: [ts], ozS: [ts]} → массив по дням
    function bucket(days, src) {
        var idx = {}, out = days.map(function (d, i) { idx[d] = i; return { d: d, wb: 0, oz: 0, bw: 0, bo: 0 }; });
        [['wbO', 'wb'], ['ozO', 'oz'], ['wbS', 'bw'], ['ozS', 'bo']].forEach(function (p) {
            (src[p[0]] || []).forEach(function (ts) { var i = idx[bishkekDay(ts)]; if (i != null) out[i][p[1]]++; });
        });
        return out;
    }
    function parts(m, orders) { return m === 'wb' ? [orders ? 'wb' : 'bw'] : m === 'ozon' ? [orders ? 'oz' : 'bo'] : (orders ? ['oz', 'wb'] : ['bo', 'bw']); }
    function sumBy(rows, f) { return rows.reduce(function (s, x) { return s + (x[f] || 0); }, 0); }
    function chipLabel(from, to) {
        var n = daysBetween(from, to);
        if (to === yesterdayIso() && (n === 7 || n === 14 || n === 28)) return [n === 7 ? '7 дней' : n + ' дней', dm(from) + ' – ' + dm(to)];
        return ['', dm(from) + ' – ' + dm(to)];
    }

    // ===== Данные =====
    // Источник тот же, что у РНП: WB rnp_orders_daily, Ozon ozon_orders_daily (штуки, без отмен у Ozon). Так цифры сходятся с РНП и кабинетом.
    // Каждый день хранится на устройстве отдельно (nr_ob_d3_<кабинет>): любой период показывается сразу из памяти, свежее подставляется в фоне.
    function dayKey(c) { return 'nr_ob_d3_' + c; }
    function readCache(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function writeCache(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    function rowsFromMap(map, from, to) {
        var days = listDays(from, to), have = 0;
        var rows = days.map(function (d) { var v = map && map[d]; if (v) have++; return { d: d, wb: v ? v[0] : 0, oz: v ? v[1] : 0, bw: v ? v[2] : 0, bo: v ? v[3] : 0 }; });
        return { rows: rows, have: have, total: days.length };
    }
    function arr(d) { return Array.isArray(d) ? d : (d && typeof d === 'object' ? Object.keys(d).map(function (k) { return d[k]; }) : []); }
    // rows РНП-формы {order_date, orders_count, sales_count} → карта день → [wb, oz, bw, bo]
    function addRpc(map, list, io, is) {
        arr(list).forEach(function (r) {
            var d = String(r && r.order_date || '').slice(0, 10); if (!d) return;
            var v = map[d] || (map[d] = [0, 0, 0, 0]);
            v[io] += Number(r.orders_count) || 0; v[is] += Number(r.sales_count) || 0;
        });
    }
    /** Серверный снимок периода (таблица dash_snapshots, обновляется раз в 10 минут): подходит, если покрывает нужные дни. */
    async function snapMap(c, from, to) {
        try {
            var sb = db(); if (!sb) return null;
            var avail = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true };
            var r = await sb.from('dash_snapshots').select('kind,payload,d_from,d_to').eq('cabinet_id', c).in('kind', ['ob', 'ob3']);
            var rows = r && !r.error && r.data ? r.data : [];
            // свежий 28-дневный снимок (раз в 10 минут) предпочтительнее, а период шире 28 дней берём из снимка на три месяца (раз в час)
            var row = rows.filter(function (x) { return x.payload && String(x.d_from) <= from && String(x.d_to) >= to; }).sort(function (x, y) { return x.kind === 'ob' ? -1 : y.kind === 'ob' ? 1 : 0; })[0];
            if (!row) return null;
            var map = {}; listDays(from, to).forEach(function (d) { map[d] = [0, 0, 0, 0]; });
            if (avail.wb !== false) addRpc(map, row.payload.wb, 0, 2);
            if (avail.ozon !== false) addRpc(map, row.payload.oz, 1, 3);
            return map;
        } catch (e) { return null; }
    }
    /** Прогрев: дни текущего и двух прошлых месяцев из серверного снимка кладём в память устройства (только недостающие), чтобы любой период внутри открывался сразу. */
    var warmed = {};
    async function warm(c) {
        if (!c || warmed[c]) return; warmed[c] = 1;
        try {
            var sb = db(); if (!sb) return;
            var avail = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true };
            var r = await sb.from('dash_snapshots').select('payload,d_from,d_to').eq('cabinet_id', c).eq('kind', 'ob3').maybeSingle();
            var row = r && !r.error ? r.data : null; if (!row || !row.payload) return;
            var map = {}; listDays(String(row.d_from), String(row.d_to)).forEach(function (d) { map[d] = [0, 0, 0, 0]; });
            addRpc(map, row.payload.wb, 0, 2); addRpc(map, row.payload.oz, 1, 3);
            var st = readCache(dayKey(c)) || {}, add = 0;
            Object.keys(map).forEach(function (d) { if (!st[d]) { st[d] = map[d]; add++; } });
            if (!add) return;
            writeCache(dayKey(c), st);
            if (cab() === c) { var rr = range(), fm = rowsFromMap(st, rr[0], rr[1]); if (fm.have > 0 && (!S.rows || S.stale)) { S.rows = fm.rows; S.stale = fm.have < fm.total; paint(); } }
        } catch (e) { /* без прогрева */ }
    }
    /** Выкупы WB по дням: «Продажи» из rnp_daily_data, как в РНП (rnp_orders_daily отдаёт только заказы). Берём лишь строки с продажами, страницами по 1000. null: не ответили. */
    async function wbSales(sb, c, from, to) {
        try {
            var out = [];
            for (var p = 0; p < 12; p++) {
                var r = await sb.from('rnp_daily_data').select('date,sales_count').eq('cabinet_id', c).gte('date', from).lte('date', to).gt('sales_count', 0)
                    .order('date', { ascending: true }).order('nm_id', { ascending: true }).range(p * 1000, p * 1000 + 999);
                if (r.error) return null;
                (r.data || []).forEach(function (x) { out.push({ order_date: x.date, sales_count: x.sales_count }); });
                if ((r.data || []).length < 1000) break;
            }
            return out.filter(function (x) { var d = String(x.order_date).slice(0, 10); return d >= from && d <= to; });
        } catch (e) { return null; }
    }
    async function load(c, from, to) {
        var sb = db(); if (!sb) throw new Error('нет базы');
        var avail = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true };
        var res = await Promise.all([
            avail.wb === false ? { data: [] } : sb.rpc('rnp_orders_daily', { p_cabinet_id: c, p_from: from, p_to: to }),
            avail.ozon === false ? { data: [] } : sb.rpc('ozon_orders_daily', { p_cabinet: c, p_from: from, p_to: to }),
            avail.wb === false ? [] : wbSales(sb, c, from, to)
        ]);
        if (res[0].error) throw res[0].error;
        // Сбой Ozon это не «0 заказов»: нули легли бы в память поверх настоящих дней. Нет прав: этой площадки у человека нет.
        if (res[1].error && !/^(42501|42883|PGRST202)$/.test(String(res[1].error.code || ''))) throw res[1].error;
        var map = {};
        listDays(from, to).forEach(function (d) { map[d] = [0, 0, 0, 0]; });
        addRpc(map, res[0].data, 0, 2);
        if (res[2]) { Object.keys(map).forEach(function (d) { map[d][2] = 0; }); addRpc(map, res[2], 0, 2); }
        else { var old = readCache(dayKey(c)) || {}; Object.keys(map).forEach(function (d) { if (old[d]) map[d][2] = old[d][2]; }); }
        if (!res[1].error) addRpc(map, res[1].data, 1, 3);
        return map;
    }

    // ===== Рисование =====
    function chartSvg(rows, m, orders, W, H) {
        var P = parts(m, orders), pr = 34, pt = 8, pb = 22, iw = W - pr, ih = H - pt - pb;
        var tot = rows.map(function (x) { return P.reduce(function (s, f) { return s + (x[f] || 0); }, 0); });
        var mx = Math.max(1, Math.ceil(Math.max.apply(null, tot.concat([1])) / 10) * 10), bw = iw / Math.max(1, rows.length), w = Math.max(3, bw * 0.62), h = '';
        [0, 0.5, 1].forEach(function (f) { var y = pt + ih - ih * f; h += '<line x1="0" x2="' + iw + '" y1="' + y + '" y2="' + y + '" class="nrob-gl"/><text class="nrob-ax" x="' + (iw + 6) + '" y="' + (y + 3) + '">' + Math.round(mx * f) + '</text>'; });
        var step = rows.length > 16 ? 2 : 1;
        rows.forEach(function (x, i) {
            var cx = i * bw + (bw - w) / 2, y = pt + ih, op = (S.sel < 0 || S.sel === i) ? 1 : 0.35;
            h += '<g data-i="' + i + '"><rect x="' + (i * bw) + '" y="' + pt + '" width="' + bw + '" height="' + ih + '" fill="transparent"/>';
            P.forEach(function (f) {
                var hh = ih * (x[f] || 0) / mx; y -= hh;
                var col = (f === 'wb' || f === 'bw') ? 'var(--wb)' : 'var(--oz)';
                h += '<rect x="' + cx + '" y="' + y + '" width="' + w + '" height="' + Math.max(0, hh) + '" rx="2" fill="' + col + '" opacity="' + op + '"/>';
            });
            if (S.sel === i) h += '<rect x="' + (cx - 2) + '" y="' + (pt - 2) + '" width="' + (w + 4) + '" height="' + (ih + 4) + '" rx="4" fill="none" class="nrob-sel"/>';
            h += '</g>';
            if (i % step === 0) h += '<text class="nrob-ax" text-anchor="middle" x="' + (i * bw + bw / 2) + '" y="' + (H - 4) + '">' + Number(String(x.d || '').slice(8, 10)) + '</text>';
        });
        return h;
    }
    function dot(c) { return '<i class="nrob-d" style="background:var(--' + c + ')"></i>'; }
    function summaryHtml(rows, m, orders) {
        var P = parts(m, orders), names = { wb: ['WB', 'wb'], bw: ['WB', 'wb'], oz: ['Ozon', 'oz'], bo: ['Ozon', 'oz'] };
        var lbl = orders ? 'Заказано' : 'Выкуплено', x = S.sel >= 0 ? rows[S.sel] : null;
        if (x) {
            var rowsH = P.slice().reverse().map(function (f) { return '<span>' + dot(names[f][1]) + names[f][0] + '</span><b>' + nf(x[f]) + ' шт</b>'; }).join('');
            return '<div class="nrob-day"><span class="nrob-dt">' + dm(x.d) + '</span><div class="nrob-dr">' + rowsH + '</div><button type="button" class="nrob-x" data-clr="1" aria-label="Закрыть">×</button></div>';
        }
        var total = P.reduce(function (s, f) { return s + sumBy(rows, f); }, 0);
        var sub = m === 'all' ? '<div class="nrob-sub">' + P.slice().reverse().map(function (f) { return '<span>' + dot(names[f][1]) + names[f][0] + ' <b>' + nf(sumBy(rows, f)) + '</b></span>'; }).join('') + '</div>' : '';
        return '<div class="nrob-sum"><div class="nrob-t">' + lbl + '</div><div class="nrob-v">' + nf(total) + ' <small>шт</small></div>' + sub + '</div>';
    }
    /** Календарный месяц: k = 0 текущий (1-е число по вчера), 1 прошлый, 2 позапрошлый (весь месяц). */
    function monthRange(k) {
        var y = yesterdayIso(), d = new Date(y.slice(0, 7) + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - k);
        var f = isoOf(d), last = isoOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
        return [f, k === 0 ? y : last];
    }
    function menuHtml(from, to) {
        var n = daysBetween(from, to), done = to === yesterdayIso();
        var pre = [[7, 'Неделя'], [14, '14 дней'], [28, '28 дней']].map(function (p) { return '<button type="button" data-n="' + p[0] + '" aria-selected="' + (done && n === p[0]) + '">' + p[1] + '</button>'; }).join('');
        var yi = yesterdayIso(), mp = [[0, 'Этот месяц'], [1, 'Прошлый'], [2, 'Позапрошлый']].map(function (p) {
            var r = monthRange(p[0]); return '<button type="button" data-mo="' + p[0] + '" aria-selected="' + (from === r[0] && to === r[1]) + '">' + p[1] + '</button>';
        }).join('');
        pre += mp;
        var y = S.calY, mo = S.calM, first = new Date(Date.UTC(y, mo, 1)), off = (first.getUTCDay() + 6) % 7, dim = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), yd = yesterdayIso();
        var cal = '<div class="nrob-calh"><button type="button" data-nav="-1" aria-label="Назад">‹</button><span>' + MONTHS_N[mo] + ' ' + y + '</span><button type="button" data-nav="1" aria-label="Вперёд">›</button></div><div class="nrob-cal">' + ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(function (x) { return '<div class="nrob-h">' + x + '</div>'; }).join('');
        for (var i = 0; i < off; i++) cal += '<span></span>';
        for (var d = 1; d <= dim; d++) {
            var iso = y + '-' + pad(mo + 1) + '-' + pad(d), dis = iso > yd, c = '';
            if (S.pend) c = iso === S.pend ? 'a' : '';
            else if (iso === from) c = 'a'; else if (iso === to) c = 'b'; else if (iso > from && iso < to) c = 'in';
            cal += '<button type="button" data-d="' + iso + '" class="' + c + '"' + (dis ? ' disabled' : '') + '>' + d + '</button>';
        }
        return '<div class="nrob-pre">' + pre + '</div>' + cal + '</div>';
    }

    function paint() {
        var host = $('nr-ob'); if (!host) return;
        var r = range(), rows = S.rows, m = mode(), orders = S.k === 'o';
        var lab = chipLabel(r[0], r[1]);
        var ct = $('nrob-chipt'); if (ct) ct.textContent = lab[0] || lab[1];
        var cd = $('nrob-chipd'); if (cd) cd.textContent = lab[0] ? lab[1] : '';
        host.querySelectorAll('[data-k]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-k') === S.k ? 'true' : 'false'); });
        if (S.menu) { var mn = $('nrob-menu'); if (mn) { mn.hidden = false; mn.innerHTML = menuHtml(r[0], r[1]); } } else { var mh = $('nrob-menu'); if (mh) mh.hidden = true; }
        var sk = $('nrob-sum'), ch = $('nrob-chart');
        if (!rows) { host.classList.add('nrob-loading'); return; }
        host.classList.remove('nrob-loading');
        try { doc.dispatchEvent(new Event('nr-ob-paint')); } catch (e) { /* без события */ }
        host.classList.toggle('nrob-stale', !!S.stale);
        if (S.sel >= rows.length) S.sel = -1;
        var h1 = summaryHtml(rows, m, orders); if (sk && sk.__h !== h1) { sk.innerHTML = h1; sk.__h = h1; }
        var wide = !!(root.matchMedia && root.matchMedia('(min-width: 769px)').matches), h2 = chartSvg(rows, m, orders, wide ? 900 : 340, wide ? 230 : 170) + '|' + (wide ? 'w' : 'n');
        if (ch && ch.__h !== h2) { ch.setAttribute('viewBox', '0 0 ' + (wide ? 900 : 340) + ' ' + (wide ? 230 : 170)); ch.innerHTML = h2.slice(0, h2.lastIndexOf('|')); ch.__h = h2; }
    }

    /** Блок видят только гости: у остальных на его месте терминал (nr-term.js), лишних запросов не шлём. */
    function hidden() { return !(root.NrViewer && root.NrViewer.on) && !!$('nr-term') && !doc.documentElement.classList.contains('nr-dash-full'); }
    async function refresh() {
        var c = cab(), r = range(); paint(); if (!c || !r[0] || !r[1] || hidden()) return;
        var key = c + '|' + r[0] + '|' + r[1], seq = ++S.seq, store = readCache(dayKey(c)) || {};
        if (S.key !== key) {
            // Любой период собирается из сохранённых дней и показывается сразу; чего нет в памяти, дорисуется после загрузки.
            var sameCab = S.cab === c, fm = rowsFromMap(store, r[0], r[1]);
            S.key = key; S.cab = c; S.sel = -1;
            if (fm.have > 0) { S.rows = fm.rows; S.stale = fm.have < fm.total; }
            else if (sameCab && S.rows) S.stale = true;
            else { S.rows = null; S.stale = false; }
            paint();
        }
        // Готовые цифры с сервера («как фото»): пока на устройстве пусто, показываем их сразу, свежие считаются параллельно.
        if (!S.rows) snapMap(c, r[0], r[1]).then(function (sm) {
            if (!sm || seq !== S.seq || S.rows) return;
            var f2 = rowsFromMap(sm, r[0], r[1]); if (f2.have > 0) { S.rows = f2.rows; S.stale = false; paint(); }
        }).then(function () { warm(c); }, function () { warm(c); });
        else warm(c);
        try {
            var map = await load(c, r[0], r[1]);
            if (seq !== S.seq) return;
            if (root.NrUi && root.NrUi.failOff) root.NrUi.failOff($('nr-ob'), 'ob');
            var st = readCache(dayKey(c)) || {}, ks;
            Object.keys(map).forEach(function (d) { st[d] = map[d]; });
            ks = Object.keys(st).sort(); if (ks.length > 420) ks.slice(0, ks.length - 420).forEach(function (d) { delete st[d]; });
            writeCache(dayKey(c), st);
            var rows = rowsFromMap(map, r[0], r[1]).rows;
            if (S.stale) { S.stale = false; S.rows = rows; paint(); return; }
            if (JSON.stringify(rows) !== JSON.stringify(S.rows)) { S.rows = rows; paint(); }
        } catch (e) { if (root.console) console.warn('[nr-ob]', e && e.message); if (seq === S.seq && !S.rows && root.NrUi && root.NrUi.failOver) root.NrUi.failOver($('nr-ob'), 'ob', refresh); }
    }

    function setPeriod(from, to) {
        if (typeof root.nrSetPeriod === 'function') root.nrSetPeriod(from, to);
        S.menu = false; S.pend = null; paint(); refresh();
    }
    function onClick(e) {
        var host = $('nr-ob'); if (!host) return;
        var t = e.target;
        if (!host.contains(t)) { if (S.menu) { S.menu = false; paint(); } return; }
        var b = t.closest ? t.closest('button,[data-i]') : null; if (!b) return;
        if (b.hasAttribute('data-k')) { S.k = b.getAttribute('data-k'); paint(); return; }
        if (b.id === 'nrob-chip') { var r = range(); var d = new Date(r[1] + 'T00:00:00Z'); S.calY = d.getUTCFullYear(); S.calM = d.getUTCMonth(); S.menu = !S.menu; S.pend = null; paint(); return; }
        if (b.hasAttribute('data-clr')) { S.sel = -1; paint(); return; }
        if (b.hasAttribute('data-mo')) { var mr = monthRange(Number(b.getAttribute('data-mo'))); setPeriod(mr[0], mr[1]); return; }
        if (b.hasAttribute('data-n')) { var n = Number(b.getAttribute('data-n')), y = yesterdayIso(); setPeriod(addDays(y, 1 - n), y); return; }
        if (b.hasAttribute('data-nav')) { var mo = S.calM + Number(b.getAttribute('data-nav')), yy = S.calY; if (mo < 0) { mo = 11; yy--; } if (mo > 11) { mo = 0; yy++; } S.calY = yy; S.calM = mo; paint(); return; }
        if (b.hasAttribute('data-d') && !b.disabled) {
            var iso = b.getAttribute('data-d');
            if (!S.pend) { S.pend = iso; paint(); } else { var a = S.pend < iso ? S.pend : iso, z = S.pend < iso ? iso : S.pend; setPeriod(a, z); }
            return;
        }
        if (b.hasAttribute('data-i')) { var i = Number(b.getAttribute('data-i')); S.sel = S.sel === i ? -1 : i; paint(); }
    }
    function onSvgClick(e) {
        var g = e.target.closest ? e.target.closest('g[data-i]') : null;
        if (!g) return; var i = Number(g.getAttribute('data-i')); S.sel = S.sel === i ? -1 : i; paint();
    }

    /** Итоги заказов и выкупов за период по выбранной площадке (для процента выкупа в блоке «Куда уходит выручка»). */
    function totals() {
        var m = mode(), t = { o: 0, b: 0 };
        (S.rows || []).forEach(function (x) { if (m !== 'ozon') { t.o += x.wb; t.b += x.bw; } if (m !== 'wb') { t.o += x.oz; t.b += x.bo; } });
        return t;
    }
    function init() {
        var host = $('nr-ob'); if (!host || host.__init) return; host.__init = true;
        doc.addEventListener('click', onClick);
        var ch = $('nrob-chart'); if (ch) ch.addEventListener('click', onSvgClick);
        ['nr-period', 'cabinet-changed', 'nr-mp-change'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(function () { if (ev === 'nr-mp-change') paint(); else refresh(); }, 0); }); });
        root.addEventListener('resize', function () { var c = $('nrob-chart'); if (c) c.__h = ''; paint(); });
        setTimeout(refresh, 0); setTimeout(refresh, 1500);
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
    root.NrOb = { totals: totals, init: init, refresh: refresh, paint: paint, _t: { rowsFromMap: rowsFromMap, addRpc: addRpc, listDays: listDays, parts: parts, chipLabel: chipLabel, bishkekDay: bishkekDay, daysBetween: daysBetween } };
})(window);
