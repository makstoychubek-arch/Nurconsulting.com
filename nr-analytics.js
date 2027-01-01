/* Аналитика (только команда, BETA), каркас (владелец, 17 декабря 2026: «красивый переключатель в одном листе, в стиле РНП»).
 * Пять разделов на одном листе: Возвраты, Реклама, ABC, Сезонность, Цены (Запас переехал в Логистику). Сверху таблетка-переключатель как в РНП
 * (значок у каждого раздела, у выбранного подпись), под ней полоса из четырёх карточек и таблица. Названия карточек и колонок
 * настоящие, цифры пока плашки с бликом: данные подключаем по разделам следующими шагами.
 * Подраздел из левого меню: кнопки переключателя лежат в #an2-tabs с атрибутом data-an (их кликает nr-nav.js). */
(function (root) {
    'use strict';
    var TX = root.NrTax || (typeof require === 'function' ? require('./nr-tax.js') : null);
    var doc = root.document;
    if (!doc) return;

    var I = {
        abc: '<path d="M4 20h16"/><path d="M6 20v-8M11 20V6M16 20v-5"/>',
        season: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8 3v4M16 3v4"/>',
        price: '<path d="M4 12.5V5h7.5l8.5 8.5-7.5 7.5L4 12.5z"/><circle cx="8.5" cy="9" r="1.3"/>'
    };

    /* kpi: подписи четырёх карточек; cols: колонки таблицы (первая шире); rows: сколько строк-заготовок; hint: что покажет раздел */
    var SECTIONS = [
        { id: 'abc', title: 'ABC', hint: '28 дней по вчерашний. A это артикулы, которые дают 80% прибыли, B следующие 15%, C остальные. Прибыль после всех расходов WB, рекламы, налога и себестоимости, как в РНП.',
            kpi: ['Класс A', 'Класс B', 'Класс C', 'Доля прибыли класса A'],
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
        o += '<div class="an2-sheet"><div class="an2-scroll an2-ph-box"><div class="an2-t an2-tr" style="--an-cols:' + n + ';--an-n:' + (n - 1) + ';--an-t:0px"><div class="an2-r an2-h an2-ph"><span></span>';
        for (var c = 1; c < n; c++) o += '<span><i class="an2-noph"></i>' + pill('60%', 10) + '</span>';
        o += '</div>';
        PRICE_M.forEach(function (m) { o += '<div class="an2-r"><span class="an2-lb">' + m + '</span>' + [1, 2, 3, 4, 5, 6].map(function () { return '<span>' + pill('60%', 12) + '</span>'; }).join('') + '</div>'; });
        return o + '</div></div></div>';
    }

    /** Каркас ABC: те же полосы разделов и строки, что в готовой таблице, цифры плашками. */
    function frameAbc(s) {
        var n = 14, o = '<p class="an2-hint">' + s.hint + '</p><div class="an2-kpis">' + s.kpi.map(function (k) { return '<div class="an2-k"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>'; }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll an2-ph-box"><div class="an2-t an2-tr" style="--an-cols:' + (n + 1) + ';--an-n:' + n + ';--an-t:96px"><div class="an2-r an2-h an2-ph"><span></span>';
        var cells = ''; for (var c = 0; c < n; c++) { o += '<span><i class="an2-noph"></i></span>'; cells += '<span>' + pill('60%', 10) + '</span>'; }
        o += '<span class="an2-tot">ИТОГ<small>за период</small></span></div>';
        abcSections().forEach(function (sec) {
            o += '<div class="an2-r an2-sc"><span>▾ ' + sec.title + '</span></div>';
            sec.rows.forEach(function (m) { o += '<div class="an2-r"><span class="an2-lb">' + m.name + '</span>' + cells + '<span class="an2-tot">' + pill('60%', 10) + '</span></div>'; });
        });
        return o + '</div></div></div>';
    }

    function frame(s) {
        if (s.id === 'price') return frameT(s);
        if (s.id === 'abc') return (root.NrAbc ? '<div class="ab"' + (VIEW === 'map' ? '' : ' hidden') + '>' + root.NrAbc.skeleton() + '</div>' : '') + frameAbc(s).replace('<div class="an2-sheet">', '<div class="an2-sheet"' + (VIEW === 'map' && root.NrAbc ? ' hidden' : '') + '>');
        var n = s.cols.length;
        var o = (s.id === 'season' ? '<div class="sz">' + seasonCharts(null, null) + '</div>' : '') + '<p class="an2-hint">' + s.hint + '</p>';
        o += '<div class="an2-kpis">' + s.kpi.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll an2-ph-box"><div class="an2-t" style="--an-cols:' + n + '">';
        o += '<div class="an2-r an2-h">' + s.cols.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
        for (var r = 0; r < s.rows; r++) {
            o += '<div class="an2-r">' + s.cols.map(function (c, ci) {
                if (s.id === 'season' && ci === 0) return '<span class="an2-lb">' + ['Заказов в день', 'Выручка, тыс', 'Средний чек', 'Индекс заказов'][r] + '</span>';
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

    function n0(v) { v = Number(v); return isFinite(v) ? v : 0; }
    function div(a, b, k) { return b > 0 ? a / b * (k || 1) : null; }
    /** Класс по накопленной доле: A до 80%, B до 95%, остальное C (list уже отсортирован по убыванию). */
    function classes(list, val, key) {
        var total = list.reduce(function (t, x) { return t + Math.max(0, val(x)); }, 0), acc = 0;
        list.forEach(function (x) { var v = Math.max(0, val(x)), before = total > 0 ? acc / total : 1; acc += v; x[key] = v <= 0 ? '−' : before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C'; });
        return total;
    }
    /** Ровность спроса по заказам за 8 недель (коэффициент вариации): X до 25%, Y до 50%, Z больше. Меньше 4 недель с заказами: класса нет. */
    function xyz(w) {
        if (!w || !w.length || w.filter(function (v) { return v > 0; }).length < 4) return null;
        var m = w.reduce(function (a, b) { return a + b; }, 0) / w.length, d = Math.sqrt(w.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / w.length), cv = d / m * 100;
        return { cv: cv, cls: cv <= 25 ? 'X' : cv <= 50 ? 'Y' : 'Z' };
    }
    /** Деньги артикула по формулам РНП: к выводу = к перечислению − расходы WB − реклама − налог от вывода; прибыль = к выводу − себестоимость − прочие расходы. */
    function money(x) {
        var net = Math.max(0, x.sc - x.rc);
        x.costSum = net * x.cost; x.otherSum = net * x.other;
        var out = x.tt - x.dl - x.st - x.pn - x.ad; x.tax = x.taxPct / 100 * out; x.payout = out - x.tax; x.profit = x.payout - x.costSum - x.otherSum;
        // Себестоимость не внесена: прибыль была бы завышена, поэтому её не показываем и в итог не берём
        x.noCost = !(x.cost > 0); if (x.noCost) x.profit = 0; x.ttc = x.noCost ? 0 : x.tt; x.scc = x.noCost ? 0 : x.sc;
        return x;
    }
    var SUMS = ['revenue', 'orders', 'sc', 'rc', 'tt', 'real', 'dl', 'st', 'pn', 'ad', 'stock', 'prevRev', 'costSum', 'otherSum', 'payout', 'profit', 'frozen', 'ttc', 'scc'];
    /** Итог по набору артикулов: складываем слагаемые, проценты считаются из сумм, а не усредняются. */
    function total(list) { var t = { ext: list.some(function (x) { return x.ext; }) }; SUMS.forEach(function (k) { t[k] = list.reduce(function (a, x) { return a + n0(x[k]); }, 0); }); return t; }

    /** ABC по прибыли: A до 80% накопленной, B до 95%, остальное и убыточные C. Себестоимость не внесена: класса нет, артикул в конце списка.
     *  Запасной короткий ответ сервера (без ext) прибыли не знает, тогда классы по выручке. */
    function abcCalc(rows) {
        var list = (rows || []).map(function (r) {
            var x = { nm: r.nm_id, label: r.label, fam: r.fam || '', photo: r.photo_url || '', revenue: n0(r.revenue), orders: n0(r.orders), ext: !!r.ext };
            if (x.ext) { ['sc', 'rc', 'tt', 'real', 'dl', 'st', 'pn', 'ad', 'stock', 'prevRev', 'cost', 'other', 'taxPct'].forEach(function (k) { x[k] = n0(r[k]); }); x.frozen = x.stock * x.cost; x.xyz = xyz(r.w); money(x); }
            return x;
        });
        var dead = list.filter(function (x) { return !(x.revenue > 0) && x.ext && x.stock > 0; }).sort(function (a, b) { return b.frozen - a.frozen || b.stock - a.stock; });
        dead.forEach(function (x) { x.dead = 1; x.cls = ''; x.actS = 'Без продаж'; x.act = 'Остаток есть, выкупов за 28 дней нет'; });
        list = list.filter(function (x) { return x.revenue > 0; });
        var by = list.some(function (x) { return x.ext; }) ? 'profit' : 'revenue', val = function (x) { return by === 'profit' && x.noCost ? 0 : n0(x[by]); };
        list.sort(function (a, b) { return by === 'profit' && !a.noCost !== !b.noCost ? (a.noCost ? 1 : -1) : val(b) - val(a) || b.revenue - a.revenue; });
        var tot = classes(list, val, 'cls'), acc = 0, cnt = { A: 0, B: 0, C: 0 }, shareA = 0;
        list.forEach(function (x) {
            x.cls = by === 'profit' && x.noCost ? '' : x.cls === '−' ? 'C' : x.cls;
            x.val = val(x); var v = Math.max(0, x.val); acc += v; x.share = tot > 0 && x.cls ? v / tot * 100 : null; x.acc = tot > 0 && x.cls ? acc / tot * 100 : null;
            x.days = x.ext ? div(x.stock, x.orders / 28) : null;
            var a = x.cls === 'A' ? ['Беречь', 'Даёт основную прибыль: держать запас и цену'] : x.cls === 'B' ? ['Развить', 'Прибыльный, можно растить'] : ['Проверить', 'Прибыли почти нет: поднять цену или вывести'];
            if (x.noCost) a = ['Нет себеса', 'Внесите себестоимость в «Товары → Цены», тогда посчитается прибыль'];
            else if (x.ext && x.profit < 0) a = ['Убыток', 'Продаётся в минус: цена, реклама или себестоимость'];
            else if (x.cls !== 'C' && x.days != null && x.days < 14) a = ['Пополнить', 'Остатка меньше чем на 14 дней'];
            else if (x.cls === 'C' && x.days != null && x.days > 90) a = ['Распродать', 'Остатка больше чем на 90 дней'];
            x.actS = a[0]; x.act = a[1];
            if (x.cls) cnt[x.cls]++; if (x.cls === 'A') shareA += x.share;
        });
        return { list: list, dead: dead, by: by, A: cnt.A, B: cnt.B, C: cnt.C, shareA: tot > 0 ? shareA : null };
    }

    /** Строки по дням (WB), карточки, остатки и реклама → по одной записи на артикул. from это первый день текущих 28, раньше него прошлый период. */
    function abcAgg(src, from) {
        var by = {}, art = {}, t0 = Date.parse(from) - 28 * 864e5;
        (src.arts || []).forEach(function (a) { art[a.nm_id] = a; });
        (src.daily || []).forEach(function (d) {
            var x = by[d.nm_id]; if (!x) { x = by[d.nm_id] = { w: [0, 0, 0, 0, 0, 0, 0, 0] }; SUMS.forEach(function (k) { x[k] = 0; }); }
            var day = String(d.date).slice(0, 10), wi = Math.floor((Date.parse(day) - t0) / 6048e5); if (wi >= 0 && wi < 8) x.w[wi] += n0(d.orders_count);
            if (day < from) { x.prevRev += n0(d.sales_sum); return; }
            x.revenue += n0(d.sales_sum); x.orders += n0(d.orders_count); x.sc += n0(d.sales_count); x.rc += n0(d.returns_count);
            x.tt += n0(d.to_transfer); x.real += n0(d.realization);
            x.dl += n0(d.delivery_sum); x.st += n0(d.storage_sum); x.pn += n0(d.penalty_sum) + n0(d.deduction_sum) + n0(d.acceptance_sum);
        });
        var arr = function (v) { return Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : []; };
        (src.ads || []).forEach(function (r) {
            var d = r.data || {}, nms = [].concat(arr(d.nm), arr(d.nms), arr(d.nmIds));
            arr(d.apps).forEach(function (ap) { if (ap) nms = nms.concat(arr(ap.nm), arr(ap.nms), arr(ap.nmIds)); });
            nms.forEach(function (m) { var x = m && by[m.nmId != null ? m.nmId : m.nm_id]; if (x) x.ad += n0(m.sum) || n0(m.spend); });
        });
        // Товар с остатком, но без единой строки по дням, тоже показываем: в нём лежат деньги
        (src.stocks || []).forEach(function (s0) { var x = by[s0.nm_id], q = n0(s0.quantity); if (!x && q > 0 && art[s0.nm_id]) { x = by[s0.nm_id] = { w: [0, 0, 0, 0, 0, 0, 0, 0] }; SUMS.forEach(function (k) { x[k] = 0; }); } if (x) x.stock += q; });
        return Object.keys(by).map(function (nm) {
            var x = by[nm], a = art[nm] || {}; x.nm_id = Number(nm); x.ext = 1; x.label = a.name || a.card_title || nm; x.photo_url = a.photo_url || ''; x.fam = root.NrSeasons && a.nm_id ? root.NrSeasons._famOf(a) : '';
            x.cost = n0(a.cost_price); x.other = a.other_costs_unit != null && a.other_costs_unit !== '' ? n0(a.other_costs_unit) : n0(a.other_costs); x.taxPct = n0(src.taxPct);
            return x;
        });
    }

    /** Разделы и строки ABC. f(x) работает и для артикула, и для итога (сумма слагаемых); at: false значит «в итоге прочерк». */
    function abcSections() {
        var N = function (g) { return function (x) { return x.ext ? fmtN(g(x)) : '—'; }; }, P = function (g) { return function (x) { return x.ext ? pct(g(x)) : '—'; }; };
        var sg = function (g, p) { return function (x) { var v = x.ext ? g(x) : null; if (v == null) return '—'; return '<span style="color:' + (v > 0 ? 'var(--green,#16a34a)' : v < 0 ? 'var(--red,#dc2626)' : 'inherit') + '">' + (p === 'delta' && v > 0 ? '+' : '') + (p ? pct(v) : fmtN(v)) + '</span>'; }; };
        var gr = function (a, b) { return function (x) { return x[b] > 0 ? (x[a] - x[b]) / x[b] * 100 : null; }; };
        var letter = function (c, bad) { return c ? '<span class="an2-num' + (c === 'A' ? ' an2-cA' : bad.indexOf(c) >= 0 ? ' an2-cC' : '') + '">' + c + '</span>' : '—'; };
        var r = function (name, f, at, ok) { return { name: name, f: f, at: at !== false, ok: ok }; };
        var pr = function (g) { return function (x) { return x.noCost ? null : g(x); }; }, many = function (k, n) { return function (x) { return n0(x[k]) >= n; }; };
        return [
            { title: 'Класс', rows: [r('Класс', function (x) { return letter(x.cls, 'C'); }, false), r('Ровность спроса', function (x) { return x.xyz ? '<span title="Разброс заказов по неделям ' + Math.round(x.xyz.cv) + '%">' + x.xyz.cls + '</span>' : '—'; }, false),
                r('Что делать', function (x) { return '<span title="' + esc(x.act) + '">' + x.actS + '</span>'; }, false)] },
            { title: 'Прибыль', rows: [r('Прибыль', sg(pr(function (x) { return x.profit; }))), r('Доля прибыли %', function (x) { return pct(x.share); }, false), r('Накоплено %', function (x) { return pct(x.acc); }, false), r('Прибыль на 1 шт', sg(pr(function (x) { return div(x.profit, x.scc); }))),
                r('Маржа %', sg(pr(function (x) { return div(x.profit, x.ttc, 100); }), 'pct')), r('Окупаемость %', sg(pr(function (x) { return div(x.profit, x.costSum, 100); }), 'pct'))] },
            { title: 'Продажи', rows: [r('Выручка', function (x) { return fmtN(x.revenue); }), r('К прошлым 28 дн.', sg(gr('revenue', 'prevRev'), 'delta')), r('Заказов', function (x) { return fmtN(x.orders); }), r('Выкуплено', N(function (x) { return x.sc; })), r('Выкуп %', P(function (x) { return div(x.sc, x.orders, 100); }), true, many('orders', 10))] }
        ];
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


    /** Год на графике: в январе этот год ещё пуст, поэтому до февраля сравниваем два прошлых. */
    function seasonYear(t) { var d = new Date((t || Date.now()) + 216e5); return d.getUTCFullYear() - (d.getUTCMonth() ? 0 : 1); }
    /** Продано по месяцам: два последних года рядом. rows: [{ym:'2026-03', sales}] */
    function monthsCalc(rows, year) {
        var y = year || seasonYear(), a = [], b = [], i, by = {};
        (rows || []).forEach(function (x) { by[x.ym] = Number(x.sales) || 0; });
        for (i = 1; i <= 12; i++) { var m = '-' + ('0' + i).slice(-2); a.push(by[(y - 1) + m] || 0); b.push(by[y + m] || 0); }
        return { y: y, prev: a, cur: b, max: Math.max.apply(null, a.concat(b)), ok: a.concat(b).some(function (v) { return v > 0; }) };
    }
    var MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    /** Два графика столбиками: месяцы (этот год и прошлый) и дни недели. Без данных те же места стоят плашками. */
    function seasonCharts(c, m) {
        var bar = function (v, mx, cls, t) { return '<i class="' + cls + '" style="height:' + (mx > 0 && v > 0 ? Math.max(1.5, v / mx * 100).toFixed(1) : 0) + '%"' + (t ? ' title="' + t + '"' : '') + '></i>'; };
        var wait = function (n) { return '<div class="sz-b">' + new Array(n + 1).join('<span><em></em><u>' + pill('60%', 70) + '</u><small></small></span>') + '</div>'; };
        var k = function (v) { return v >= 10000 ? Math.round(v / 1000) + 'к' : v >= 1000 ? (Math.round(v / 100) / 10).toLocaleString('ru-RU') + 'к' : v ? fmtN(v) : ''; };
        var mo = !m ? wait(12) : !m.ok ? '<p class="sz-no">Продаж по месяцам пока нет</p>' : '<div class="sz-b">' + MON.map(function (n, i) {
            return '<span><em>' + k(m.cur[i] || m.prev[i]) + '</em><u>' + bar(m.prev[i], m.max, 'p', n + ' ' + (m.y - 1) + ': ' + fmtN(m.prev[i]) + ' шт') + bar(m.cur[i], m.max, 'c', n + ' ' + m.y + ': ' + fmtN(m.cur[i]) + ' шт') + '</u><small>' + n + '</small></span>';
        }).join('') + '</div>';
        var mx = c ? Math.max.apply(null, c.orders) : 0;
        var we = !c ? wait(7) : !c.ok ? '<p class="sz-no">Заказов за 12 недель нет</p>' : '<div class="sz-b">' + c.orders.map(function (v, i) {
            return '<span><em>' + fmtN(v) + '</em><u>' + bar(v, mx, DOW[i] === c.best ? 'c' : 'p', '') + '</u><small>' + DOW[i] + '</small></span>';
        }).join('') + '</div>';
        var y = m ? m.y : seasonYear();
        return '<section><h4>Продано по месяцам, шт<span><i class="p"></i>' + (y - 1) + '<i class="c"></i>' + y + '</span></h4>' + mo + '</section>' +
            '<section><h4>Заказов в день по дням недели<span>' + (c && c.ok ? 'лучший ' + c.best + ', слабый ' + c.worst : '') + '</span></h4>' + we + '</section>';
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
    var SEL = {}, DATA = {}, ACTIVE = 'abc', SHUT = {}, ABC = null, VIEW = 'map';
    try { if (root.localStorage.getItem('nr_abc_view') === 'table') VIEW = 'table'; } catch (e) { /* обзор */ }
    /** ABC: «Обзор» (nr-abc.js) и «Таблица» со всеми строками. Рисуем только открытый вид: таблица это тысячи клеток. */
    function paintAbc() {
        var pane = doc.getElementById('an-abc'); if (!pane) return;
        var map = VIEW === 'map' && !!root.NrAbc && !(ABC && !ABC.list.length && !ABC.dead.length), a = pane.querySelector('.ab'), b = pane.querySelector('.an2-sheet');
        if (a) a.hidden = !map; if (b) b.hidden = map;
        mapCls();
        if (!ABC) return;
        if (!map) { paintTable(pane, 'abc', ABC.list, abcSections(), 'Продаж за 28 дней нет.'); return; }
        var had = DATA.abc; DATA.abc = { L: ABC.list, rows: had && had.L === ABC.list ? had.rows : [] }; SEL.abc = SEL.abc || {};
        applySel('abc');
    }
    /** В обзоре прокручивается вся страница, в таблице только сама таблица */
    function mapCls() { var t = doc.getElementById('tab-analytics'); if (t) t.classList.toggle('is-map', ACTIVE === 'abc' && VIEW === 'map' && !!root.NrAbc); }
    function paintMap() {
        var el = doc.querySelector('#an-abc .ab'); if (!el || !ABC) return;
        var sel = SEL.abc || {}, any = Object.keys(sel).some(function (k) { return sel[k]; });
        root.NrAbc.paint(el, { list: any ? ABC.list.filter(function (x, i) { return sel[i]; }) : ABC.list, dead: any ? [] : ABC.dead, by: ABC.by, sections: abcSections() });
    }
    function setView(v) {
        VIEW = v; try { root.localStorage.setItem('nr_abc_view', v); } catch (e) { /* без памяти */ }
        modeBar(); paintAbc();
    }
    function modeBar() {
        var el = doc.getElementById('an2-mode'); if (!el) return; el.hidden = ACTIVE !== 'abc' || !root.NrAbc;
        Array.prototype.forEach.call(el.children, function (b) { var on = b.getAttribute('data-abv') === VIEW; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    }
    try { SHUT = JSON.parse(root.localStorage.getItem('nr_an_shut') || '{}') || {}; } catch (e) { SHUT = {}; }
    function grpOf(L) {
        // модель как в «Сезонах» (fam), иначе первое слово названия без учёта регистра и подчёркиваний
        var cnt = {}, g = {}, order = [], word = function (x) { if (x.fam) return x.fam; var t = String(x.label || '').trim().split(/[\s_\-]+/)[0].toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
        L.forEach(function (x) { var w = word(x); cnt[w] = (cnt[w] || 0) + 1; });
        L.forEach(function (x, i) { var w = word(x), k = cnt[w] > 1 ? w : 'Прочее'; if (!g[k]) { g[k] = []; order.push(k); } g[k].push(i); });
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
            o += '<div class="rnp-cat-pill" data-cat="' + esc(g.name) + '"><button type="button" class="rnp-cat-n' + (full ? ' active' : '') + '" data-g="' + gi + '" title="' + esc(g.name) + ': выбрать всю группу" aria-label="' + esc(g.name) + ': выбрать всю группу">' + g.idx.length + '</button>';
            g.idx.forEach(function (i) { var x = d.L[i]; o += '<button type="button" class="an2-sa' + (sel[i] ? ' on' : '') + '" data-i="' + i + '" title="' + esc(x.label) + '">' + (x.photo ? '<img src="' + esc(x.photo) + '" alt="" loading="lazy">' : '<i></i>') + '</button>'; });
            o += '</div>';
        });
        return o;
    }
    function renderStrip() {
        var el = doc.getElementById('an2-strip'); if (!el) return;
        el.innerHTML = stripHtml(ACTIVE); el.classList.toggle('none', ACTIVE === 'season'); el.style.visibility = DATA[ACTIVE] && DATA[ACTIVE].L.length ? '' : 'hidden';
    }
    function applySel(id) {
        var pane = doc.getElementById('an-' + id), d = DATA[id]; if (!pane || !d) return;
        if (id === 'abc' && VIEW === 'map' && root.NrAbc && (d.L.length || (ABC && ABC.dead.length))) { paintMap(); renderStrip(); return; }
        var sel = SEL[id] || {}, any = Object.keys(sel).some(function (k) { return sel[k]; });
        var vis = d.L.map(function (x, i) { return !any || !!sel[i]; }), nv = vis.filter(Boolean).length;
        var t = pane.querySelector('.an2-t'); if (!t) return;
        var aggT = d.rows.length ? total(d.L.filter(function (x, i) { return vis[i]; })) : null, all = d.L.reduce(function (a, x) { return a + n0(x.revenue); }, 0);
        if (aggT) aggT.share = all > 0 ? aggT.revenue / all * 100 : null;
        t.style.setProperty('--an-n', nv);
        Array.prototype.forEach.call(t.querySelectorAll('.an2-r:not(.an2-sc)'), function (r) {
            var cs = r.children;
            for (var i = 0; i < d.L.length; i++) if (cs[i + 1]) cs[i + 1].style.display = vis[i] ? '' : 'none';
            var tt = r.querySelector('.an2-tot[data-t]');
            if (tt) {
                var k = tt.getAttribute('data-t'), sum = 0;
                for (var j = 0; j < d.L.length; j++) if (vis[j] && cs[j + 1] && cs[j + 1].hasAttribute('data-v')) sum += Number(cs[j + 1].getAttribute('data-v')) || 0;
                if (k === 'fn') { tt.innerHTML = d.rows[+tt.getAttribute('data-r')].f(aggT); } else tt.textContent = k === 'pct' ? pct(sum) : fmtN(sum);
            }
        });
        renderStrip();
    }
    /* Цвет строк (владелец, 22 декабря 2026): много зелёное, мало красное; inv: меньше значит лучше; z: середина это ноль.
       Расходы суммой не красим: у ходового товара они всегда больше. */
    var HEAT = { inv: ['Возврат %', 'ДРР %', 'ДРР от выручки %', 'Цена клика', 'Цена заказа', 'Логистика на 1 шт'],
        z: ['К прошлым 28 дн.', 'К выводу', 'Прибыль', 'Прибыль на 1 шт', 'Маржа %', 'Окупаемость %', 'Эффект'],
        up: ['Выручка', 'Доля %', 'Заказов', 'Заказов в день', 'Сумма заказов', 'Выкуплено', 'Выкуп %', 'Средний чек', 'Переходы', 'Корзины', 'В корзину %', 'Из корзины в заказ %', 'Переход в заказ %', 'Показы', 'CTR %', 'Заказов с рекламы', 'Реализация', 'Хватит на дней'] };
    function cellNum(html) { var t = String(html).replace(/<[^>]*>/g, '').replace(/[\s\u00a0\u202f%+]/g, '').replace(/[−–]/g, '-').replace(',', '.'); return t === '' || !isFinite(t) ? null : Number(t); }
    /** Цвет цифр одной строки (тексты уже отформатированы): знак и сила, без заливки ячейки. */
    function heatRow(name, texts) {
        var k = Object.keys(HEAT).filter(function (x) { return HEAT[x].indexOf(name) >= 0; })[0], H = root.NrHeat; if (!k || !H) return texts.map(function () { return ''; });
        var v = texts.map(cellNum), s = H.scale(v, k === 'z');
        return v.map(function (n) { var t = n == null ? 0 : H.tone(n, s, k === 'inv'); return t ? ' data-hc style="--hc:var(' + (t > 0 ? '--green' : '--red') + ');--hv:' + Math.abs(t).toFixed(2) + '"' : ''; });
    }
    /** Таблица «артикулы в столбцах»: фото в шапке, разделы-полосы, колонка «Итог» (если есть строки с tot). */
    function paintTable(pane, id, L, sections, empty) {
        var t = pane.querySelector('.an2-t'); if (!t) return;
        var n = L.length, hasTot = sections.some(function (s) { return s.rows.some(function (r) { return r.tot || r.at; }); });
        var fnRows = []; DATA[id] = { L: L, rows: fnRows }; SEL[id] = SEL[id] || {};
        t.style.setProperty('--an-cols', n + 1); t.style.setProperty('--an-n', n); t.style.setProperty('--an-t', hasTot ? '64px' : '0px'); t.classList.add('an2-tr');
        if (!n) { // без товаров строки разъезжались на два ряда: показываем только сообщение
            t.innerHTML = '<div class="an2-empty">' + empty + '</div>';
            var sh = pane.querySelector('.an2-sheet'); if (sh) sh.setAttribute('data-live', '1');
            applySel(id); return;
        }
        var o = '<div class="an2-r an2-h an2-ph"><span></span>' + L.map(function (x) {
            return '<span title="' + esc(x.label) + '">' + (x.photo ? '<img src="' + esc(x.photo) + '" alt="" loading="lazy">' : '<i class="an2-noph"></i>') + '</span>';
        }).join('') + (hasTot ? '<span class="an2-tot">ИТОГ<small>за период</small></span>' : '') + '</div>';
        sections.forEach(function (s, si) {
            var shut = !!SHUT[id + si];
            o += '<div class="an2-r an2-sc' + (shut ? ' shut' : '') + '" data-s="' + id + si + '"><span>' + (shut ? '▸ ' : '▾ ') + esc(s.title) + '</span></div>';
            s.rows.forEach(function (m) {
                var txt = L.map(function (x) { return m.f(x); }), hb = heatRow(m.name, m.ok ? txt.map(function (v, i) { return m.ok(L[i]) ? v : ''; }) : txt);
                o += '<div class="an2-r"' + (shut ? ' hidden' : '') + ' data-sec="' + id + si + '"><span class="an2-lb">' + m.name + '</span>' + L.map(function (x, xi) {
                    var v = m.num ? m.num(x) : null;
                    var ft = txt[xi]; return '<span' + hb[xi] + (v != null ? ' data-v="' + v + '"' : '') + (String(ft).replace(/<[^>]*>/g, '').length >= 9 ? ' class="an2-sm"' : '') + '>' + ft + '</span>';
                }).join('') + (hasTot ? '<span class="an2-tot"' + (m.tot ? ' data-t="' + m.tot + '"' : m.at ? ' data-t="fn" data-r="' + (fnRows.push(m) - 1) + '"' : '') + '>' + (m.tot || m.at ? '' : '—') + '</span>' : '') + '</div>';
            });
        });
        t.innerHTML = o;
        var sheet = pane.querySelector('.an2-sheet'); if (sheet) sheet.setAttribute('data-live', '1');
        var keep = SEL[id]; Object.keys(keep).forEach(function (k) { if (+k >= n) delete keep[k]; });
        applySel(id);
    }

    /** Все строки таблицы кабинета: упакованная выгрузка с кэшем на устройстве (NrSnap), если её нет, страницами по 1000. */
    async function rowsOf(sb, table, c, from, to, cols, dcol) {
        var fl = [{ op: 'eq', column: 'cabinet_id', value: c }]; if (from) fl.push({ op: 'gte', column: dcol, value: from }, { op: 'lte', column: dcol, value: to });
        var r = root.NrSnap ? await root.NrSnap.fetchRows(sb, table, fl, '*') : null; if (r) return r;
        var out = [];
        for (var p = 0; p < 20; p++) {
            var q = sb.from(table).select(cols).eq('cabinet_id', c); if (from) q = q.gte(dcol, from).lte(dcol, to);
            (table === 'rnp_daily_data' ? ['date', 'nm_id'] : ['id']).forEach(function (o) { q = q.order(o, { ascending: true }); });
            var a = await q.range(p * 1000, p * 1000 + 999); if (a.error) throw a.error;
            out = out.concat(a.data || []); if ((a.data || []).length < 1000) break;
        }
        return out;
    }
    /** ABC со всеми метриками. Не получилось собрать: берём прежний короткий расчёт сервера (выручка и заказы). */
    async function abcFetch(sb, c) {
        var y = Date.now() + 216e5 - 864e5, iso = function (n) { return new Date(y - n * 864e5).toISOString().slice(0, 10); }, to = iso(0), from = iso(27);
        try {
            var r = await Promise.all([rowsOf(sb, 'rnp_daily_data', c, iso(55), to, '*', 'date'), rowsOf(sb, 'rnp_articles', c, '', '', '*'), rowsOf(sb, 'wb_stocks', c, '', '', '*'),
                rowsOf(sb, 'advertising_daily_stats', c, from, to, 'id,data', 'stat_date'), sb.from('rnp_settings').select('options').eq('cabinet_id', c).limit(1)]);
            if (r[4].error) throw r[4].error;
            var op = r[4].data && r[4].data[0] && r[4].data[0].options || {};
            if (r[0].length) return abcAgg({ daily: r[0], arts: r[1], stocks: r[2], ads: r[3], taxPct: TX.avg(TX.rule(op), from, to) }, from);
        } catch (e) { if (root.console) console.warn('[nr-analytics] abc', e && e.message); }
        var s = await sb.rpc('analytics_abc', { p_cabinet: c, p_days: 28 }); if (s.error) throw s.error; return s.data;
    }

    var LIVE = {
        abc: { every: 600000, fetch: abcFetch, paint: function (pane, rows) {
            var c = abcCalc(rows);
            setKpi(pane, [fmtN(c.A), fmtN(c.B), fmtN(c.C), pct(c.shareA)]);
            ABC = c; paintAbc();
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
                    { name: 'После', f: function (x) { return x.after == null ? '—' : dn(x.after) + (x.ad < 7 ? ' (' + x.ad + 'д)' : ''); } },
                    { name: 'Эффект', f: function (x) { return '<span style="color:' + col(x.eff) + '">' + sg(x.eff) + '</span>'; } }] }
            ], 'Смен цены через сайт за 90 дней нет.');
        } },
        season: { every: 600000, fetch: function (sb, c) {
            return Promise.all([sb.rpc('analytics_season', { p_cabinet: c, p_days: 84 }), Promise.resolve(sb.rpc('analytics_season_months', { p_cabinet: c })).catch(function () { return {}; })]).then(function (r) {
                if (r[0].error || !Array.isArray(r[0].data)) throw new Error('нет данных');
                return [{ days: r[0].data, months: Array.isArray(r[1].data) ? r[1].data : [] }];
            });
        }, paint: function (pane, rows) {
            if (!rows[0] || !rows[0].days) return; // память прежнего вида
            var c = seasonCalc(rows[0].days), sz = pane.querySelector('.sz'); if (sz) sz.innerHTML = seasonCharts(c, monthsCalc(rows[0].months));
            setKpi(pane, [c.best || '—', c.worst || '—', c.peak ? c.peak + '-е число' : '—', pct(c.spread)]);
            if (!c.ok) return;
            var avg = c.orders.reduce(function (t, v) { return t + v; }, 0) / 7 || 1;
            setRows(pane, [['<span class="an2-lb">Заказов в день</span>'].concat(c.orders.map(function (v) { return (Math.round(v * 10) / 10).toLocaleString('ru-RU'); })),
                ['<span class="an2-lb">Выручка, тыс</span>'].concat(c.revenue.map(function (v) { return fmtN(v / 1000); })),
                ['<span class="an2-lb">Средний чек</span>'].concat(c.orders.map(function (v, i) { return v > 0 ? fmtN(c.revenue[i] / v) : '—'; })),
                ['<span class="an2-lb">Индекс заказов</span>'].concat(c.orders.map(function (v) { var ix = v / avg * 100; return '<span class="an2-num" style="color:' + (ix >= 105 ? 'var(--green,#16a34a)' : ix <= 95 ? 'var(--red,#dc2626)' : 'inherit') + '">' + Math.round(ix) + '%</span>'; }))], '', true);
        } }
    };
    function lb(t) { return '<span class="an2-lb" title="' + esc(t) + '">' + esc(t) + '</span>'; }
    function setKpi(pane, vals) { Array.prototype.forEach.call(pane.querySelectorAll('.an2-kv'), function (el, i) { el.textContent = vals[i]; }); }
    function setRows(pane, rows, empty, raw) {
        var t = pane.querySelector('.an2-t'); if (!t) return;
        var head = t.querySelector('.an2-h'), o = head ? head.outerHTML : '';
        rows.forEach(function (r) {
            var hb = heatRow('Выручка', r.slice(1)); // дни недели: чем больше, тем зеленее
            o += '<div class="an2-r">' + r.map(function (c, i) { var st = i ? hb[i - 1] : ''; return i === 0 && /^<span/.test(c) ? c : '<span' + st + '>' + c + '</span>'; }).join('') + '</div>'; });
        if (!rows.length) o += '<div class="an2-empty">' + empty + '</div>';
        t.innerHTML = o;
        var sheet = pane.querySelector('.an2-sheet'); if (sheet) sheet.setAttribute('data-live', '1');
    }
    var ST = { sb: null, cab: '', at: {}, busy: {} };
    function loadSec(id, force) {
        var cfg = LIVE[id], pane = doc.getElementById('an-' + id), c = ST.cab; if (!cfg || !pane || !ST.sb || !c) return;
        if (ST.busy[id] === c || (!force && ST.at[id] && Date.now() - ST.at[id] < (cfg.every || 60000))) return;
        ST.busy[id] = c;
        var args = { p_cabinet: c }; Object.keys(cfg.args || {}).forEach(function (k) { args[k] = cfg.args[k]; });
        return Promise.resolve(cfg.fetch ? cfg.fetch(ST.sb, c).then(function (d) { return { data: d }; }) : ST.sb.rpc(cfg.rpc, args)).then(function (r) {
            if (ST.cab !== c) return;
            if (!r || r.error || !Array.isArray(r.data)) throw new Error('нет данных');
            ST.at[id] = Date.now(); cfg.paint(pane, r.data);
            try { root.localStorage.setItem('nr_an_' + id + '_' + c, JSON.stringify(r.data)); } catch (e) { /* без кэша */ }
        }).catch(function () { if (ST.cab === c) failed(pane, id); }).then(function () { if (ST.busy[id] === c) ST.busy[id] = ''; });
    }
    /** Не загрузилось: готовые цифры остаются, а вместо вечных плашек говорим об этом и даём повторить. */
    function failed(pane, id) {
        var sheet = pane.querySelector('.an2-sheet'), t = pane.querySelector('.an2-t'); if (!sheet || !t || sheet.getAttribute('data-live') || (id === 'abc' && ABC)) return;
        var map = pane.querySelector('.ab'); if (map) map.hidden = true; sheet.hidden = false;
        t.innerHTML = '<div class="an2-empty">Не удалось загрузить. <button type="button" class="an2-retry">Повторить</button></div>';
        t.querySelector('.an2-retry').addEventListener('click', function () {
            pane.innerHTML = frame(SECTIONS.filter(function (x) { return x.id === id; })[0]); loadSec(id, true);
        });
    }
    function showLive(o) {
        o = o || {}; if (!o.cabinetId) return;
        mount();
        if (ST.cab !== o.cabinetId) {
            ST.cab = o.cabinetId; ST.at = {}; ABC = null; delete DATA.abc; delete SEL.abc;
            Object.keys(LIVE).forEach(function (id) {
                var pane = doc.getElementById('an-' + id); if (!pane) return;
                pane.innerHTML = frame(SECTIONS.filter(function (x) { return x.id === id; })[0]);
                var ch = null; try { ch = JSON.parse(root.localStorage.getItem('nr_an_' + id + '_' + ST.cab) || 'null'); } catch (e) { ch = null; }
                if (ch) LIVE[id].paint(pane, ch);
            });
        }
        ST.sb = o.supabase;
        return Promise.all(Object.keys(LIVE).map(function (id) { return loadSec(id, false); }));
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
            }).join('') + '</div><div class="an2-strip" id="an2-strip"></div><div class="an2-pill an2-mode" id="an2-mode" role="group" aria-label="Вид ABC"><button type="button" class="an2-b" data-abv="map">Обзор</button><button type="button" class="an2-b" data-abv="table">Таблица</button></div><span class="an2-per" id="an2-per"></span></div>' +
            SECTIONS.map(function (s, i) { return '<div class="an2-pane" id="an-' + s.id + '"' + (i ? ' hidden' : '') + '>' + frame(s) + '</div>'; }).join('') + '</div>';
        host.querySelector('#an2-tabs').addEventListener('click', function (e) {
            var b = e.target.closest('[data-an]'); if (!b) return;
            Array.prototype.forEach.call(host.querySelectorAll('.an2-b'), function (x) {
                var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
                var pane = doc.getElementById('an-' + x.getAttribute('data-an')); if (pane) pane.hidden = !on;
            });
            ACTIVE = b.getAttribute('data-an'); modeBar(); mapCls(); renderStrip(); period();
        });
        host.querySelector('#an2-mode').addEventListener('click', function (e) { var b = e.target.closest('[data-abv]'); if (b && b.getAttribute('data-abv') !== VIEW) setView(b.getAttribute('data-abv')); });
        modeBar(); mapCls();
        host.addEventListener('click', function (e) {
            var sc = e.target.closest('.an2-sc');
            if (sc) { var k = sc.getAttribute('data-s'), shut = sc.classList.toggle('shut'); SHUT[k] = shut; try { root.localStorage.setItem('nr_an_shut', JSON.stringify(SHUT)); } catch (err) { /* без памяти */ } sc.firstChild.textContent = sc.firstChild.textContent.replace(/^[▾▸]/, shut ? '▸' : '▾'); Array.prototype.forEach.call(host.querySelectorAll('.an2-r[data-sec="' + k + '"]'), function (r) { r.hidden = shut; }); return; }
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
        // подпись говорит, за что посчитан открытый раздел: общий период сайта на эти расчёты не влияет
        var y = Date.now() + 216e5 - 864e5, f = function (n) { return new Date(y - n * 864e5).toISOString().slice(0, 10).split('-').reverse().join('.'); };
        el.textContent = ACTIVE === 'season' ? 'дни недели за 12 недель' : ACTIVE === 'price' ? 'смены за 90 дней' : f(27) + ' – ' + f(0);
    }

    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount); else mount();
    root.NrAnalytics = { sections: SECTIONS, mount: mount, show: showLive, abcCalc: abcCalc, abcAgg: abcAgg, rowsOf: rowsOf, total: total, xyz: xyz, pricesCalc: pricesCalc, seasonCalc: seasonCalc, monthsCalc: monthsCalc, seasonYear: seasonYear };
})(window);
