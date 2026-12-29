/* Товары → «План запусков» (от владельца, 29 декабря 2026, макет утверждён, «делай на сайте»).
 * Две вкладки: «План продаж» (группа, месяцы, сезон, сколько продали год назад) и «План производства»
 * (когда начинать, чтобы успеть к сезону: ткань, пошив, дорога). Новая группа или модель: строка в GROUPS.
 * Сезоны и сроки хранятся в launch_plans (одни на все кабинеты владельца), копия на устройстве. */
(function (root) {
    'use strict';
    var doc = root.document;
    // l: сезон по месяцам с января: 2 основной, 1 частично, 0 нет
    var GROUPS = [
        { id: 'suits', t: 'Пиджаки и костюмы', ms: ['Костюм укороченный', 'Пиджак овал', 'Костюм оверсайз', 'Костюм с жакетом', 'Пиджак короткий'], l: [2, 2, 1, 0, 0, 1, 1, 2, 1, 0, 0, 0] },
        { id: 'summer', t: 'Летние костюмы', ms: ['Кимоно однотон, короткое', 'Кимоно принт, короткое', 'Костюм рубашечный', 'Кимоно длинное', 'Костюм гипюр'], l: [0, 0, 2, 2, 2, 2, 2, 2, 1, 0, 0, 0] },
        { id: 'jacket', t: 'Мужская куртка', ms: [], l: [2, 2, 0, 0, 0, 0, 0, 0, 2, 2, 2, 2] },
        { id: 'sweater', t: 'Свитеры', ms: ['Свитер'], l: [1, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 2] },
        { id: 'pajama', t: 'Женская пижама', ms: [], l: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2] }
    ];
    var LEAD = [30, 30, 15], LN = ['Ткань и образцы', 'Пошив', 'Дорога и приёмка'], LS = ['Ткань', 'Пошив', 'Дорога'];
    var M = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'], MR = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var N = 13, LATE = 45; // столько дней после даты запуска ещё показываем «Сейчас»

    /* ───────── РАСЧЁТ ───────── */
    function add(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
    function ds(d) { return d.getDate() + ' ' + MR[d.getMonth()]; }
    function ym(y, m) { var d = new Date(y, m, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
    function axis(now) { var o = []; for (var i = 0; i < N; i++) o.push(new Date(now.getFullYear(), now.getMonth() + i, 1)); return o; }
    /** Место даты на шкале месяцев, % */
    function pos(d, now) {
        var m = (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth(), k = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        return Math.max(0, Math.min(N, m + (d.getDate() - 1) / k)) / N * 100;
    }
    /** Сезоны группы на шкале: [начало продаж, конец] */
    function seasons(l, now) {
        var o = [], y = now.getFullYear();
        for (var m = -12; m < 26; m++) {
            var i = (m + 24) % 12; if (!l[i] || l[(i + 11) % 12]) continue;
            var e = m; while (l[(e + 25) % 12] && e - m < 11) e++;
            var to = new Date(y, e + 1, 1); if (to > now) o.push([new Date(y, m, 1), to]);
        }
        return o;
    }
    /** Запуски группы: t[0] начать ткань, t[1] пошив, t[2] отправка, t[3] первые продажи, t[4] конец сезона. run: ещё есть что запускать */
    function launches(l, lead, now) {
        return seasons(l, now).map(function (s) {
            var t = [add(s[0], -lead[0] - lead[1] - lead[2]), add(s[0], -lead[1] - lead[2]), add(s[0], -lead[2]), s[0], s[1]];
            return { t: t, run: s[0] > now && t[0] >= add(now, -LATE) };
        });
    }
    /** Продажи моделей и групп по месяцам: {группа: {n:{'2026-01':5}, ms:[{t, img, nm, n}]}} */
    function sales(rows, famOf) {
        var F = {};
        (rows || []).forEach(function (r) {
            var f = famOf(r), x = F[f] = F[f] || { n: {}, best: 0, img: '', nm: 0 }, sum = 0;
            Object.keys(r.m || {}).forEach(function (k) { var v = Number(r.m[k]) || 0; x.n[k] = (x.n[k] || 0) + v; sum += v; });
            if (sum > x.best) { x.best = sum; x.img = r.photo_url || ''; x.nm = r.nm_id; }
        });
        var out = {};
        GROUPS.forEach(function (g) {
            var n = {}, ms = g.ms.map(function (t) { var x = F[t] || { n: {}, img: '', nm: 0 }; Object.keys(x.n).forEach(function (k) { n[k] = (n[k] || 0) + x.n[k]; }); return { t: t, img: x.img, nm: x.nm, n: x.n }; });
            out[g.id] = { n: n, ms: ms };
        });
        return out;
    }
    /** Какой месяц прошлого показываем в колонке: первая это текущий месяц, остальные год назад */
    function factOf(d, j) { return ym(d.getFullYear() - (j ? 1 : 0), d.getMonth()); }
    function normPlan(p) {
        var o = { ts: Number(p && p.ts) || 0, l: {}, lead: LEAD.slice() };
        GROUPS.forEach(function (g) { var a = p && p.l && p.l[g.id]; o.l[g.id] = Array.isArray(a) && a.length === 12 ? a.map(function (x) { return x === 1 || x === 2 ? x : 0; }) : g.l.slice(); });
        if (p && Array.isArray(p.lead) && p.lead.length === 3) o.lead = p.lead.map(function (x, i) { return Math.max(5, Math.min(180, Math.round(Number(x)) || LEAD[i])); });
        return o;
    }

    /* ───────── ЭКРАН ───────── */
    var S = { v: 's', cab: '', home: '', data: null, plan: normPlan(null), open: '', err: false, tok: 0 }, timer = 0;
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
    function lsGet(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch (e) { return null; } }
    function lsSet(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* память устройства недоступна */ } }
    function sb() { return root.supabase; }
    function cabId() { var c = root.currentCabinetId; if (c) return c; try { return root.localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
    function img(x) {
        var u = x.img; if (!u && x.nm) { try { u = root.RNP.wbPhotoUrl(x.nm, 'c246x328'); } catch (e) { /* без фото */ } }
        return u ? '<img alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'" src="' + esc(String(u).replace('/big/', '/c246x328/')) + '">' : '<span class="ln-no"></span>';
    }
    function models(n) { return n ? n + (n === 1 ? ' модель' : n < 5 ? ' модели' : ' моделей') : 'новый товар'; }
    function cells(g, A) {
        var l = S.plan.l[g.id], n = S.data ? S.data[g.id].n : null;
        return A.map(function (d, j) {
            var i = d.getMonth(), v = l[i], p = j > 0 && l[(i + 11) % 12], x = j < N - 1 && l[(i + 1) % 12], k = factOf(d, j), q = n && n[k], y0 = ym(+k.slice(0, 4) - 1, i), was = n && n[y0];
            var tip = M[i] + ' ' + k.slice(0, 4) + ': ' + (q ? nf(q) : 0) + ' шт' + (was ? ', ' + y0.slice(0, 4) + ': ' + nf(was) + ' шт' : '');
            return '<button type="button" class="ln-c' + (v ? ' l' + v + (p ? '' : ' a') + (x ? '' : ' z') : '') + '" data-c="' + g.id + ',' + i + '" title="' + (g.ms.length ? tip : 'Новый товар') + '" aria-label="' + g.t + ', ' + M[i] + ': ' + ['не сезон', 'частично', 'основной сезон'][v] + '">' +
                (!g.ms.length ? '' : !n ? '<span class="nr-skel">000</span>' : q ? nf(q) : v ? '' : '·') + '</button>';
        }).join('');
    }
    function subRows(g, A) {
        return (S.data ? S.data[g.id].ms : g.ms.map(function (t) { return { t: t, n: {} }; })).map(function (m) {
            return '<div class="ln-n sub">' + img(m) + '<b>' + esc(m.t) + '</b></div><div class="ln-ms ln-r sub">' + A.map(function (d, j) { var q = m.n[factOf(d, j)]; return '<span>' + (q ? nf(q) : '·') + '</span>'; }).join('') + '</div>';
        }).join('');
    }
    function bars(g, now, nx) {
        var b = '';
        launches(S.plan.l[g.id], S.plan.lead, now).forEach(function (L) {
            var t = L.t; if (pos(t[L.run ? 0 : 3], now) >= 100 || (!L.run && !g.ms.length)) return;
            if (L.run) {
                nx.push([t[0], g.t]); b += '<i class="ln-dt" style="left:' + Math.min(pos(t[0], now), 92) + '%">' + ds(t[0]) + '</i>';
                for (var q = 0; q < 3; q++) { var w = pos(t[q + 1], now) - pos(t[q], now); if (w > 0) b += '<div class="ln-b p' + q + '" style="left:' + pos(t[q], now) + '%;width:' + w + '%" title="' + LN[q] + ': ' + ds(t[q]) + ' – ' + ds(add(t[q + 1], -1)) + '"><span>' + (w > 6.4 ? LS[q] : '') + '</span></div>'; }
            }
            var x = pos(t[3], now), e = pos(t[4], now) - x;
            if (e > 0) b += '<div class="ln-b p3' + (L.run ? '' : ' solo') + '" style="left:' + x + '%;width:' + e + '%"><span>' + (e > 14 && t[3] > now ? 'Продаём с ' + ds(t[3]) : 'Продаём') + '</span></div>';
        });
        return b + '<i class="ln-td" style="left:' + pos(now, now) + '%"></i>';
    }
    function pane() {
        var p = doc.getElementById('rnp-launch-pane'), tab = doc.getElementById('tab-rnp');
        if (!p && tab) { p = doc.createElement('div'); p.id = 'rnp-launch-pane'; p.className = 'rp-pane'; tab.appendChild(p); p.addEventListener('click', onClick); }
        return p;
    }
    function paint() {
        var p = pane(); if (!p) return;
        var old = p.querySelector('.ln-sc'), sx = old ? old.scrollLeft : 0, now = today(), A = axis(now), prod = S.v === 'p', nx = [], tb = '';
        try { tb = root.NrRnpPrices.tabsHtml('launch'); } catch (e) { /* вкладки подставятся при следующей отрисовке */ }
        var rows = GROUPS.map(function (g) {
            var d = S.data && S.data[g.id], can = !prod && g.ms.length, op = can && S.open === g.id;
            return '<div class="ln-n' + (can ? ' can' : '') + '"' + (can ? ' role="button" tabindex="0" aria-expanded="' + !!op + '" data-k="' + g.id + '"' : '') + '>' + (d && d.ms[0] ? img(d.ms.filter(function (m) { return m.nm; })[0] || d.ms[0]) : '<span class="ln-no">' + (g.ms.length ? '' : '+') + '</span>') +
                '<span><b>' + g.t + '</b><small>' + models(g.ms.length) + '</small></span></div><div class="ln-ms ln-r">' + (prod ? bars(g, now, nx) : cells(g, A)) + '</div>' + (op ? subRows(g, A) : '');
        }).join('');
        nx.sort(function (a, b) { return a[0] - b[0]; });
        p.innerHTML = '<div class="rps-row">' + tb + '<div class="ln-sw" role="tablist"><button type="button" role="tab" data-v="s" aria-selected="' + !prod + '">План продаж</button><button type="button" role="tab" data-v="p" aria-selected="' + prod + '">План производства</button></div>' +
            (prod ? '<div class="ln-lead">' + LN.map(function (t, i) { return '<span title="' + t + '">' + LS[i] + ' <button type="button" data-l="' + i + ',-5" aria-label="' + t + ': меньше">−</button><b>' + S.plan.lead[i] + ' дн.</b><button type="button" data-l="' + i + ',5" aria-label="' + t + ': больше">+</button></span>'; }).join('') + '</div>' : '') + '</div>' +
            (S.err && !S.data ? root.NrUi.failHtml('launch', function () { S.err = false; load(); }) : '') +
            (prod ? '<div class="ln-next">' + nx.slice(0, 5).map(function (n) { return '<div' + (n[0] <= now ? ' class="on"' : '') + '><b>' + (n[0] <= now ? 'Сейчас' : ds(n[0])) + '</b>' + n[1] + '</div>'; }).join('') + '</div>' : '') +
            '<div class="ln-sc"><div class="ln-g"><div class="ln-h">' + (prod ? 'Что запускаем' : 'Группа') + '</div><div class="ln-h ln-ms">' + A.map(function (d, j) { return '<span' + (j ? '' : ' class="now"') + '>' + M[d.getMonth()] + (!j || !d.getMonth() ? ' ' + d.getFullYear() : '') + '</span>'; }).join('') + '</div>' + rows + '</div></div>' +
            '<div class="ln-lg">' + (prod ? '<span><i class="p0"></i>ткань и образцы</span><span><i class="p1"></i>пошив</span><span><i class="p2"></i>дорога и приёмка</span><span><i class="p3"></i>продажи</span><span><i class="td"></i>сегодня</span>'
                : '<span><i class="l2"></i>основной сезон</span><span><i class="l1"></i>частично</span><span>Цифры: продано на WB год назад, в первой колонке за этот месяц</span><span>Нажмите на месяц, чтобы сменить сезон, на группу, чтобы открыть модели</span>') + '</div>';
        if (sx) p.querySelector('.ln-sc').scrollLeft = sx;
    }
    function changed() {
        S.plan.ts = Date.now(); lsSet('nr_launch_plan', S.plan); paint(); clearTimeout(timer); timer = setTimeout(save, 700);
    }
    function save() {
        if (!S.home || !sb()) return; // дом ещё не известен: сохранит load()
        Promise.resolve(sb().from('launch_plans').upsert({ cabinet_id: S.home, data: S.plan, updated_at: new Date().toISOString() }, { onConflict: 'cabinet_id' })).then(function (r) { if (r && r.error) throw r.error; })
            .catch(function () { try { root.NrUi.toast('error', 'План не сохранился', 'Остался только на этом устройстве'); } catch (e) { /* без тоста */ } });
    }
    function onClick(e) {
        var b = e.target.closest('[data-vw],[data-v],[data-c],[data-l],[data-k]'), a; if (!b) return;
        if ((a = b.getAttribute('data-vw'))) { try { root.NrRnpPrices.setView(a); } catch (er) { /* страница цен не загружена */ } return; }
        if ((a = b.getAttribute('data-v'))) { S.v = a; lsSet('nr_launch_v', a); paint(); return; }
        if ((a = b.getAttribute('data-k'))) { S.open = S.open === a ? '' : a; paint(); return; }
        if (root.NrViewer && root.NrViewer.on) return; // гость только смотрит
        if ((a = b.getAttribute('data-c'))) { a = a.split(','); var l = S.plan.l[a[0]]; l[+a[1]] = (l[+a[1]] + 2) % 3; changed(); return; }
        a = b.getAttribute('data-l').split(','); S.plan.lead[+a[0]] = Math.max(5, Math.min(180, S.plan.lead[+a[0]] + +a[1])); changed();
    }
    function take(rows) { var f = root.NrSeasons && root.NrSeasons._famOf; if (f) S.data = sales(rows, f); }
    function load() {
        var cab = cabId(), my = ++S.tok;
        if (S.cab !== cab) { S.cab = cab; S.home = ''; S.data = null; var c = lsGet('nr_launch_raw_' + cab); if (c && c.rows) { S.home = c.home || ''; take(c.rows); } }
        S.plan = normPlan(lsGet('nr_launch_plan')); paint();
        if (!cab || !sb()) return;
        var now = today(), iso = ym(now.getFullYear() - 2, now.getMonth()) + '-01', to = ym(now.getFullYear(), now.getMonth()) + '-' + ('0' + now.getDate()).slice(-2);
        Promise.resolve(sb().rpc('launch_sales', { p_cabinet: cab, p_from: iso, p_to: to })).then(function (r) {
            if (r && r.error) throw r.error; if (my !== S.tok) return;
            var d = (r && r.data) || { rows: [] }; S.home = d.home || cab; S.err = false; lsSet('nr_launch_raw_' + cab, { home: S.home, rows: d.rows || [] }); take(d.rows || []); paint();
            return Promise.resolve(sb().from('launch_plans').select('data').eq('cabinet_id', S.home).maybeSingle()).then(function (q) {
                if (my !== S.tok || (q && q.error)) return;
                var db = q && q.data && q.data.data; // новее тот план, который правили позже
                if (db && Number(db.ts) > S.plan.ts) { S.plan = normPlan(db); lsSet('nr_launch_plan', S.plan); paint(); } else if (S.plan.ts && (!db || S.plan.ts > Number(db.ts || 0))) save();
            });
        }).catch(function () { if (my === S.tok && !S.data) { S.err = true; paint(); } });
    }
    function open() { S.v = lsGet('nr_launch_v') === 'p' ? 'p' : 's'; load(); }
    if (doc) {
        doc.addEventListener('cabinet-changed', function () { var t = doc.getElementById('tab-rnp'); if (t && t.classList.contains('ln-on')) open(); });
        doc.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.ln-n.can')) { e.preventDefault(); e.target.click(); } });
    }
    root.NrLaunch = { open: open, GROUPS: GROUPS, _seasons: seasons, _launches: launches, _sales: sales, _factOf: factOf, _normPlan: normPlan, _pos: pos };
    if (typeof module !== 'undefined') module.exports = root.NrLaunch;
})(typeof window !== 'undefined' ? window : globalThis);
