/* Аналитика (только команда, BETA), каркас (владелец, 17 декабря 2026: «красивый переключатель в одном листе, в стиле РНП»).
 * Пять разделов на одном листе: Возвраты, Реклама, ABC, Сезонность, Цены (Запас переехал в Логистику). Сверху таблетка-переключатель как в РНП
 * (значок у каждого раздела, у выбранного подпись), под ней полоса из четырёх карточек и таблица. Названия карточек и колонок
 * настоящие, цифры пока плашки с бликом: данные подключаем по разделам следующими шагами.
 * Подраздел из левого меню: кнопки переключателя лежат в #an2-tabs с атрибутом data-an (их кликает nr-nav.js). */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc) return;

    var I = {
        abc: '<path d="M4 20h16"/><path d="M6 20v-8M11 20V6M16 20v-5"/>',
        season: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8 3v4M16 3v4"/>',
        price: '<path d="M4 12.5V5h7.5l8.5 8.5-7.5 7.5L4 12.5z"/><circle cx="8.5" cy="9" r="1.3"/>'
    };

    /* kpi: подписи четырёх карточек; cols: колонки таблицы (первая шире); rows: сколько строк-заготовок; hint: что покажет раздел */
    var SECTIONS = [
        { id: 'abc', title: 'ABC', hint: 'Какие артикулы дают 80% выручки (A), следующие 15% (B) и остальные 5% (C) за 28 дней. Прибыль по артикулам в базе не хранится, поэтому считаем по выручке.',
            kpi: ['Класс A', 'Класс B', 'Класс C', 'Доля выручки класса A'],
            cols: ['Артикул', 'Выручка', 'Доля', 'Накоплено', 'Класс', 'Заказов', 'Что делать'], rows: 12 },
        { id: 'season', title: 'Сезонность', hint: 'В какие дни недели заказов больше, за 12 недель (среднее за день). Для рекламы и раздач.',
            kpi: ['Лучший день недели', 'Худший день недели', 'Пик месяца', 'Разброс заказов'],
            cols: ['Показатель', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], rows: 4 },
        { id: 'price', title: 'Цены', hint: 'Смены цены, сделанные через сайт за 90 дней: заказы в день за 7 дней до и после. Эффект = изменение заказов, эластичность = эффект / изменение цены. Реклама и акции в эффект тоже влияют. Смены в кабинете WB видны по ежедневному снимку цен.',
            kpi: ['Смен цены', 'Эластичность', 'Лучший эффект', 'Заказов после смены'],
            cols: ['Артикул', 'Дата смены', 'Было', 'Стало', 'Заказов до', 'Заказов после', 'Эффект'], rows: 12 }
    ];

    function pill(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px;border-radius:6px"></i>'; }

    var PRICE_M = ['Дата смены', 'Было', 'Стало', 'Цена', 'Заказов в день до', 'Заказов в день после', 'Эффект'];
    function frameT(s) {
        var n = 7, o = '<p class="an2-hint">' + s.hint + '</p>';
        o += '<div class="an2-kpis">' + s.kpi.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll"><div class="an2-t an2-tr" style="--an-cols:' + n + ';--an-n:' + (n - 1) + ';--an-t:0px"><div class="an2-r an2-h an2-ph"><span></span>';
        for (var c = 1; c < n; c++) o += '<span><i class="an2-noph"></i>' + pill('60%', 10) + '</span>';
        o += '</div>';
        PRICE_M.forEach(function (m) { o += '<div class="an2-r"><span class="an2-lb">' + m + '</span>' + [1, 2, 3, 4, 5, 6].map(function () { return '<span>' + pill('60%', 12) + '</span>'; }).join('') + '</div>'; });
        return o + '</div></div></div>';
    }

    function frame(s) {
        if (s.id === 'price') return frameT(s);
        var n = s.cols.length;
        var o = '<p class="an2-hint">' + s.hint + '</p>';
        o += '<div class="an2-kpis">' + s.kpi.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll"><div class="an2-t" style="--an-cols:' + n + '">';
        o += '<div class="an2-r an2-h">' + s.cols.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
        for (var r = 0; r < s.rows; r++) {
            o += '<div class="an2-r">' + s.cols.map(function (c, ci) {
                if (s.id === 'season' && ci === 0) return '<span class="an2-lb">' + ['Заказов в день', 'Выручка в день', 'Средний чек', 'Индекс заказов'][r] + '</span>';
                return '<span>' + pill(ci === 0 ? '78%' : '70%', 12) + '</span>';
            }).join('') + '</div>';
        }
        return o + '</div></div></div>';
    }



    /* ===== живые данные ===== */
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function fmtN(v) { return Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' '); }
    function pct(v, d) { return v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('ru-RU') + '%'; }
    var DOW = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

    /** ABC по выручке: A до 80% накопленной, B до 95%, остальное C. */
    function abcCalc(rows) {
        var list = (rows || []).map(function (r) { return { label: r.label, photo: r.photo_url || '', revenue: Number(r.revenue) || 0, orders: Number(r.orders) || 0 }; })
            .filter(function (x) { return x.revenue > 0; }).sort(function (a, b) { return b.revenue - a.revenue; });
        var total = list.reduce(function (t, x) { return t + x.revenue; }, 0), acc = 0, cnt = { A: 0, B: 0, C: 0 }, shareA = 0;
        list.forEach(function (x) {
            var before = acc / total; acc += x.revenue;
            x.share = x.revenue / total * 100; x.acc = acc / total * 100;
            x.cls = before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C';
            x.act = x.cls === 'A' ? 'Беречь: запас и реклама' : x.cls === 'B' ? 'Развивать' : 'Проверить: вывод или распродажа';
            cnt[x.cls]++; if (x.cls === 'A') shareA += x.share;
        });
        return { list: list, A: cnt.A, B: cnt.B, C: cnt.C, shareA: total > 0 ? shareA : null };
    }

    /** Сезонность: среднее заказов и выручки на день по дням недели (Пн=0), пик по числам месяца. */
    function seasonCalc(rows) {
        var o = [0, 0, 0, 0, 0, 0, 0], r = [0, 0, 0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0, 0, 0], dom = {};
        (rows || []).forEach(function (x) {
            var d = new Date(x.day + 'T00:00:00Z'), w = (d.getUTCDay() + 6) % 7;
            o[w] += Number(x.orders) || 0; r[w] += Number(x.revenue) || 0; n[w]++;
            var k = d.getUTCDate(); dom[k] = dom[k] || { s: 0, n: 0 }; dom[k].s += Number(x.orders) || 0; dom[k].n++;
        });
        var ao = o.map(function (v, i) { return n[i] ? v / n[i] : 0; }), ar = r.map(function (v, i) { return n[i] ? v / n[i] : 0; });
        var ok = n.some(function (v) { return v > 0; });
        var hi = ao.indexOf(Math.max.apply(null, ao)), lo = ao.indexOf(Math.min.apply(null, ao.map(function (v, i) { return n[i] ? v : 1e18; })));
        var peak = null, pv = -1; Object.keys(dom).forEach(function (k) { var a = dom[k].s / dom[k].n; if (a > pv) { pv = a; peak = k; } });
        var mx = Math.max.apply(null, ao), mn = Math.min.apply(null, ao.filter(function (v, i) { return n[i]; }));
        return { orders: ao, revenue: ar, ok: ok, best: ok ? DOW[hi] : null, worst: ok ? DOW[lo] : null, peak: ok ? peak : null, spread: ok && mx > 0 ? (mx - mn) / mx * 100 : null };
    }


    /** Цены: эффект смены = (заказов в день после − до) / до; эластичность = медиана эффект / изменение цены по сменам ≥1% с 2+ днями после. */
    function pricesCalc(rows) {
        var list = (rows || []).map(function (r) {
            var op = Number(r.old_price) || 0, np = Number(r.new_price) || 0, b = r.before_per_day == null ? null : Number(r.before_per_day), a = r.after_per_day == null ? null : Number(r.after_per_day), ad = Number(r.after_days) || 0;
            var dp = op > 0 ? (np - op) / op * 100 : null, ok = b != null && b > 0 && a != null && ad >= 2;
            return { label: r.label, photo: r.photo_url || '', at: r.changed_at, op: op, np: np, dp: dp, before: b, after: a, ad: ad, eff: ok ? (a - b) / b * 100 : null };
        });
        var el = list.filter(function (x) { return x.eff != null && x.dp != null && Math.abs(x.dp) >= 1; }).map(function (x) { return x.eff / x.dp; }).sort(function (p, q) { return p - q; });
        var med = el.length ? (el.length % 2 ? el[(el.length - 1) / 2] : (el[el.length / 2 - 1] + el[el.length / 2]) / 2) : null;
        var best = null; list.forEach(function (x) { if (x.eff != null && (!best || x.eff > best.eff)) best = x; });
        return { list: list, count: list.length, elasticity: med, best: best, afterOrders: list.reduce(function (t, x) { return t + (x.after != null ? x.after * x.ad : 0); }, 0) };
    }


    /* ===== выбор артикулов, группы, итог (как в РНП) ===== */
    var SEL = {}, DATA = {}, ACTIVE = 'abc';
    function grpOf(L) {
        var cnt = {}, g = {}, order = [];
        L.forEach(function (x) { var w = String(x.label || '').split(/\s+/)[0]; cnt[w] = (cnt[w] || 0) + 1; });
        L.forEach(function (x, i) { var w = String(x.label || '').split(/\s+/)[0], k = cnt[w] > 1 ? w : 'Прочее'; if (!g[k]) { g[k] = []; order.push(k); } g[k].push(i); });
        var o = order.filter(function (k) { return k !== 'Прочее'; }); if (g['Прочее']) o.push('Прочее');
        return o.map(function (k) { return { name: k, idx: g[k] }; });
    }
    var LAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>';
    function stripHtml(id) {
        var d = DATA[id]; if (!d || !d.L.length) return '';
        var sel = SEL[id] || {}, any = Object.keys(sel).some(function (k) { return sel[k]; });
        var o = '<button type="button" class="an2-all' + (any ? ' off' : '') + '" data-g="all" title="Общее: все артикулы">' + LAY + '<b>' + d.L.length + '</b></button>';
        grpOf(d.L).forEach(function (g, gi) {
            var full = g.idx.every(function (i) { return sel[i]; });
            o += '<div class="an2-grp"><b>' + esc(g.name) + '<i>' + g.idx.length + '</i></b><button type="button" class="an2-gb' + (full ? ' on' : '') + '" data-g="' + gi + '" title="Выбрать всю группу">' + LAY + '</button>';
            g.idx.forEach(function (i) { var x = d.L[i]; o += '<button type="button" class="an2-sa' + (sel[i] ? ' on' : '') + '" data-i="' + i + '" title="' + esc(x.label) + '">' + (x.photo ? '<img src="' + esc(x.photo) + '" alt="" loading="lazy">' : '<i></i>') + '</button>'; });
            o += '</div>';
        });
        return o;
    }
    function renderStrip() {
        var el = doc.getElementById('an2-strip'); if (!el) return;
        el.innerHTML = stripHtml(ACTIVE); el.style.visibility = DATA[ACTIVE] && DATA[ACTIVE].L.length ? '' : 'hidden';
    }
    function applySel(id) {
        var pane = doc.getElementById('an-' + id), d = DATA[id]; if (!pane || !d) return;
        var sel = SEL[id] || {}, any = Object.keys(sel).some(function (k) { return sel[k]; });
        var vis = d.L.map(function (x, i) { return !any || !!sel[i]; }), nv = vis.filter(Boolean).length;
        var t = pane.querySelector('.an2-t'); if (!t) return;
        t.style.setProperty('--an-n', nv);
        Array.prototype.forEach.call(t.querySelectorAll('.an2-r:not(.an2-sc)'), function (r) {
            var cs = r.children;
            for (var i = 0; i < d.L.length; i++) if (cs[i + 1]) cs[i + 1].style.display = vis[i] ? '' : 'none';
            var tt = r.querySelector('.an2-tot[data-t]');
            if (tt) {
                var k = tt.getAttribute('data-t'), sum = 0;
                for (var j = 0; j < d.L.length; j++) if (vis[j] && cs[j + 1] && cs[j + 1].hasAttribute('data-v')) sum += Number(cs[j + 1].getAttribute('data-v')) || 0;
                tt.textContent = k === 'pct' ? pct(sum) : fmtN(sum);
            }
        });
        renderStrip();
    }
    /** Таблица «артикулы в столбцах»: фото в шапке, разделы-полосы, колонка «Итог» (если есть строки с tot). */
    function paintTable(pane, id, L, sections, empty) {
        var t = pane.querySelector('.an2-t'); if (!t) return;
        var n = L.length, hasTot = sections.some(function (s) { return s.rows.some(function (r) { return r.tot; }); });
        DATA[id] = { L: L }; SEL[id] = SEL[id] || {};
        t.style.setProperty('--an-cols', n + 1); t.style.setProperty('--an-n', n); t.style.setProperty('--an-t', hasTot ? '96px' : '0px'); t.classList.add('an2-tr');
        var o = '<div class="an2-r an2-h an2-ph"><span></span>' + L.map(function (x) {
            return '<span title="' + esc(x.label) + '">' + (x.photo ? '<img src="' + esc(x.photo) + '" alt="" loading="lazy">' : '<i class="an2-noph"></i>') + '</span>';
        }).join('') + (hasTot ? '<span class="an2-tot">ИТОГ<small>за период</small></span>' : '') + '</div>';
        sections.forEach(function (s, si) {
            o += '<div class="an2-r an2-sc" data-s="' + id + si + '"><span>▾ ' + esc(s.title) + '</span></div>';
            s.rows.forEach(function (m) {
                o += '<div class="an2-r" data-sec="' + id + si + '"><span class="an2-lb">' + m.name + '</span>' + L.map(function (x) {
                    var v = m.num ? m.num(x) : null;
                    var ft = m.f(x); return '<span' + (v != null ? ' data-v="' + v + '"' : '') + (String(ft).replace(/<[^>]*>/g, '').length >= 9 ? ' class="an2-sm"' : '') + '>' + ft + '</span>';
                }).join('') + (hasTot ? '<span class="an2-tot"' + (m.tot ? ' data-t="' + m.tot + '"' : '') + '>' + (m.tot ? '' : '—') + '</span>' : '') + '</div>';
            });
        });
        if (!n) o += '<div class="an2-empty">' + empty + '</div>';
        t.innerHTML = o;
        var sheet = pane.querySelector('.an2-sheet'); if (sheet) sheet.setAttribute('data-live', '1');
        var keep = SEL[id]; Object.keys(keep).forEach(function (k) { if (+k >= n) delete keep[k]; });
        applySel(id);
    }

    var LIVE = {
        abc: { rpc: 'analytics_abc', args: { p_days: 28 }, paint: function (pane, rows) {
            var c = abcCalc(rows);
            setKpi(pane, [fmtN(c.A), fmtN(c.B), fmtN(c.C), pct(c.shareA)]);
            var short = { A: 'Беречь', B: 'Развить', C: 'Проверить' };
            paintTable(pane, 'abc', c.list.slice(0, 40), [
                { title: 'Выручка', rows: [{ name: 'Выручка', f: function (x) { return fmtN(x.revenue); }, num: function (x) { return x.revenue; }, tot: 'sum' },
                    { name: 'Доля %', f: function (x) { return pct(x.share); }, num: function (x) { return x.share; }, tot: 'pct' },
                    { name: 'Накоплено %', f: function (x) { return pct(x.acc); } }] },
                { title: 'Класс', rows: [{ name: 'Класс', f: function (x) { return '<span class="an2-num an2-c' + x.cls + '">' + x.cls + '</span>'; } },
                    { name: 'Что делать', f: function (x) { return '<span title="' + esc(x.act) + '">' + short[x.cls] + '</span>'; } }] },
                { title: 'Заказы', rows: [{ name: 'Заказов', f: function (x) { return fmtN(x.orders); }, num: function (x) { return x.orders; }, tot: 'sum' }] }
            ], 'Продаж за 28 дней нет.');
        } },
        price: { rpc: 'analytics_prices', args: { p_days: 90 }, paint: function (pane, rows) {
            var c = pricesCalc(rows);
            var sg = function (v) { return v == null ? '—' : (v > 0 ? '+' : '') + (Math.round(v * 10) / 10).toLocaleString('ru-RU') + '%'; };
            setKpi(pane, [fmtN(c.count), c.elasticity == null ? '—' : (Math.round(c.elasticity * 10) / 10).toLocaleString('ru-RU'), c.best ? sg(c.best.eff) : '—', fmtN(c.afterOrders)]);
            var col = function (v) { return v == null ? 'inherit' : v > 0 ? 'var(--green,#16a34a)' : v < 0 ? 'var(--red,#dc2626)' : 'inherit'; };
            var dn = function (v) { return v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('ru-RU'); };
            paintTable(pane, 'price', c.list.slice(0, 40), [
                { title: 'Смена цены', rows: [{ name: 'Дата смены', f: function (x) { var d = new Date(x.at); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2); } },
                    { name: 'Было', f: function (x) { return fmtN(x.op); } }, { name: 'Стало', f: function (x) { return fmtN(x.np); } },
                    { name: 'Цена', f: function (x) { return '<span style="color:' + col(x.dp) + '">' + sg(x.dp) + '</span>'; } }] },
                { title: 'Заказов в день', rows: [{ name: 'До', f: function (x) { return dn(x.before); } },
                    { name: 'После', f: function (x) { return x.after == null ? '—' : dn(x.after) + (x.ad < 7 ? ' (' + x.ad + ' дн.)' : ''); } },
                    { name: 'Эффект', f: function (x) { return '<span style="color:' + col(x.eff) + '">' + sg(x.eff) + '</span>'; } }] }
            ], 'Смен цены через сайт за 90 дней нет.');
        } },
        season: { rpc: 'analytics_season', args: { p_days: 84 }, paint: function (pane, rows) {
            var c = seasonCalc(rows);
            setKpi(pane, [c.best || '—', c.worst || '—', c.peak ? c.peak + '-е число' : '—', pct(c.spread)]);
            if (!c.ok) return;
            var avg = c.orders.reduce(function (t, v) { return t + v; }, 0) / 7 || 1;
            setRows(pane, [['<span class="an2-lb">Заказов в день</span>'].concat(c.orders.map(function (v) { return (Math.round(v * 10) / 10).toLocaleString('ru-RU'); })),
                ['<span class="an2-lb">Выручка в день</span>'].concat(c.revenue.map(fmtN)),
                ['<span class="an2-lb">Средний чек</span>'].concat(c.orders.map(function (v, i) { return v > 0 ? fmtN(c.revenue[i] / v) : '—'; })),
                ['<span class="an2-lb">Индекс заказов</span>'].concat(c.orders.map(function (v) { var ix = v / avg * 100; return '<span class="an2-num" style="color:' + (ix >= 105 ? 'var(--green,#16a34a)' : ix <= 95 ? 'var(--red,#dc2626)' : 'inherit') + '">' + Math.round(ix) + '%</span>'; }))], '', true);
        } }
    };
    function lb(t) { return '<span class="an2-lb" title="' + esc(t) + '">' + esc(t) + '</span>'; }
    function setKpi(pane, vals) { Array.prototype.forEach.call(pane.querySelectorAll('.an2-kv'), function (el, i) { el.textContent = vals[i]; }); }
    function setRows(pane, rows, empty, raw) {
        var t = pane.querySelector('.an2-t'); if (!t) return;
        var head = t.querySelector('.an2-h'), o = head ? head.outerHTML : '';
        rows.forEach(function (r) { o += '<div class="an2-r">' + r.map(function (c, i) { return /^<span/.test(c) ? c : '<span>' + c + '</span>'; }).join('') + '</div>'; });
        if (!rows.length) o += '<div class="an2-empty">' + empty + '</div>';
        t.innerHTML = o;
        var sheet = pane.querySelector('.an2-sheet'); if (sheet) sheet.setAttribute('data-live', '1');
    }
    var ST = { sb: null, cab: '', at: {}, busy: {} };
    function loadSec(id, force) {
        var cfg = LIVE[id], pane = doc.getElementById('an-' + id), c = ST.cab; if (!cfg || !pane || !ST.sb || !c) return;
        if (ST.busy[id] || (!force && ST.at[id] && Date.now() - ST.at[id] < 60000)) return;
        ST.busy[id] = true;
        var args = { p_cabinet: c }; Object.keys(cfg.args).forEach(function (k) { args[k] = cfg.args[k]; });
        Promise.resolve(ST.sb.rpc(cfg.rpc, args)).then(function (r) {
            if (ST.cab !== c || !r || r.error || !Array.isArray(r.data)) return;
            ST.at[id] = Date.now(); cfg.paint(pane, r.data);
            try { root.localStorage.setItem('nr_an_' + id + '_' + c, JSON.stringify(r.data)); } catch (e) { /* без кэша */ }
        }).catch(function () { /* остаётся прежнее */ }).then(function () { ST.busy[id] = false; });
    }
    function showLive(o) {
        o = o || {}; if (!o.cabinetId) return;
        mount();
        if (ST.cab !== o.cabinetId) {
            ST.cab = o.cabinetId; ST.at = {};
            Object.keys(LIVE).forEach(function (id) {
                var pane = doc.getElementById('an-' + id); if (!pane) return;
                pane.innerHTML = frame(SECTIONS.filter(function (x) { return x.id === id; })[0]);
                var ch = null; try { ch = JSON.parse(root.localStorage.getItem('nr_an_' + id + '_' + ST.cab) || 'null'); } catch (e) { ch = null; }
                if (ch) LIVE[id].paint(pane, ch);
            });
        }
        ST.sb = o.supabase;
        Object.keys(LIVE).forEach(function (id) { loadSec(id, false); });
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
            }).join('') + '</div><div class="an2-strip" id="an2-strip"></div><span class="an2-per" id="an2-per"></span></div>' +
            SECTIONS.map(function (s, i) { return '<div class="an2-pane" id="an-' + s.id + '"' + (i ? ' hidden' : '') + '>' + frame(s) + '</div>'; }).join('') + '</div>';
        host.querySelector('#an2-tabs').addEventListener('click', function (e) {
            var b = e.target.closest('[data-an]'); if (!b) return;
            Array.prototype.forEach.call(host.querySelectorAll('.an2-b'), function (x) {
                var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
                var pane = doc.getElementById('an-' + x.getAttribute('data-an')); if (pane) pane.hidden = !on;
            });
            ACTIVE = b.getAttribute('data-an'); renderStrip();
        });
        host.addEventListener('click', function (e) {
            var sc = e.target.closest('.an2-sc');
            if (sc) { var k = sc.getAttribute('data-s'), shut = sc.classList.toggle('shut'); sc.firstChild.textContent = sc.firstChild.textContent.replace(/^[▾▸]/, shut ? '▸' : '▾'); Array.prototype.forEach.call(host.querySelectorAll('.an2-r[data-sec="' + k + '"]'), function (r) { r.hidden = shut; }); return; }
            var st = e.target.closest('#an2-strip [data-g], #an2-strip [data-i]'); if (!st) return;
            var id = ACTIVE, d = DATA[id]; if (!d) return; var sel = SEL[id] = SEL[id] || {};
            if (st.hasAttribute('data-i')) { var i = st.getAttribute('data-i'); sel[i] = !sel[i]; }
            else if (st.getAttribute('data-g') === 'all') { SEL[id] = {}; }
            else { var g = grpOf(d.L)[+st.getAttribute('data-g')]; if (g) { var full = g.idx.every(function (j) { return sel[j]; }); g.idx.forEach(function (j) { sel[j] = !full; }); } }
            applySel(id);
        });
        period();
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
    root.NrAnalytics = { sections: SECTIONS, mount: mount, show: showLive, abcCalc: abcCalc, pricesCalc: pricesCalc, seasonCalc: seasonCalc };
})(window);
