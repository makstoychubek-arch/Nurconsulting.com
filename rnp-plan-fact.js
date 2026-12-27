/**
 * РНП «План/факт» — лист как в Excel: Зевина «Общая РНП», База/Элиум «ПЛАНФАКТ».
 * Факт заказов = воронка WB (Корзина × Заказы%), не строки statistics-api.
 */
(function (root) {
    var DOW = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
    var DOW_S = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']; // на телефоне колонка узкая: показываем коротко (CSS .pf-dow::after)
    var FILL_PLAN = '#93C47D';
    var FILL_FACT = '#B6D7A8';
    var FILL_DARK = '#274E13';
    var FILL_TOTAL = '#D9EAD3';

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

    function planDay(plansByDate, dates) {
        if (!plansByDate || !dates) return null;
        var i, v;
        for (i = 0; i < dates.length; i++) {
            v = plansByDate[dates[i]] && plansByDate[dates[i]].planned_orders;
            if (v != null && v !== '') return num(v);
        }
        return null;
    }

    function planSalesWeek(plansByDate, dates) {
        if (!plansByDate || !dates) return null;
        var sum = 0, any = false, i, v;
        for (i = 0; i < dates.length; i++) {
            v = plansByDate[dates[i]] && plansByDate[dates[i]].planned_sales;
            if (v != null && v !== '') { sum += num(v); any = true; }
        }
        return any ? sum : null;
    }

    function blankInt(n) {
        if (n == null || n === '' || !Number(n)) return '';
        return String(Math.round(Number(n)));
    }

    function showInt(n, zeroOk) {
        if (n == null || n === '') return '';
        var x = Number(n);
        if (!Number.isFinite(x)) return '';
        if (!zeroOk && x === 0) return '';
        return String(Math.round(x));
    }

    function ratioSku(fact, planSales) {
        if (planSales == null || Number(planSales) === 0) return '#DIV/0!';
        return (Number(fact || 0) / Number(planSales)).toFixed(2);
    }

    function ratioTotal(fact, planSales) {
        if (!planSales) return '0%';
        return Math.round(Number(fact || 0) / Number(planSales) * 100) + '%';
    }

    function coeffPct(part, whole) {
        if (!whole) return '0%';
        return Math.round(Number(part || 0) / Number(whole) * 100) + '%';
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
    function heatBg(v, s, inv) {
        if (!s || v == null || !Number.isFinite(v) || s.max <= s.min) return '';
        var t = v >= s.mid ? (s.max > s.mid ? (v - s.mid) / (s.max - s.mid) : 0) : (s.mid > s.min ? -(s.mid - v) / (s.mid - s.min) : 0);
        t = Math.max(-1, Math.min(1, t)); if (inv) t = -t;
        if (Math.abs(t) < 0.04) return '';
        return 'color-mix(in srgb, var(' + (t > 0 ? '--green' : '--red') + ') ' + (6 + 34 * Math.abs(t)).toFixed(1) + '%, transparent)';
    }
    root.NrHeat = { scale: heatScale, bg: heatBg };
    /** Ячейка листа: заливка поверх цвета страницы (шапка закреплена, сквозь неё ничего не видно). */
    function heatCss(v, s) { var b = heatBg(v, s); return b ? 'background:' + b.replace('transparent)', 'var(--surface-solid));') : ''; }
    var PLAN_SCALE = { min: 0.4, mid: 0.85, max: 1.1 }; // выполнение плана: ниже 40% самый красный, от 110% самый зелёный
    /** Какая доля недели прошла целыми днями: незаконченную неделю сравниваем с частью плана. */
    function weekPassed(w, today) { return w.dates.filter(function (d) { return d < today; }).length / 7; }

    /** Строка коэффициентов (A4:BL4): ≥90% — зелёный, 5–89% — красный. */
    function coeffClass(pct) {
        if (pct == null || !isFinite(pct)) return '';
        if (pct >= 0.9) return ' pf-cf-ok';
        if (pct >= 0.05) return ' pf-cf-bad';
        return '';
    }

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
            var weekBlocks = weeks.map(function (w) {
                var facts = w.dates.map(function (d) { return factOrders(dayMap[d]); });
                var factSum = facts.reduce(function (s, n) { return s + n; }, 0);
                var dPlan = planDay(planMap, w.dates);
                var pSales = planSalesWeek(planMap, w.dates);
                return {
                    dates: w.dates,
                    facts: facts,
                    factSum: factSum,
                    dailyPlan: dPlan,
                    planSales: pSales,
                    ratio: ratioSku(factSum, pSales),
                    ratioPct: pSales ? factSum / pSales : null,
                };
            });
            return {
                nm_id: nm,
                name: art.name || String(nm),
                weeks: weekBlocks,
            };
        });
        var totals = weeks.map(function (w, wi) {
            var daySums = [0, 0, 0, 0, 0, 0, 0];
            var dailyPlan = 0, factSum = 0, planSales = 0;
            rows.forEach(function (r) {
                var b = r.weeks[wi];
                var i;
                for (i = 0; i < 7; i++) daySums[i] += b.facts[i] || 0;
                dailyPlan += num(b.dailyPlan);
                factSum += b.factSum;
                planSales += num(b.planSales);
            });
            var coeffs = daySums.map(function (n) { return coeffPct(n, dailyPlan); });
            var coeffNums = daySums.map(function (n) { return dailyPlan ? n / dailyPlan : null; });
            return {
                daySums: daySums,
                dailyPlan: dailyPlan,
                factSum: factSum,
                planSales: planSales,
                ratio: ratioTotal(factSum, planSales),
                coeffs: coeffs,
                coeffNums: coeffNums,
                planPct: planSales ? factSum / planSales : null,
                planCoeff: ratioTotal(factSum, planSales),
            };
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

    function th(cls, style, text) {
        return '<th class="' + cls + '"' + (style ? ' style="' + style + '"' : '') + '>' + text + '</th>';
    }

    function td(cls, style, text) {
        return '<td class="' + cls + '"' + (style ? ' style="' + style + '"' : '') + '>' + text + '</td>';
    }

    /** Помечает ячейки недели классом pf-wN — на телефоне показывается одна неделя. */
    function tagWeek(str, from, n) {
        return str.slice(0, from) + str.slice(from).replace(/class="/g, 'class="pf-w' + n + ' ');
    }

    function headerHtml(model) {
        var w, i, h1 = '', h2 = '', h3 = '', h4 = '', h5 = '';
        h1 += th('pf-a', '', '');
        h1 += th('pf-b pf-title', '', 'ПЛАН/ФАКТ');
        h1 += th('pf-c', '', '');
        h1 += th('pf-d', '', '');
        h2 += th('pf-a', '', '');
        h2 += th('pf-b', '', '');
        h2 += th('pf-c', '', '');
        h2 += th('pf-d', '', '');
        h3 += th('pf-a', '', '');
        h3 += th('pf-b', '', '');
        h3 += th('pf-c', '', '');
        h3 += th('pf-d', '', '');
        h4 += th('pf-a', '', '');
        h4 += th('pf-b', '', '');
        h4 += th('pf-c', '', '');
        h4 += th('pf-d', '', '');
        h5 += th('pf-a pf-total', '', '');
        h5 += th('pf-b pf-total', '', 'Артикул');
        h5 += th('pf-c pf-total', '', esc(model.skuHeader || ''));
        h5 += th('pf-d pf-total', '', '');
        for (w = 0; w < model.weeks.length; w++) {
            var s1 = h1.length, s2 = h2.length, s3 = h3.length, s4 = h4.length, s5 = h5.length;
            var week = model.weeks[w];
            var tot = model.totals[w] || {};
            // Итог дня: шкала по целым дням недели (сегодня ещё не закончилось, его не красим)
            var dayScale = heatScale((tot.daySums || []).filter(function (n, k) { return week.dates[k] < model.today; }));
            var passed = weekPassed(week, model.today);
            for (i = 0; i < 7; i++) {
                h1 += th('pf-day', '', '');
                var future = week.dates[i] > model.today;
                // сегодняшняя дата — фиолетовая (правило «Сегодня» в Excel)
                h2 += th('pf-day pf-date' + (week.dates[i] === model.today ? ' pf-today' : ''), '', ddmm(week.dates[i]));
                h3 += '<th class="pf-day pf-dow" data-s="' + DOW_S[i] + '">' + DOW[i] + '</th>';
                h4 += th('pf-day pf-coeff' + (future ? '' : coeffClass(tot.coeffNums && tot.coeffNums[i])), week.dates[i] >= model.today ? '' : heatCss(tot.coeffNums && tot.coeffNums[i], PLAN_SCALE), future ? '' : (tot.coeffs ? tot.coeffs[i] : ''));
                h5 += th('pf-day pf-total', week.dates[i] >= model.today ? '' : heatCss(tot.daySums && tot.daySums[i], dayScale), future ? '' : showInt(tot.daySums && tot.daySums[i], true));
            }
            h1 += th('pf-plan', '', 'ПЛАН Заказов, по дням');
            h1 += '<th class="pf-fact-h" colspan="3">ФАКТ Заказов за неделю</th>';
            h1 += th('pf-plan', '', 'ПЛАН ПРОДАЖ, за неделю');
            h2 += th('pf-plan', '', ddmm(week.start));
            h2 += th('pf-plan', '', '');
            h2 += th('pf-plan', '', '');
            h2 += th('pf-plan', '', '');
            h2 += th('pf-plan', '', '');
            h3 += th('pf-plan', '', ddmm(week.end));
            h3 += th('pf-fact-h', '', '');
            h3 += th('pf-fact-h', '', '');
            h3 += th('pf-fact-h', '', '');
            h3 += th('pf-plan', '', '');
            h4 += th('pf-plan pf-coeff' + coeffClass(tot.planPct), passed && tot.planPct != null ? heatCss(tot.planPct / passed, PLAN_SCALE) : '', tot.planPct == null ? '' : tot.planCoeff);
            h4 += th('pf-dark', '', '');
            h4 += th('pf-dark', '', '');
            h4 += th('pf-dark', '', '');
            h4 += th('pf-plan', '', '');
            h5 += th('pf-dark', '', showInt(tot.dailyPlan, false));
            h5 += th('pf-dark', '', '');
            h5 += th('pf-dark pf-ratio', '', tot.planPct == null ? '' : tot.ratio);
            h5 += th('pf-dark', '', showInt(tot.factSum, false));
            h5 += th('pf-dark', '', showInt(tot.planSales, false));
            h1 = tagWeek(h1, s1, w); h2 = tagWeek(h2, s2, w); h3 = tagWeek(h3, s3, w); h4 = tagWeek(h4, s4, w); h5 = tagWeek(h5, s5, w);
        }
        return '<tr class="pf-r1">' + h1 + '</tr>'
            + '<tr class="pf-r2">' + h2 + '</tr>'
            + '<tr class="pf-r3">' + h3 + '</tr>'
            + '<tr class="pf-r4">' + h4 + '</tr>'
            + '<tr class="pf-r5">' + h5 + '</tr>';
    }

    var SKEL_ROWS = 26;
    /** Каркас до прихода артикулов: те же строки и колонки, цифры-заглушки размыты стилем (is-loading). */
    function skeletonBodyHtml(model) {
        var out = '', r, wi, i;
        for (r = 0; r < SKEL_ROWS; r++) {
            var html = td('pf-a', '', '') + td('pf-b', '', 'Артикул товара') + td('pf-c', '', '000000000') + td('pf-d', '', '');
            for (wi = 0; wi < model.weeks.length; wi++) {
                var from = html.length;
                for (i = 0; i < 7; i++) html += td('pf-day', '', '00');
                html += td('pf-plan', '', '00') + td('pf-fact', '', '') + td('pf-fact pf-ratio', '', '00%') + td('pf-fact pf-sum', '', '00') + td('pf-plan', '', '00');
                html = tagWeek(html, from, wi);
            }
            out += '<tr>' + html + '</tr>';
        }
        return out;
    }

    function bodyHtml(model) {
        if (!model.rows.length) return skeletonBodyHtml(model);
        // Шкала своя у каждой недели: день и сумма недели против остальных артикулов
        var scales = model.weeks.map(function (w, wi) {
            var days = [], sums = [];
            model.rows.forEach(function (r) {
                var b = r.weeks[wi];
                b.facts.forEach(function (n, i) { if (n > 0 && w.dates[i] < model.today) days.push(n); });
                if (b.factSum > 0) sums.push(b.factSum);
            });
            return { day: heatScale(days), sum: heatScale(sums), passed: weekPassed(w, model.today) };
        });
        return model.rows.map(function (row) {
            var html = td('pf-a', '', '')
                + td('pf-b', '', esc(row.name) + '<small class="pf-nm">' + esc(row.nm_id) + '</small>')
                + td('pf-c', '', esc(row.nm_id))
                + td('pf-d', '', '');
            row.weeks.forEach(function (b, wi) {
                var i, from = html.length;
                for (i = 0; i < 7; i++) {
                    var d = b.dates[i];
                    html += td('pf-day', d < model.today && b.facts[i] > 0 ? heatCss(b.facts[i], scales[wi].day) : '', blankInt(b.facts[i]));
                }
                html += td('pf-plan', '', blankInt(b.dailyPlan));
                html += td('pf-fact', '', '');
                html += td('pf-fact pf-ratio', b.ratioPct != null && scales[wi].passed ? heatCss(b.ratioPct / scales[wi].passed, PLAN_SCALE) : '', pctText(b.ratioPct));
                html += td('pf-fact pf-sum', b.factSum > 0 ? heatCss(b.factSum, scales[wi].sum) : '', blankInt(b.factSum));
                html += td('pf-plan', '', blankInt(b.planSales));
                html = tagWeek(html, from, wi);
            });
            return '<tr>' + html + '</tr>';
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
        var cols = '<col class="pf-ca" style="width:34px"><col class="pf-cb" style="width:200px"><col class="pf-cc" style="width:84px"><col class="pf-cd" style="width:12px">';
        model.weeks.forEach(function (wk, wi) {
            var c = ' class="pf-w' + wi + '" style="width:';
            cols += ('<col' + c + '40px">').repeat(7) + '<col' + c + '56px"><col' + c + '20px"><col' + c + '52px"><col' + c + '52px"><col' + c + '60px">';
        });
        return '<div class="pf-scroll"><table class="pf-sheet' + (model.loading || !model.rows.length ? ' is-loading' : '') + (model.rows.length ? '' : ' is-skel') + '" data-wk="' + activeWeek(model) + '"><colgroup>' + cols + '</colgroup>'
            + '<thead>' + headerHtml(model) + '</thead>'
            + '<tbody>' + bodyHtml(model) + '</tbody>'
            + '</table></div>';
    }

    function shellHtml(model) {
        return '<div class="pf-bar">'
            + '<button type="button" class="pf-back" onclick="RnpPlanFact.close()" aria-label="Назад">‹ РНП</button>'
            + '<div class="pf-bar-title" id="rnp-plan-fact-title">' + esc(model.title) + '</div>'
            + '<button type="button" class="pf-close" onclick="RnpPlanFact.close()" aria-label="Закрыть">×</button>'
            + '</div>'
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

    /** ПК: все недели периода стоят рядом, как дни в РНП; открываем на текущей неделе (прошлые слева). */
    var shownKey = '';
    function showWeek(sc, i) {
        if (isPhone()) return;
        var last = sc.querySelector('thead .pf-r1 .pf-w' + i + '.pf-plan:last-child') || [].slice.call(sc.querySelectorAll('thead .pf-r1 .pf-w' + i)).pop();
        if (last) sc.scrollLeft = Math.max(0, last.offsetLeft + last.offsetWidth - sc.clientWidth);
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
            var pg = pageHost.querySelector('.pf-scroll'), html = shellHtml(model), cut = parts(html);
            if (cut) cut.phone = isPhone();
            if (pg && pg.clientWidth && patch(pageHost, cut)) return model; // тот же лист: меняем только строки с новыми цифрами
            var px = pg ? pg.scrollLeft : 0, py = pg ? pg.scrollTop : 0;
            if (cut) draw(pageHost, cut, !!py); else pageHost.innerHTML = html;
            var pc = pageHost.querySelector('.pf-scroll');
            var shown = curMonth + '|' + isPhone(); // activeWeek уже запомнила период
            if (pc && pc.clientWidth && shown !== shownKey) { shownKey = shown; showWeek(pc, activeWeek(model)); }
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
        planDay: planDay, planSalesWeek: planSalesWeek, ratioSku: ratioSku,
        sheetMeta: sheetMeta, applyCatalog: applyCatalog,
        build: build, tableHtml: tableHtml, shellHtml: shellHtml,
        open: open, close: close, setWeek: setWeek,
        FILL_PLAN: FILL_PLAN, FILL_FACT: FILL_FACT, FILL_DARK: FILL_DARK, FILL_TOTAL: FILL_TOTAL,
    };
    root.RnpPlanFact = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
