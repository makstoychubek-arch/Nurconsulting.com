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
        ads: '<path d="M4 10v4a1 1 0 0 0 1 1h2.5l7 4.5V5.5L7.5 10H5a1 1 0 0 0-1 0z"/><path d="M18.5 9.5a4 4 0 0 1 0 5"/>',
        abc: '<path d="M4 20h16"/><path d="M6 20v-8M11 20V6M16 20v-5"/>',
        season: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8 3v4M16 3v4"/>',
        price: '<path d="M4 12.5V5h7.5l8.5 8.5-7.5 7.5L4 12.5z"/><circle cx="8.5" cy="9" r="1.3"/>'
    };

    /* kpi: подписи четырёх карточек; cols: колонки таблицы (первая шире); rows: сколько строк-заготовок; hint: что покажет раздел */
    var SECTIONS = [
        { id: 'ads', title: 'Реклама', hint: 'Кампании WB за 14 дней: расход, заказы, выручка с рекламы, ДРР (расход / выручка с рекламы). В минус: ДРР выше 30% или расход без заказов.',
            kpi: ['Расход', 'ДРР', 'Выручка с рекламы', 'Кампаний в минус'],
            cols: ['Кампания', 'Расход', 'Заказы', 'Выручка', 'ДРР', 'Кликов', 'Статус'], rows: 12 },
        { id: 'abc', title: 'ABC', hint: 'Какие артикулы дают 80% выручки (A), следующие 15% (B) и остальные 5% (C) за 28 дней. Прибыль по артикулам в базе не хранится, поэтому считаем по выручке.',
            kpi: ['Класс A', 'Класс B', 'Класс C', 'Доля выручки класса A'],
            cols: ['Артикул', 'Выручка', 'Доля', 'Накоплено', 'Класс', 'Заказов', 'Что делать'], rows: 12 },
        { id: 'season', title: 'Сезонность', hint: 'В какие дни недели заказов больше, за 12 недель (среднее за день). Для рекламы и раздач.',
            kpi: ['Лучший день недели', 'Худший день недели', 'Пик месяца', 'Разброс заказов'],
            cols: ['Показатель', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], rows: 2 },
        { id: 'price', title: 'Цены', hint: 'Как менялись заказы после смены цены, по каждому артикулу.',
            kpi: ['Смен цены', 'Эластичность', 'Лучшая цена', 'Заказов после смены'],
            cols: ['Артикул', 'Дата смены', 'Было', 'Стало', 'Заказов до', 'Заказов после', 'Эффект'], rows: 12 }
    ];

    function pill(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px;border-radius:6px"></i>'; }

    function frame(s) {
        var n = s.cols.length;
        var o = '<p class="an2-hint">' + s.hint + '</p>';
        o += '<div class="an2-kpis">' + s.kpi.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll"><div class="an2-t" style="--an-cols:' + n + '">';
        o += '<div class="an2-r an2-h">' + s.cols.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
        for (var r = 0; r < s.rows; r++) {
            o += '<div class="an2-r">' + s.cols.map(function (c, ci) {
                if (s.id === 'season' && ci === 0) return '<span class="an2-lb">' + ['Заказов в день', 'Выручка в день'][r] + '</span>';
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

    /** Реклама: ДРР = расход / выручка с рекламы; в минус: ДРР > 30% или расход есть, а заказов нет. */
    function adsCalc(rows) {
        var list = (rows || []).map(function (r) {
            var sp = Number(r.spend) || 0, rev = Number(r.revenue) || 0, o = Number(r.orders) || 0;
            return { name: r.campaign, spend: sp, orders: o, revenue: rev, clicks: Number(r.clicks) || 0, status: r.status,
                drr: rev > 0 ? sp / rev * 100 : null, bad: sp > 0 && (o === 0 || (rev > 0 && sp / rev > 0.3)) };
        }).filter(function (x) { return x.spend > 0 || x.orders > 0; });
        list.sort(function (a, b) { return (b.bad - a.bad) || (b.spend - a.spend); });
        var sp = list.reduce(function (t, x) { return t + x.spend; }, 0), rev = list.reduce(function (t, x) { return t + x.revenue; }, 0);
        return { list: list, spend: sp, revenue: rev, drr: rev > 0 ? sp / rev * 100 : null, bad: list.filter(function (x) { return x.bad; }).length };
    }

    /** ABC по выручке: A до 80% накопленной, B до 95%, остальное C. */
    function abcCalc(rows) {
        var list = (rows || []).map(function (r) { return { label: r.label, revenue: Number(r.revenue) || 0, orders: Number(r.orders) || 0 }; })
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

    var LIVE = {
        ads: { rpc: 'analytics_ads', args: { p_days: 14 }, paint: function (pane, rows) {
            var c = adsCalc(rows);
            setKpi(pane, [fmtN(c.spend), pct(c.drr), fmtN(c.revenue), fmtN(c.bad)]);
            setRows(pane, c.list.slice(0, 300).map(function (x) {
                return [lb(x.name), fmtN(x.spend), fmtN(x.orders), fmtN(x.revenue), '<span class="an2-num' + (x.bad ? ' an2-bad' : '') + '">' + pct(x.drr) + '</span>', fmtN(x.clicks), x.bad ? 'В минус: пересмотреть ставку' : 'Окупается'];
            }), 'Расхода по рекламе за 14 дней нет.');
        } },
        abc: { rpc: 'analytics_abc', args: { p_days: 28 }, paint: function (pane, rows) {
            var c = abcCalc(rows);
            setKpi(pane, [fmtN(c.A), fmtN(c.B), fmtN(c.C), pct(c.shareA)]);
            setRows(pane, c.list.slice(0, 300).map(function (x) {
                return [lb(x.label), fmtN(x.revenue), pct(x.share), pct(x.acc), '<span class="an2-num">' + x.cls + '</span>', fmtN(x.orders), x.act];
            }), 'Продаж за 28 дней нет.');
        } },
        season: { rpc: 'analytics_season', args: { p_days: 84 }, paint: function (pane, rows) {
            var c = seasonCalc(rows);
            setKpi(pane, [c.best || '—', c.worst || '—', c.peak ? c.peak + '-е число' : '—', pct(c.spread)]);
            if (!c.ok) return;
            setRows(pane, [['<span class="an2-lb">Заказов в день</span>'].concat(c.orders.map(function (v) { return (Math.round(v * 10) / 10).toLocaleString('ru-RU'); })),
                ['<span class="an2-lb">Выручка в день</span>'].concat(c.revenue.map(fmtN))], '', true);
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
            }).join('') + '</div><span class="an2-per" id="an2-per"></span></div>' +
            SECTIONS.map(function (s, i) { return '<div class="an2-pane" id="an-' + s.id + '"' + (i ? ' hidden' : '') + '>' + frame(s) + '</div>'; }).join('') +
            '<p class="an2-note">Раздел «Цены» ждёт истории цен: в базе её пока нет.</p></div>';
        host.querySelector('#an2-tabs').addEventListener('click', function (e) {
            var b = e.target.closest('[data-an]'); if (!b) return;
            Array.prototype.forEach.call(host.querySelectorAll('.an2-b'), function (x) {
                var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
                var pane = doc.getElementById('an-' + x.getAttribute('data-an')); if (pane) pane.hidden = !on;
            });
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
    root.NrAnalytics = { sections: SECTIONS, mount: mount, show: showLive, adsCalc: adsCalc, abcCalc: abcCalc, seasonCalc: seasonCalc };
})(window);
