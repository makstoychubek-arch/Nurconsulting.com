/**
 * РНП «План/факт» (новый вид, владелец, 28 декабря 2026): неделя = 7 дней заказов, потом «Заказы» и «Продажи» план / факт / %.
 * Впереди идущие дни показывают план серым. Площадка одна: WB или Ozon. Факт заказов = воронка WB (Корзина × Заказы%).
 */
(function (root) {
    var DOW = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
    var MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

    /** Лист строится ровно из артикулов РНП (видимых, в порядке РНП) — без зашитых списков. */
    function sheetMeta() {
        return { kind: 'rnp', title: 'ПЛАН/ФАКТ', skuHeader: 'SKU' };
    }

    function applyCatalog(articles) {
        var seen = {};
        return (articles || []).filter(function (a) {
            var id = Number(a && a.nm_id);
            if (!id || seen[id]) return false;
            seen[id] = true;
            return true;
        }).map(function (a) { return { nm_id: Number(a.nm_id), name: a.name }; });
    }

    function num(v) {
        var n = Number(v);
        return Number.isFinite(n) ? n : 0;
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    }

    function ymdParts(ymd) {
        var p = String(ymd || '').split('-');
        return { y: Number(p[0]), m: Number(p[1]), d: Number(p[2]) };
    }

    function addDays(ymd, n) {
        var p = ymdParts(ymd);
        var dt = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
        return dt.toISOString().slice(0, 10);
    }

    function mondayOnOrBefore(ymd) {
        var p = ymdParts(ymd);
        var dt = new Date(Date.UTC(p.y, p.m - 1, p.d));
        var dow = dt.getUTCDay();
        var off = dow === 0 ? 6 : dow - 1;
        return addDays(ymd, -off);
    }

    function lastDayOfMonth(monthKey) {
        var p = String(monthKey || '').split('-').map(Number);
        var dt = new Date(Date.UTC(p[0], p[1], 0));
        return dt.toISOString().slice(0, 10);
    }

    function weeksForMonth(monthKey) {
        var key = String(monthKey || '').slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(key)) return [];
        var first = key + '-01';
        var last = lastDayOfMonth(key);
        var start = mondayOnOrBefore(first);
        var weeks = [];
        var cur = start;
        while (cur <= last) {
            var dates = [];
            var i;
            for (i = 0; i < 7; i++) dates.push(addDays(cur, i));
            weeks.push({ start: dates[0], end: dates[6], dates: dates });
            cur = addDays(cur, 7);
            if (weeks.length >= 6) break;
        }
        return weeks;
    }

    /** Недели пн–вс, которые задевает выбранный в шапке период (не больше десяти: период РНП до 62 дней). */
    function weeksForRange(from, to) {
        var weeks = [], cur = mondayOnOrBefore(from);
        while (cur <= to && weeks.length < 10) {
            var dates = [0, 1, 2, 3, 4, 5, 6].map(function (n) { return addDays(cur, n); });
            weeks.push({ start: dates[0], end: dates[6], dates: dates });
            cur = addDays(cur, 7);
        }
        return weeks;
    }

    function ddmm(ymd) {
        var p = String(ymd || '').split('-');
        if (p.length < 3) return '';
        return p[2] + '.' + p[1];
    }

    /** Карточка WB «Заказы»: Корзина × Заказы%. Не max со statistics-api. */
    function factOrders(row) {
        if (!row || typeof row !== 'object') return 0;
        // Готовое число дня из воронки WB (как «Динамика продаж») — главнее любых расчётов.
        if (row.fact_orders != null && row.fact_orders !== '') return Math.max(0, Math.round(num(row.fact_orders)));
        if (row.funnel_orders != null && row.funnel_orders !== '') return Math.max(0, Math.round(num(row.funnel_orders)));
        var cart = num(row.basket_count != null ? row.basket_count : row.cartCount);
        var conv = num(row.funnel_order_conv != null ? row.funnel_order_conv : row.cartToOrderConversion);
        if (cart > 0 && conv > 0) return Math.round(cart * conv / 100);
        var n = num(row.orders_count);
        return n > 0 ? n : 0;
    }

    /** План недели: сумма дней (key: planned_orders или planned_sales); null, если плана нет. */
    function planWeek(plansByDate, dates, key) {
        if (!plansByDate || !dates) return null;
        var sum = 0, any = false, i, v;
        for (i = 0; i < dates.length; i++) {
            v = plansByDate[dates[i]] && plansByDate[dates[i]][key];
            if (v != null && v !== '') { sum += num(v); any = true; }
        }
        return any ? sum : null;
    }

    function blankInt(n) {
        if (n == null || n === '' || !Number(n)) return '';
        return String(Math.max(1, Math.ceil(Number(n) - 0.05))); // план без дробей, вверх; факт и так целый
    }

    function sum(a) { return a.reduce(function (s, n) { return s + (Number(n) || 0); }, 0); }
    /** «14 – 20 дек», на стыке месяцев «28 дек – 3 янв». */
    function weekLabel(w) {
        var a = w.start.split('-').map(Number), b = w.end.split('-').map(Number);
        return a[2] + (a[1] === b[1] ? '' : ' ' + MON[a[1] - 1]) + ' – ' + b[2] + ' ' + MON[b[1] - 1];
    }

    /* ── Цвет по величине, один на сайт (владелец, 22 декабря 2026): много зелёное, мало красное, середина без заливки ── */
    /** Шкала набора чисел: минимум, медиана, максимум. zero: середина это ноль (прибыль, сдвиги), минус всегда красный. */
    function heatScale(vals, zero) {
        var a = (vals || []).filter(function (v) { return v != null && Number.isFinite(v); });
        if (!a.length) return null;
        var mn = Math.min.apply(null, a), mx = Math.max.apply(null, a);
        return zero ? { min: Math.min(mn, 0), mid: 0, max: Math.max(mx, 0) } : { min: mn, mid: median(a), max: mx };
    }
    /** inv: меньше значит лучше (ДРР, цена клика, возвраты). */
    function heatTone(v, s, inv) { // от −1 (плохо) до 1 (хорошо), 0 середина
        if (!s || v == null || !Number.isFinite(v) || s.max <= s.min) return 0;
        var t = v >= s.mid ? (s.max > s.mid ? (v - s.mid) / (s.max - s.mid) : 0) : (s.mid > s.min ? -(s.mid - v) / (s.mid - s.min) : 0);
        t = Math.max(-1, Math.min(1, t)); if (inv) t = -t;
        return Math.abs(t) < 0.04 ? 0 : t;
    }
    function heatBg(v, s, inv) {
        var t = heatTone(v, s, inv); if (!t) return '';
        return 'color-mix(in srgb, var(' + (t > 0 ? '--green' : '--red') + ') ' + (6 + 34 * Math.abs(t)).toFixed(1) + '%, transparent)';
    }
    root.NrHeat = { scale: heatScale, bg: heatBg, tone: heatTone };
    /** Ячейка листа: заливка поверх цвета страницы (шапка закреплена, сквозь неё ничего не видно). */
    function heatCss(v, s) { var b = heatBg(v, s); return b ? 'background:' + b.replace('transparent)', 'var(--surface-solid));') : ''; }
    var PLAN_SCALE = { min: 0.4, mid: 0.85, max: 1.1 }; // выполнение плана: ниже 40% самый красный, от 110% самый зелёный
    /** Какая доля недели прошла целыми днями: незаконченную неделю сравниваем с частью плана. */
    function weekPassed(w, today) { return w.dates.filter(function (d) { return d < today; }).length / 7; }

    function median(arr) {
        var a = arr.slice().sort(function (x, y) { return x - y; });
        var n = a.length;
        return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
    }

    function pctText(pct) {
        return pct == null || !isFinite(pct) ? '' : Math.round(pct * 100) + '%';
    }

    function todayYmd() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function build(opts) {
        var monthKey = (opts && opts.monthKey) || '';
        var weeks = opts && opts.from && opts.to ? weeksForRange(opts.from, opts.to) : weeksForMonth(monthKey);
        var meta = sheetMeta();
        var articles = applyCatalog((opts && opts.articles) || []);
        var daily = (opts && opts.daily) || {};
        var plans = (opts && opts.plans) || {};
        var title = (opts && opts.title) || meta.title;
        var today = (opts && opts.today) || todayYmd();
        var skuHeader = (opts && opts.skuHeader != null) ? opts.skuHeader : meta.skuHeader;
        var rows = articles.map(function (art) {
            var nm = Number(art.nm_id);
            var dayMap = daily[nm] || daily[String(nm)] || {};
            var planMap = plans[nm] || plans[String(nm)] || {};
            return {
                nm_id: nm,
                name: art.name || String(nm),
                weeks: weeks.map(function (w) {
                    var facts = w.dates.map(function (d) { return factOrders(dayMap[d]); });
                    return {
                        dates: w.dates, facts: facts, factSum: sum(facts),
                        dayPlans: w.dates.map(function (d) { return num(planMap[d] && planMap[d].planned_orders); }),
                        planOrders: planWeek(planMap, w.dates, 'planned_orders'),
                        planSales: planWeek(planMap, w.dates, 'planned_sales'),
                        factSales: sum(w.dates.map(function (d) { return num(dayMap[d] && dayMap[d].sales_count); })),
                    };
                }),
            };
        });
        // Артикулы без единого заказа, продажи и плана за период строку не занимают (пока цифры не пришли, показываем все)
        if (!(opts && opts.loading)) {
            var busy = rows.filter(function (r) { return r.weeks.some(function (b) { return b.factSum || b.factSales || b.planOrders || b.planSales; }); });
            if (busy.length) rows = busy;
        }
        var totals = weeks.map(function (w, wi) {
            var bs = rows.map(function (r) { return r.weeks[wi]; });
            var col = function (key) { return w.dates.map(function (d, i) { return sum(bs.map(function (b) { return b[key][i]; })); }); };
            var all = function (key) { return sum(bs.map(function (b) { return b[key]; })); };
            return { dates: w.dates, facts: col('facts'), dayPlans: col('dayPlans'), factSum: all('factSum'), planOrders: all('planOrders'), planSales: all('planSales'), factSales: all('factSales') };
        });
        return {
            monthKey: monthKey,
            title: title,
            skuHeader: skuHeader || '',
            kind: meta.kind,
            today: today,
            weeks: weeks,
            rows: rows,
            totals: totals,
            loading: !!(opts && opts.loading),
        };
    }

    function td(cls, style, text) {
        return '<td class="' + cls + '"' + (style ? ' style="' + style + '"' : '') + '>' + text + '</td>';
    }

    /** Помечает ячейки недели классом pf-wN — на телефоне показывается одна неделя. */
    function tagWeek(str, n) { return str.replace(/class="pf-/g, 'class="pf-w' + n + ' pf-'); }

    var GROUPS = [['Заказы', 'planOrders', 'factSum'], ['Продажи', 'planSales', 'factSales']];
    /** План, факт и процент недели. Процент незаконченной недели красим по прошедшей части плана. */
    function sumCells(b, passed, cell) {
        return GROUPS.map(function (g) {
            var plan = b[g[1]], fact = b[g[2]], k = plan ? fact / plan : null;
            return cell('pf-p', '', blankInt(plan)) + cell('pf-f', '', blankInt(fact))
                + cell('pf-k', k != null && passed ? heatCss(k / passed, PLAN_SCALE) : '', passed ? pctText(k) : '');
        }).join('');
    }

    function headerHtml(model) {
        var r1 = '<th class="pf-b" rowspan="2">Артикул</th><th class="pf-c" rowspan="2">' + esc(model.skuHeader) + '</th>', r2 = '';
        var r3 = '<th class="pf-b">План дня выполнен</th><th class="pf-c"></th>', r4 = '<th class="pf-b">Всего</th><th class="pf-c">' + (model.rows.length || '') + '</th>';
        // Заливка в шапке внутри ячейки: сама ячейка закреплена и должна оставаться непрозрачной
        var cell = function (cls, style, text) { return '<th class="' + cls + '">' + (style ? '<span class="pf-h" style="' + style + '">' + text + '</span>' : text) + '</th>'; };
        model.weeks.forEach(function (w, wi) {
            var t = model.totals[wi], done = function (i) { return w.dates[i] < model.today; }, scale = heatScale(t.facts.filter(function (n, i) { return done(i); }));
            var a = '<th class="pf-day pf-week" colspan="7">' + weekLabel(w) + '</th>', b = '', c = '', d = '';
            GROUPS.forEach(function (g) { a += '<th class="pf-p pf-grp" colspan="3">' + g[0] + '</th>'; });
            w.dates.forEach(function (day, i) {
                var k = t.dayPlans[i] ? t.facts[i] / t.dayPlans[i] : null, fut = day > model.today || (day === model.today && !t.facts[i]);
                b += '<th class="pf-day pf-date' + (day === model.today ? ' pf-today' : '') + (i ? '' : ' pf-first') + '">' + ddmm(day) + '<small>' + DOW[i] + '</small></th>';
                c += cell('pf-day pf-coeff' + (i ? '' : ' pf-first'), done(i) && k != null ? heatCss(k, PLAN_SCALE) : '', done(i) ? pctText(k) : '');
                d += cell('pf-day pf-total' + (fut ? ' pf-fut' : '') + (i ? '' : ' pf-first'), done(i) ? heatCss(t.facts[i], scale) : '', blankInt(fut ? t.dayPlans[i] : t.facts[i]));
            });
            GROUPS.forEach(function () { b += '<th class="pf-p pf-sub">план</th><th class="pf-f pf-sub">факт</th><th class="pf-k pf-sub">%</th>'; });
            c += '<th class="pf-p"></th><th class="pf-f"></th><th class="pf-k"></th>'.repeat(2);
            d += sumCells(t, weekPassed(w, model.today), cell);
            r1 += tagWeek(a, wi); r2 += tagWeek(b, wi); r3 += tagWeek(c, wi); r4 += tagWeek(d, wi);
        });
        return '<tr class="pf-r1">' + r1 + '</tr><tr class="pf-r2">' + r2 + '</tr><tr class="pf-r3">' + r3 + '</tr><tr class="pf-r4">' + r4 + '</tr>';
    }

    var SKEL_ROWS = 26;
    /** Каркас до прихода артикулов: те же строки и колонки, вместо цифр плашки (is-loading). */
    function skeletonBodyHtml(model) {
        var wk = model.weeks.map(function (w, wi) {
            var h = '', i;
            for (i = 0; i < 7; i++) h += td('pf-day' + (i ? '' : ' pf-first'), '', '');
            return tagWeek(h + (td('pf-p', '', '') + td('pf-f', '', '') + td('pf-k', '', '')).repeat(2), wi);
        }).join('');
        return ('<tr>' + td('pf-b', '', '') + td('pf-c', '', '') + wk + '</tr>').repeat(SKEL_ROWS);
    }

    function bodyHtml(model) {
        if (!model.rows.length) return skeletonBodyHtml(model);
        // Шкала своя у каждой недели: день против остальных артикулов
        var scales = model.weeks.map(function (w, wi) {
            var days = [];
            model.rows.forEach(function (r) { r.weeks[wi].facts.forEach(function (n, i) { if (n > 0 && w.dates[i] < model.today) days.push(n); }); });
            return { day: heatScale(days), passed: weekPassed(w, model.today) };
        });
        return model.rows.map(function (row) {
            return '<tr>' + td('pf-b', '', esc(row.name).replace(/_/g, '_<wbr>') + '<small class="pf-nm">' + esc(row.nm_id) + '</small>') + td('pf-c', '', esc(row.nm_id))
                + row.weeks.map(function (b, wi) {
                    var h = b.dates.map(function (d, i) {
                        var n = b.facts[i], fut = d > model.today || (d === model.today && !n);
                        return td('pf-day' + (fut ? ' pf-fut' : '') + (i ? '' : ' pf-first'), d < model.today && n > 0 ? heatCss(n, scales[wi].day) : '', blankInt(fut ? b.dayPlans[i] : n));
                    }).join('');
                    return tagWeek(h + sumCells(b, scales[wi].passed, td), wi);
                }).join('') + '</tr>';
        }).join('');
    }

    var curWeek = null, curMonth = '';

    /** Неделя, показанная на телефоне: выбранная, иначе та, где сегодня. */
    function activeWeek(model) {
        var key = model.weeks.length ? model.weeks[0].start + model.weeks[model.weeks.length - 1].end : '';
        if (curMonth !== key) { curMonth = key; curWeek = null; }
        if (curWeek != null && curWeek < model.weeks.length) return curWeek;
        var i;
        for (i = 0; i < model.weeks.length; i++) {
            if (model.today >= model.weeks[i].start && model.today <= model.weeks[i].end) return i;
        }
        return Math.max(0, model.weeks.length && model.weeks[model.weeks.length - 1].end < model.today ? model.weeks.length - 1 : 0);
    }

    function pagerHtml(model) {
        var cur = activeWeek(model);
        return '<div class="pf-pager">' + model.weeks.map(function (w, i) {
            return '<button type="button" class="pf-pg' + (i === cur ? ' is-on' : '') + '" data-w="' + i + '" onclick="RnpPlanFact.setWeek(' + i + ')">'
                + ddmm(w.start) + '–' + ddmm(w.end) + '</button>';
        }).join('') + '</div>';
    }

    function setWeek(i) {
        curWeek = Number(i) || 0;
        if (typeof document === 'undefined') return;
        var t = document.querySelector('.pf-sheet');
        if (t) t.setAttribute('data-wk', String(curWeek));
        var btns = document.querySelectorAll('.pf-pg');
        var k;
        for (k = 0; k < btns.length; k++) btns[k].classList.toggle('is-on', Number(btns[k].getAttribute('data-w')) === curWeek);
        var sc = document.querySelector('.pf-scroll');
        if (sc) sc.scrollLeft = 0;
    }

    function tableHtml(model) {
        var cols = '<col class="pf-cb" style="width:236px"><col class="pf-cc" style="width:92px">';
        model.weeks.forEach(function (wk, wi) {
            var c = '<col class="pf-w' + wi + '" style="width:';
            cols += c.replace('class="', 'class="pf-d1 ') + '49px">' + (c + '39px">').repeat(6) + (c + '52px">').repeat(6);
        });
        return '<div class="pf-scroll"><table class="pf-sheet' + (model.loading || !model.rows.length ? ' is-loading' : '') + (model.rows.length ? '' : ' is-skel') + '" data-wk="' + activeWeek(model) + '"><colgroup>' + cols + '</colgroup>'
            + '<thead>' + headerHtml(model) + '</thead>'
            + '<tbody>' + bodyHtml(model) + '</tbody>'
            + '</table></div>';
    }

    /** page: лист на странице, назад ведёт стрелка шапки, своей панели не нужно. */
    function shellHtml(model, page) {
        return (page ? '' : '<div class="pf-bar">'
            + '<button type="button" class="pf-back" onclick="RnpPlanFact.close()" aria-label="Назад">‹ РНП</button>'
            + '<div class="pf-bar-title" id="rnp-plan-fact-title">' + esc(model.title) + '</div>'
            + '<button type="button" class="pf-close" onclick="RnpPlanFact.close()" aria-label="Закрыть">×</button>'
            + '</div>')
            + pagerHtml(model)
            + tableHtml(model);
    }

    function isPhone() { return typeof matchMedia === 'function' && matchMedia('(max-width: 768px)').matches; }

    // Телефон: за один жест таблица едет либо вбок, либо вверх-вниз (не по диагонали), за край не тянется.
    function bindAxisLock(sc) {
        if (!sc || sc.__pfLock) return;
        sc.__pfLock = true;
        var x0 = 0, y0 = 0, px = 0, py = 0, axis = '', timer = 0, touching = false;
        var lockL = 0, lockT = 0; // вторую ось держим на месте (overflow:hidden сбрасывал позицию на iPhone)
        function restore() { clearTimeout(timer); axis = ''; }
        function later() { clearTimeout(timer); timer = setTimeout(restore, 160); }
        sc.addEventListener('touchstart', function (e) {
            if (!isPhone() || !e.touches || e.touches.length !== 1) return;
            clearTimeout(timer); touching = true; axis = '';
            x0 = px = e.touches[0].clientX; y0 = py = e.touches[0].clientY;
        }, { passive: true });
        sc.addEventListener('touchmove', function (e) {
            if (!isPhone() || !e.touches || e.touches.length !== 1) return;
            var x = e.touches[0].clientX, y = e.touches[0].clientY, dx = x - px, dy = y - py;
            px = x; py = y;
            if (!axis) {
                var ax = Math.abs(x - x0), ay = Math.abs(y - y0);
                if (Math.max(ax, ay) < 6) return;
                axis = ax > ay ? 'x' : 'y';
                lockL = sc.scrollLeft; lockT = sc.scrollTop;
            }
            if (!e.cancelable) return;
            var maxL = sc.scrollWidth - sc.clientWidth, maxT = sc.scrollHeight - sc.clientHeight;
            if (axis === 'x' && ((dx > 0 && sc.scrollLeft <= 0) || (dx < 0 && sc.scrollLeft >= maxL - 1))) e.preventDefault();
            if (axis === 'y' && ((dy > 0 && sc.scrollTop <= 0) || (dy < 0 && sc.scrollTop >= maxT - 1))) e.preventDefault();
        }, { passive: false });
        sc.addEventListener('touchend', function () { touching = false; later(); }, { passive: true });
        sc.addEventListener('touchcancel', function () { touching = false; restore(); }, { passive: true });
        sc.addEventListener('scroll', function () {
            if (axis === 'y' && sc.scrollLeft !== lockL) sc.scrollLeft = lockL;
            else if (axis === 'x' && sc.scrollTop !== lockT) sc.scrollTop = lockT;
            if (axis && !touching) later();
        }, { passive: true });
    }

    function ensureOverlay() {
        var el = document.getElementById('rnp-plan-fact-overlay');
        if (!el) {
            el = document.createElement('div');
            el.id = 'rnp-plan-fact-overlay';
            el.className = 'rnp-plan-fact-overlay';
            el.setAttribute('onclick', 'if(event.target===this) RnpPlanFact.close()');
            el.innerHTML = '<div class="rnp-plan-fact-dialog nr-win" role="dialog" aria-modal="true" aria-labelledby="rnp-plan-fact-title">'
                + '<div id="rnp-plan-fact-body"></div></div>';
        }
        if (el.parentElement !== document.body) document.body.appendChild(el);
        return el;
    }

    function onKey(e) {
        if (e.key === 'Escape') close();
    }

    /** ПК: все недели периода стоят рядом, как дни в РНП; открываем на текущей неделе; следующая видна, если влезает целиком (прошлые слева). */
    var shownKey = '';
    function showWeek(sc, now, i) {
        if (isPhone()) return;
        var last = [].slice.call(sc.querySelectorAll('thead .pf-r1 .pf-w' + i)).pop();
        if (!last) return;
        var x = last.offsetLeft + last.offsetWidth - sc.clientWidth, cur = sc.querySelector('thead .pf-r1 .pf-w' + now);
        var from = cur ? cur.offsetLeft - 328 : x;   // 328: закреплённые «Артикул» и «SKU»
        sc.scrollLeft = Math.max(0, Math.min(x, from));
    }

    /** Телефон: ряд недель прокручен так, чтобы выбранная кнопка была видна по центру. */
    function showChip() {
        var on = pageHost && pageHost.querySelector('.pf-pg.is-on'), row = on && on.parentElement;
        if (row && row.scrollWidth > row.clientWidth) row.scrollLeft += on.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - on.offsetWidth) / 2;
    }

    var pageHost = null;
    /** Лист по кускам: шапка, строки, хвост. Строки сравниваем текстом, чтобы менять только те, где цифры другие. */
    function parts(html) {
        var i = html.indexOf('<tbody>') + 7, j = html.lastIndexOf('</tbody>');
        return i > 6 && j > i ? { a: html.slice(0, i), rows: html.slice(i, j).split(/(?=<tr[ >])/), z: html.slice(j) } : null;
    }
    /** Длинный лист: видимые строки сразу, остальные следующими кадрами (230 артикулов × 60 ячеек держали экран 380 мс). */
    function draw(host, p, all) {
        var n = all || p.rows.length < 90 || !root.requestAnimationFrame ? p.rows.length : 45;
        host.innerHTML = p.a + p.rows.slice(0, n).join('') + p.z;
        host.__pfp = p; p.n = n;
        var body = host.querySelector('.pf-scroll tbody');
        if (n < p.rows.length) root.requestAnimationFrame(function step() {
            if (host.__pfp !== p || !body.isConnected) return;
            body.insertAdjacentHTML('beforeend', p.rows.slice(p.n, p.n + 40).join('')); p.n += 40;
            if (p.n < p.rows.length) root.requestAnimationFrame(step);
        });
    }
    /** Тот же лист с новыми цифрами: меняем только изменившиеся строки. false: лист другой, рисуем заново. */
    function patch(host, p) {
        var o = host.__pfp, body = host.querySelector('.pf-scroll tbody'), i, t;
        if (!o || !p || !body || o.phone !== p.phone || o.a !== p.a || o.z !== p.z || o.rows.length !== p.rows.length) return false;
        for (i = 0; i < p.rows.length; i++) if (o.rows[i] !== p.rows[i]) { t = body.rows[i]; if (t) t.outerHTML = p.rows[i]; o.rows[i] = p.rows[i]; }
        return true;
    }

    function open(opts) {
        if (typeof document === 'undefined') return build(opts);
        var model = build(opts);
        if (opts && opts.host) {
            // страница: лист рисуется прямо во вкладке, без окна и подложки
            pageHost = opts.host;
            var pg = pageHost.querySelector('.pf-scroll'), html = shellHtml(model, true), cut = parts(html);
            if (cut) cut.phone = isPhone();
            if (pg && pg.clientWidth && patch(pageHost, cut)) return model; // тот же лист: меняем только строки с новыми цифрами
            var px = pg ? pg.scrollLeft : 0, py = pg ? pg.scrollTop : 0;
            if (cut) draw(pageHost, cut, !!py); else pageHost.innerHTML = html;
            var pc = pageHost.querySelector('.pf-scroll');
            var shown = curMonth + '|' + isPhone(); // activeWeek уже запомнила период
            if (pc && pc.clientWidth && (shown !== shownKey || !pg)) { shownKey = shown; showWeek(pc, activeWeek(model), Math.min(activeWeek(model) + 1, model.weeks.length - 1)); }
            else if (pc && (px || py)) { pc.scrollLeft = px; pc.scrollTop = py; }
            bindAxisLock(pc);
            showChip();
            return model;
        }
        var overlay = ensureOverlay();
        var body = document.getElementById('rnp-plan-fact-body');
        // Перерисовка после догрузки данных не должна сбрасывать прокрутку.
        var prev = body && body.querySelector('.pf-scroll');
        var sx = prev ? prev.scrollLeft : 0, sy = prev ? prev.scrollTop : 0;
        if (body) body.innerHTML = shellHtml(model);
        var cur = body && body.querySelector('.pf-scroll');
        if (cur && (sx || sy)) { cur.scrollLeft = sx; cur.scrollTop = sy; }
        bindAxisLock(cur);
        overlay.classList.add('is-open');
        document.body.classList.add('rnp-pf-open');
        if (root.NrWin && !overlay.classList.contains('is-bound')) { root.NrWin.bind(overlay); overlay.classList.add('is-bound'); }
        document.removeEventListener('keydown', onKey);
        document.addEventListener('keydown', onKey);
        return model;
    }

    function close() {
        if (pageHost) { pageHost = null; if (typeof root.showTab === 'function') root.showTab('rnp'); return; }
        var overlay = document.getElementById('rnp-plan-fact-overlay');
        if (overlay) overlay.classList.remove('is-open');
        if (typeof document !== 'undefined') {
            document.body.classList.remove('rnp-pf-open');
            document.removeEventListener('keydown', onKey);
        }
    }

    var api = {
        num: num, factOrders: factOrders, weeksForMonth: weeksForMonth, weeksForRange: weeksForRange,
        mondayOnOrBefore: mondayOnOrBefore, addDays: addDays, ddmm: ddmm,
        planWeek: planWeek, weekLabel: weekLabel,
        sheetMeta: sheetMeta, applyCatalog: applyCatalog,
        build: build, tableHtml: tableHtml, shellHtml: shellHtml,
        open: open, close: close, setWeek: setWeek,
    };
    root.RnpPlanFact = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
