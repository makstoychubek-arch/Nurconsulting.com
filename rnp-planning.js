/**
 * РНП «Планирование» (вид от 28 декабря 2026, владелец: «красиво и минималистично»). Три вкладки:
 *   «План продаж»: список моделей (мини-график, итоги впереди), внутри модели разделы «Недели / Поставки / Расчёт / Графики / Цвета»;
 *   «Вывод денег»: столбики план и факт, таблица по неделям с итогом каждого месяца;
 *   «План для РНП»: артикул × неделя месяца, число пишется на все 7 дней недели в rnp_plans.
 * Классы вида pn-*, классы ps-* это крючки для нажатий и ввода. Стили: конец nr-mono.css, блок «Планирование».
 */
(function (root) {
    var METRICS = [
        { id: 'planned_orders', label: 'Заказы', unit: 'шт / день', sum: true },
        { id: 'planned_sales', label: 'Продажи', unit: 'шт / день', sum: true },
        { id: 'planned_drr', label: 'ДРР %', unit: '% на каждый день', sum: false },
        { id: 'planned_ad_spend', label: 'Расход РК', unit: 'сом / день', sum: true },
        { id: 'planned_impressions', label: 'Переходы', unit: 'в карточку / день', sum: true },
        { id: 'planned_clicks', label: 'Клики РК', unit: 'шт / день', sum: true },
    ];
    var MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

    var st = null;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    }
    function addDays(ymd, n) {
        var p = String(ymd).split('-').map(Number);
        return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
    }
    function mondayOnOrBefore(ymd) {
        var p = String(ymd).split('-').map(Number);
        var dow = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
        return addDays(ymd, dow === 0 ? -6 : 1 - dow);
    }
    function ddmm(ymd) { var p = ymd.split('-'); return p[2] + '.' + p[1]; }

    function weeksOf(monthKey) {
        var p = monthKey.split('-').map(Number);
        var last = new Date(Date.UTC(p[0], p[1], 0)).toISOString().slice(0, 10);
        var cur = mondayOnOrBefore(monthKey + '-01');
        var weeks = [];
        while (cur <= last && weeks.length < 6) {
            var dates = [];
            for (var i = 0; i < 7; i++) dates.push(addDays(cur, i));
            weeks.push({ n: weeks.length + 1, start: dates[0], end: dates[6], dates: dates });
            cur = addDays(cur, 7);
        }
        return weeks;
    }
    function shiftMonth(key, d) {
        var p = key.split('-').map(Number);
        var dt = new Date(Date.UTC(p[0], p[1] - 1 + d, 1));
        return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0');
    }
    var PCS = { planned_orders: 1, planned_sales: 1, planned_impressions: 1, planned_clicks: 1 };
    function metric() { return METRICS.filter(function (m) { return m.id === st.metric; })[0]; }

    function todayMsk() { return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); } // день WB, а не UTC

    async function loadPlans() {
        var cur = st, weeks = cur.weeks;
        var from = weeks[0].start, to = weeks[weeks.length - 1].end;
        var out = {};
        for (var off = 0; ; off += 1000) {
            var res = await cur.db.from('rnp_plans').select('*').eq('cabinet_id', cur.cab)
                .gte('plan_date', from).lte('plan_date', to).order('id').range(off, off + 999);
            if (res.error) throw res.error;
            (res.data || []).forEach(function (r) {
                (out[r.nm_id] = out[r.nm_id] || {})[r.plan_date] = r;
            });
            if (!res.data || res.data.length < 1000) break;
        }
        cur.plans = out;
    }

    // Значение недели: если на все 7 дней одинаково — оно; пусто — ''; если дни разные — null (покажем «разн.»).
    function weekValue(nm, week) {
        var col = st.metric;
        var vals = week.dates.map(function (d) {
            var r = st.plans[nm] && st.plans[nm][d];
            return r && r[col] != null ? Number(r[col]) : null;
        });
        if (vals.every(function (v) { return v == null; })) return '';
        var first = vals[0];
        return vals.every(function (v) { return v === first; }) && first != null ? first : null;
    }

    // Дни недели с разными значениями (план вносили по дням в РНП): считаем сумму и среднее по заполненным дням.
    function weekStats(nm, week) {
        var col = st.metric, sum = 0, n = 0, per = [];
        week.dates.forEach(function (d) {
            var r = st.plans[nm] && st.plans[nm][d];
            var v = r && r[col] != null ? Number(r[col]) : null;
            if (v != null) { sum += v; n++; }
            per.push(d.slice(8) + '.' + d.slice(5, 7) + ': ' + (v == null ? '—' : v));
        });
        return { sum: sum, n: n, avg: n ? sum / n : 0, per: per.join('; ') };
    }

    /** Штуки в плане показываем целыми, вверх (владелец, 28 декабря 2026); в базе остаётся точное значение. */
    function up(v) { return v > 0 ? Math.max(1, Math.ceil(v - 0.05)) : v; }

    function photo(nm) { var a = artOf(nm); return a && a.photo ? '<img class="pn-ph" src="' + esc(a.photo) + '" alt="" loading="lazy" decoding="async">' : '<i class="pn-ph"></i>'; }
    function artOf(nm) { return st.articles.filter(function (x) { return String(x.nm_id) === String(nm); })[0]; }
    function nfmt(v) { return Math.round(v).toLocaleString('ru'); }
    /** Неделя артикула числом для итогов: у штук и денег сумма за 7 дней, у процентов среднее; null, если плана нет. */
    function weekTotal(nm, w) { var x = weekStats(nm, w), m = metric(); return !x.n ? null : m.sum ? x.sum : x.avg; }
    function cellHtml(a, w) {
        var v = weekValue(a.nm_id, w), m = metric(), mixed = v === null ? weekStats(a.nm_id, w) : null;
        var shown = v === '' || v === null ? '' : String(PCS[m.id] ? up(v) : v);
        var ph = mixed ? '≈ ' + (PCS[m.id] ? up(mixed.avg) : Math.round(mixed.avg * 10) / 10) : '';
        var t = m.sum ? weekTotal(a.nm_id, w) : null;
        return '<td class="rnp-plan-cell' + (w.now ? ' now' : '') + '"><div>' +
            '<input type="text" inputmode="decimal" aria-label="' + esc(a.name) + ', ' + ddmm(w.start) + '" data-nm="' + a.nm_id + '" data-w="' + w.n + '" value="' + esc(shown) + '" placeholder="' + ph + '"' + (mixed ? ' title="По дням: ' + esc(mixed.per) + '"' : '') + '>' +
            '<small>' + (t ? nfmt(PCS[m.id] ? up(t) : t) : '') + '</small>' +
            '<button type="button" data-fill data-nm="' + a.nm_id + '" data-w="' + w.n + '" title="Поставить это значение на все недели месяца" aria-label="На все недели">⇉</button></div></td>';
    }
    /** Итоги недель по списку артикулов: строка группы или всего кабинета. */
    function sumCells(list) {
        var m = metric(), all = 0, n = 0;
        return st.weeks.map(function (w) {
            var t = 0, k = 0; list.forEach(function (a) { var v = weekTotal(a.nm_id, w); if (v != null) { t += v; k++; } });
            var r = !k ? null : m.sum ? t : t / k; if (r != null) { all += r; n++; }
            return '<td' + (w.now ? ' class="now"' : '') + '>' + (r ? sumText(r) : '') + '</td>';
        }).join('') + '<td class="pn-all">' + (n ? sumText(m.sum ? all : all / n) : '') + '</td>';
    }
    function sumText(v) { var m = metric(); return m.sum ? nfmt(PCS[m.id] ? up(v) : v) : (Math.round(v * 10) / 10).toLocaleString('ru') + '%'; }
    function rnpList() { var q = (st.query || '').toLowerCase(); return st.articles.filter(function (a) { return !q || String(a.name).toLowerCase().indexOf(q) >= 0 || String(a.nm_id).indexOf(q) >= 0; }); }
    function rnpBody() {
        var list = rnpList(), cats = [], by = {}, today = todayMsk();
        st.weeks.forEach(function (w) { w.now = w.start <= today && today <= w.end; });
        list.forEach(function (a) { var c = a.cat || ''; if (!by[c]) { by[c] = []; cats.push(c); } by[c].push(a); });
        if (!list.length) return '<tr><td class="pn-none" colspan="' + (st.weeks.length + 2) + '">' + (st.query ? 'Ничего не нашлось.' : 'В кабинете нет артикулов РНП.') + '</td></tr>';
        return '<tr class="pn-sum" data-sum="*"><th>Все артикулы</th>' + sumCells(list) + '</tr>' + cats.map(function (c, i) {
            return (cats.length > 1 ? '<tr class="pn-cat" data-sum="' + i + '"><th>' + esc(c || 'Без группы') + '</th>' + sumCells(by[c]) + '</tr>' : '') + by[c].map(function (a) {
                return '<tr data-art="' + a.nm_id + '"><th title="' + esc(a.name) + '"><span>' + photo(a.nm_id) + '<b>' + esc(a.name) + '</b></span></th>' + st.weeks.map(function (w) { return cellHtml(a, w); }).join('') + '<td class="pn-all">' + artAll(a) + '</td></tr>';
            }).join('');
        }).join('');
    }
    function artAll(a) { var m = metric(), t = 0, n = 0; st.weeks.forEach(function (w) { var v = weekTotal(a.nm_id, w); if (v != null) { t += v; n++; } }); return n && t ? sumText(m.sum ? t : t / n) : ''; }
    function renderRnp() {
        var m = metric(), p = st.monthKey.split('-').map(Number);
        st.host.innerHTML = viewTabs() + '<div class="pn-tools"><div class="pn-seg" role="group" aria-label="Показатель">' + METRICS.map(function (x) {
            return '<button type="button" data-metric="' + x.id + '" aria-pressed="' + (x.id === st.metric) + '">' + x.label + '</button>';
        }).join('') + '</div><span class="pn-mu">' + m.unit + '</span><span class="pn-sp"></span>' +
            '<div class="pn-mon"><button type="button" data-month="-1" aria-label="Предыдущий месяц">‹</button><b>' + MONTHS[p[1] - 1] + ' ' + p[0] + '</b><button type="button" data-month="1" aria-label="Следующий месяц">›</button></div>' +
            '<input class="rnp-plan-search" type="search" placeholder="Найти артикул" value="' + esc(st.query || '') + '"></div>' +
            '<div class="pn-scroll"><table class="pn-t pn-rt"><thead><tr><th>Артикул</th>' + st.weeks.map(function (w) { return '<th>' + ddmm(w.start) + ' – ' + ddmm(w.end) + '</th>'; }).join('') + '<th>' + (m.sum ? 'Всего' : 'Среднее') + '</th></tr></thead><tbody>' + rnpBody() + '</tbody></table></div>';
    }


    // ===== Листы как в Excel (по вашей таблице: лист «Шаблон» и «Приблизительный план вывода денег») =====
    var MSHORT = ['янв.', 'фев.', 'мар.', 'апр.', 'май', 'июн.', 'июл.', 'авг.', 'сен.', 'окт.', 'ноя.', 'дек.'];
    var PAYOUT_LAG = 2; // деньги за продажи недели приходят через 2 недели
    var PARAMS = [
        { k: 'stor', label: 'Тариф хранения, сом/л' }, { k: 'logi', label: 'Тариф логистики, сом' }, { k: 'extra', label: 'Каждый доп. литр, сом' },
        { k: 'dl', label: 'Длина, см' }, { k: 'dw', label: 'Ширина, см' }, { k: 'dh', label: 'Высота, см' },
        { k: 'vol', label: 'Объём, л' }, { k: 'back', label: 'Логистика от клиента, сом' }, { k: 'cogs', label: 'Себестоимость, сом' },
        { k: 'buyout', label: '% выкупа' }, { k: 'comm', label: 'Комиссия, %' }, { k: 'tax', label: 'Налог, %' }, { k: 'spp', label: 'СПП, %' },
    ];
    // колонки недельной таблицы, как в вашем «Шаблоне»: недели идут строками, показатели колонками, цвет заголовка по группе
    var COLS = [
        { k: 'month', label: 'Месяц', g: 'per', w: 58 }, { k: 'wk', label: 'Неделя', g: 'per', w: 54 }, { k: 'period', label: 'Период', g: 'per', w: 112 },
        { k: 'status', label: 'статус', g: 'ord', w: 52 },
        { k: 'orders', label: 'Заказы', g: 'ord', input: 1, heat: 'up' }, { k: 'ordersDay', label: 'В день', g: 'ord', heat: 'up' },
        { k: 'sales', label: 'Продажи', g: 'ord', heat: 'up' }, { k: 'ret', label: 'Возвраты', g: 'ord' },
        { k: 'price', label: 'До СПП', g: 'price', input: 1, heat: 'up' }, { k: 'priceSpp', label: 'После СПП', g: 'price' },
        { k: 'giveNet', label: 'Раздачи, чистыми', g: 'money', input: 1 }, { k: 'giveSum', label: 'Раздачи, сом', g: 'money', input: 1 }, { k: 'drr', label: 'ДРР, %', g: 'money', input: 1 },
        { k: 'mkt', label: 'Маркетинг', g: 'money' }, { k: 'logiU', label: 'Логистика, 1 шт', g: 'money' }, { k: 'logi', label: 'Логистика', g: 'money' },
        { k: 'commR', label: 'Комиссия', g: 'money' }, { k: 'storR', label: 'Хранение', g: 'money' }, { k: 'taxR', label: 'Налог', g: 'money' }, { k: 'cogsU', label: 'Себестоимость, 1 шт', g: 'money' },
        { k: 'profit', label: 'ЧП', g: 'res', heat: 'z', bold: 1 }, { k: 'roi', label: 'ЧП к себестоимости, %', g: 'res', heat: 'z' },
        { k: 'pay', label: 'К перечислению', g: 'res', heat: 'z', bold: 1 }, { k: 'cashPlan', label: 'Касса', g: 'res', heat: 'z' },
        { k: 'stock', label: 'На складах', g: 'stock', heat: 'up' }, { k: 'stockAll', label: 'Всего', g: 'stock' }, { k: 'cumSup', label: 'Завезено', g: 'stock' }, { k: 'sup', label: 'Поставки', g: 'stock' },
        { k: 'fOrders', label: 'Заказы', g: 'fact', heat: 'up' }, { k: 'fSales', label: 'Продажи', g: 'fact', heat: 'up' }, { k: 'fProfit', label: 'ЧП', g: 'fact', heat: 'z' },
        { k: 'fPay', label: 'К перечислению', g: 'fact', heat: 'z' }, { k: 'cashFact', label: 'Касса', g: 'fact', heat: 'z' },
        { k: 'pfOrders', label: 'Заказы к плану, %', g: 'fact' }, { k: 'pfProfit', label: 'ЧП к плану, %', g: 'fact' },
        { k: 'comment', label: 'Комментарий', g: 'fact', input: 1, text: 1, w: 160 },
    ];
    var COLOR_COLS = ['month', 'wk', 'period', 'status', 'orders', 'sales', 'ret', 'sup', 'stock', 'pay', 'profit', 'fOrders', 'fSales', 'fPay', 'fProfit', 'pfOrders', 'pfProfit'];
    function colDef(k) { return COLS.filter(function (c) { return c.k === k; })[0]; }
    var PCT_KEYS = ['drr', 'pfOrders', 'pfProfit', 'roi'], FACT_KEYS = ['fOrders', 'fSales', 'fPay', 'fProfit', 'cashFact'];
    function num(v) { var n = Number(v); return Number.isFinite(n) ? n : 0; }
    function has(v) { return v !== undefined && v !== null && v !== ''; }
    // константы артикула: логистика до клиента = тариф + (объём − 1) × доп. литр;
    // юнит-логистика = от клиента ÷ выкуп − от клиента + до клиента ÷ выкуп; юнит-хранение = тариф × объём
    // объём: длина × ширина × высота ÷ 1000, если габариты заданы; иначе введённый вручную
    function volOf(p) {
        p = p || {};
        var byDims = num(p.dl) * num(p.dw) * num(p.dh) / 1000;
        return byDims > 0 ? Math.round(byDims * 1000) / 1000 : (has(p.vol) ? num(p.vol) : 1);
    }
    // поставки недели = сумма по цветам (таблица «цвет × неделя»); у старых блоков без цветов берётся число недели
    function supOf(b, wk) {
        var tot = 0, any = false;
        (b.colors || []).forEach(function (c) { var v = (c.qty || {})[wk]; if (has(v)) { any = true; tot += num(v); } });
        return any ? tot : num(((b.data || {})[wk] || {}).sup);
    }
    function calcParams(p) {
        p = p || {};
        var buyout = num(p.buyout) / 100, vol = volOf(p), back = num(p.back);
        var toClient = num(p.logi) + (vol - 1) * num(p.extra);
        return { buyout: buyout, comm: num(p.comm) / 100, tax: num(p.tax) / 100, spp: num(p.spp) / 100, cogs: num(p.cogs),
            unitLogi: buyout ? back / buyout - back + toClient / buyout : 0, unitStor: num(p.stor) * vol };
    }
    // весь блок артикула по неделям, как в таблице: заказы недели дают продажи следующей недели (× % выкупа),
    // комиссия и перечисление по цене недели, ЧП по цене прошлой недели, остаток на МП = прошлый − заказы + возвраты + поставки
    function calcBlock(b, weeks, facts) {
        var P = calcParams(b.params), d = b.data || {}, G = [], K = [], I = [], AA = [], out = [], cumPay = 0, cumSup = 0, cumFact = 0, allStock = 0, cumSales = 0;
        facts = facts || {};
        weeks.forEach(function (w, i) {
            var x = d[w.start] || {};
            var g = num(x.orders), k = has(x.price) ? num(x.price) : i > 0 ? K[i - 1] : 0, // цены недели нет, а выкупы прошлых заказов ещё идут: берём прошлую цену
                o = num(x.drr) / 100, sup = supOf(b, w.start), give = num(x.giveSum);
            var gp = i > 0 ? G[i - 1] : 0, gpp = i > 1 ? G[i - 2] : 0, ip = i > 0 ? I[i - 1] : 0, kp = i > 0 ? K[i - 1] : k;
            var sales = gp * P.buyout;
            var ret = 0.5 * (gpp - ip) + 0.5 * (gp - sales);
            var priceSpp = k * (1 - P.spp);
            var mkt = k * sales * o, logi = sales * P.unitLogi, commR = sales * k * P.comm;
            var stock = (i > 0 ? AA[i - 1] : 0) - g + ret + sup;
            var storR = stock * 7 * P.unitStor, taxR = sales * priceSpp * P.tax;
            var pay = k * sales - logi - commR - taxR - mkt - give;
            var profit = kp * sales - logi - commR - P.cogs * sales - taxR - mkt - storR;
            G.push(g); K.push(k); I.push(sales); AA.push(stock);
            cumPay += pay; cumSup += sup; cumSales += sales; allStock = cumSup - cumSales;
            var f = facts[w.start], fAny = !!f;
            if (fAny) cumFact += num(f.pay);
            var base = {
                ordersDay: g / 7, logiU: P.unitLogi, cogsU: P.cogs, roi: P.cogs * sales > 0 ? profit / (P.cogs * sales) * 100 : null, stockAll: allStock, cumSup: cumSup,
                fAny: fAny, fOrders: fAny ? f.orders : null, fSales: fAny ? f.sales : null, fPay: fAny ? f.pay : null, fProfit: fAny ? f.profit : null,
                pfOrders: fAny && g > 0 ? f.orders / g * 100 : null, pfProfit: fAny && profit > 0 ? f.profit / profit * 100 : null,
                cashPlan: cumPay - cumSup * P.cogs, cashFact: fAny ? cumFact - cumSup * P.cogs : null,
            };
            out.push(Object.assign(base, { orders: g, sales: sales, ret: ret, price: k, priceSpp: priceSpp, drr: o * 100, giveSum: give, mkt: mkt, logi: logi, commR: commR, storR: storR, taxR: taxR,
                pay: pay, profit: profit, stock: stock, sup: sup, any: has(x.orders) || has(x.price) || sup > 0 || has(x.giveSum) }));
        });
        var lastIdx = -1; out.forEach(function (c, i) { if (c.any || c.fAny) lastIdx = i; });
        out.forEach(function (c, i) { c.cashShow = i <= lastIdx; });
        return out;
    }
    // факт блока: если у цветов выбраны артикулы, это сумма их фактов (как итог по цветам в «Шаблоне»), иначе факт артикула блока
    function factsOf(b, all) {
        all = all || {};
        var cols = (b.colors || []).filter(function (c) { return c.nm; });
        if (!cols.length) return all[b.nm];
        var out = {}, any = false;
        cols.forEach(function (c) {
            var f = all[c.nm]; if (!f) return;
            Object.keys(f).forEach(function (w) { any = true; var o = out[w] || (out[w] = { orders: 0, sales: 0, pay: 0, profit: 0 }); o.orders += f[w].orders; o.sales += f[w].sales; o.pay += f[w].pay; o.profit += f[w].profit; });
        });
        return any ? out : undefined;
    }
    function colTotal(c, weeks) { var t = 0; weeks.forEach(function (w) { t += num((c.qty || {})[w.start]); }); return t; }
    // свой план заказов цвета на неделю (colors[].ord): доля недели берётся из него, а не из поставок; у всех пусто или нули: null
    function ordShare(cols, ci, wk) {
        var t = cols.reduce(function (n, c) { return n + num((c.ord || {})[wk]); }, 0);
        return t > 0 ? num((cols[ci].ord || {})[wk]) / t : null;
    }
    // «Блок цвета» как в «Шаблоне»: план заказов цвета = заказы блока × доля цвета (его поставки ÷ все поставки),
    // цена, ДРР и константы общие, поставки и остаток свои
    function colorBlock(b, ci, weeks) {
        var cols = b.colors || [], c = cols[ci], tot = cols.map(function (x) { return colTotal(x, weeks); });
        var grand = tot.reduce(function (a, x) { return a + x; }, 0), share = grand ? tot[ci] / grand : 1 / Math.max(1, cols.length), data = {};
        weeks.forEach(function (w) {
            var x = (b.data || {})[w.start] || {}, d = {};
            if (has(x.orders)) d.orders = num(x.orders) * (ordShare(cols, ci, w.start) ?? share);
            if (has(x.price)) d.price = x.price;
            if (has(x.drr)) d.drr = x.drr;
            if (has(x.giveSum)) d.giveSum = num(x.giveSum) * share;
            data[w.start] = d;
        });
        return { id: b.id + '#' + ci, nm: c.nm, params: b.params, data: data, colors: [{ name: c.name, qty: c.qty }], share: share };
    }
    function sheetWeeks(startYmd, count) {
        var out = [], cur = mondayOnOrBefore(startYmd);
        for (var i = 0; i < count; i++) { out.push({ start: cur, end: addDays(cur, 6), month: Number(cur.slice(5, 7)) - 1, year: Number(cur.slice(0, 4)) }); cur = addDays(cur, 7); }
        return out;
    }
    // «Приблизительный план вывода денег»: перечисление и ЧП недели = продажи недели на 2 недели раньше,
    // маркетинг (внутренний + раздачи) и поставки берутся за ту же неделю
    function moneyPlan(blocks, weeks, lag, factsByNm) {
        lag = lag === undefined ? PAYOUT_LAG : lag; factsByNm = factsByNm || {};
        var calcs = blocks.map(function (b) { return calcBlock(b, weeks, factsOf(b, factsByNm)); });
        return weeks.map(function (w, i) {
            var t = { pay: 0, profit: 0, mkt: 0, sup: 0, any: false, fpay: 0, fprofit: 0, fany: false };
            calcs.forEach(function (c) {
                var cur = c[i], src = i - lag >= 0 ? c[i - lag] : null;
                if (src) { t.pay += src.pay; t.profit += src.profit; if (src.any) t.any = true; if (src.fAny) { t.fany = true; t.fpay += src.fPay; t.fprofit += src.fProfit; } }
                t.mkt += cur.mkt + cur.giveSum; t.sup += cur.sup; if (cur.any) t.any = true;
            });
            return t;
        });
    }
    function sumPlan(rows) {
        return rows.reduce(function (a, r) { a.pay += r.pay; a.profit += r.profit; a.mkt += r.mkt; a.sup += r.sup; a.fpay += r.fpay || 0; a.fprofit += r.fprofit || 0; return a; }, { pay: 0, profit: 0, mkt: 0, sup: 0, fpay: 0, fprofit: 0 });
    }

    function newBlock(id) { return { id: id, nm: '', params: {}, data: {}, synced: {}, colors: [{ name: '', nm: '', qty: {} }] }; }
    function normBlock(b) { b.params = b.params || {}; b.data = b.data || {}; b.synced = b.synced || {}; if (!Array.isArray(b.colors) || !b.colors.length) b.colors = [{ name: '', nm: '', qty: {} }]; return b; }
    function sheetKey() { return 'nr_plansheet_' + (st && st.cab); }
    function loadSheet() {
        var sh = null;
        try { sh = JSON.parse(localStorage.getItem(sheetKey()) || 'null'); } catch (e) { sh = null; }
        if (!sh || !Array.isArray(sh.blocks) || !sh.blocks.length) sh = { blocks: [newBlock('b1')] };
        if (!sh.start) sh.start = mondayOnOrBefore(new Date().toISOString().slice(0, 8) + '01');
        sh.blocks.forEach(normBlock);
        sh.count = 52;
        return sh;
    }
    var saveTimer = null, saveState = 'saved';
    function setSaveState(v) {
        saveState = v; if (st) st.touched = true;
        var el = st && st.host && st.host.querySelector('.ps-save');
        if (el) { el.hidden = false; el.textContent = saveText(v); el.setAttribute('data-s', v); }
    }
    // Метка «есть несохранённое» живёт в памяти браузера: F5, закрытие или смена кабинета в эти 0,7 с правку не теряют.
    function dirtyKey(cab) { return 'nr_plansheet_dirty_' + cab; }
    function dirtyAt(cab) { try { return Number(localStorage.getItem(dirtyKey(cab))) || 0; } catch (e) { return 0; } }
    // сразу в память браузера (экран не ждёт), в базу уходит через долю секунды одним запросом
    function saveSheet(own) {
        var cur = own || st;
        try {
            localStorage.setItem('nr_plansheet_' + cur.cab, JSON.stringify({ blocks: cur.sheet.blocks, start: cur.sheet.start }));
            localStorage.setItem(dirtyKey(cur.cab), String(Math.max(Date.now(), dirtyAt(cur.cab) + 1)));
        } catch (e) { /* без памяти */ }
        if (cur !== st) { flushSheet(cur); return; }
        setSaveState('saving');
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () { flushSheet(); }, 700);
    }
    async function flushSheet(own) {
        var cur = own || st;
        if (cur === st) { clearTimeout(saveTimer); saveTimer = null; }
        if (!cur || !cur.sheet || !cur.db) return;
        var mark = dirtyAt(cur.cab), res;
        try { res = await cur.db.from('rnp_plan_sheet').upsert({ cabinet_id: cur.cab, data: { blocks: cur.sheet.blocks }, start_week: cur.sheet.start, updated_at: new Date().toISOString() }, { onConflict: 'cabinet_id' }); } catch (e) { res = { error: e }; }
        if (res && res.error) { if (root.console) console.warn('[planning] sheet save', res.error.message); if (st === cur) { setSaveState('error'); clearTimeout(saveTimer); saveTimer = setTimeout(function () { flushSheet(); }, 5000); } return; }
        if (dirtyAt(cur.cab) === mark) { try { localStorage.removeItem(dirtyKey(cur.cab)); } catch (e) { /* без памяти */ } }
        if (st === cur && !saveTimer) setSaveState('saved');
    }
    // уходим со страницы или меняем кабинет: всё, что ждало таймера, отправляем сейчас от имени прежнего кабинета
    function flushAll() { if (!st || !st.sheet) return; if (syncTimer) flushSync(); if (saveTimer) flushSheet(); }
    // с сервера: показываем то, что в памяти браузера, и тихо подменяем свежим из базы (если не печатают)
    async function pullSheet() {
        var cur = st; if (!cur || !cur.db) return;
        var res = await cur.db.from('rnp_plan_sheet').select('data,start_week,updated_at').eq('cabinet_id', cur.cab).maybeSingle();
        if (st !== cur || (res && res.error)) return;
        var row = res && res.data;
        if (row && row.data && Array.isArray(row.data.blocks) && row.data.blocks.length) {
            if (saveTimer) return; // свои правки ещё не ушли, они главнее
            var mine = dirtyAt(cur.cab);
            if (mine && !(Date.parse(row.updated_at) > mine)) { flushSheet(); return; } // правка прошлого захода не дошла до базы: досылаем
            if (mine) { try { localStorage.removeItem(dirtyKey(cur.cab)); } catch (e) { /* без памяти */ } }
            cur.sheet.blocks = row.data.blocks.map(normBlock); if (row.start_week) cur.sheet.start = row.start_week;
            try { localStorage.setItem(sheetKey(), JSON.stringify({ blocks: cur.sheet.blocks, start: cur.sheet.start })); } catch (e) { /* без памяти */ }
            var ac = document.activeElement, typing = !!(ac && ac.matches && ac.matches('.ps-in, .ps-pin, .ps-cn'));
            if (!typing && cur.view !== 'rnp') keepScroll(render);
        } else if (cur.sheet.blocks.some(function (b) { return b.nm || Object.keys(b.data || {}).length; })) {
            flushSheet(); // в базе пусто, а в этом браузере уже есть планы: переносим
        }
    }
    function fnum(v, any) { return any ? Math.round(v).toLocaleString('ru') : ''; }
    function fval(v, any, k) { if (!any || v === null || v === undefined || !Number.isFinite(v)) return ''; return PCT_KEYS.indexOf(k) >= 0 ? (Math.round(v * 10) / 10).toLocaleString('ru') : Math.round(v).toLocaleString('ru'); }
    // Красим только цифры (как в «Аналитике»): зелёный хорошо, красный плохо
    function tone(k, c) {
        var v = c[k];
        if (v === null || v === undefined || !Number.isFinite(v) || !cellAny(c, k)) return '';
        if (k === 'pfOrders' || k === 'pfProfit') return v >= 100 ? 'pos' : v < 80 ? 'neg' : '';
        if (k === 'profit' || k === 'fProfit') return v < 0 ? 'neg' : '';
        if (k === 'cashPlan' || k === 'cashFact' || k === 'pay' || k === 'fPay') return v < 0 ? 'neg' : '';
        if (k === 'stock') return v <= 0 ? 'neg' : '';
        return '';
    }
    function cellAny(c, k) { return FACT_KEYS.indexOf(k) >= 0 || k.indexOf('pf') === 0 ? c.fAny : (k === 'cashPlan' ? c.cashShow : c.any); }

    // после обновления страницы остаёмся на том же листе
    function savedView() { try { var v = localStorage.getItem('nr_plan_view'); return v === 'money' || v === 'rnp' ? v : 'sales'; } catch (e) { return 'sales'; } }
    var VIEWS = [['sales', 'План продаж'], ['money', 'Вывод денег'], ['rnp', 'План для РНП']];
    function startMonths() { // с какого месяца считается план: год назад и год вперёд
        var cur = addDays(st.sheet.start, 6).slice(0, 7), now = todayMsk().slice(0, 7), out = '', seen = {};
        for (var i = -12; i <= 6; i++) { var k = shiftMonth(now, i); seen[k] = 1; out += opt(k); }
        function opt(k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + MONTHS[Number(k.slice(5)) - 1] + ' ' + k.slice(0, 4) + '</option>'; }
        return seen[cur] ? out : opt(cur) + out;
    }
    function saveText(v) { return v === 'saving' ? 'Сохраняю…' : v === 'error' ? 'Не сохранилось, повторю' : 'Сохранено'; }
    function viewTabs() {
        var sheet = st.view !== 'rnp';
        return '<div class="pn-bar"><div class="pn-seg pn-views" role="tablist">' + VIEWS.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (st.view === x[0]) + '" data-view="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
            (sheet ? '<span class="pn-sp"></span><span class="ps-save" data-s="' + saveState + '"' + (st.touched ? '' : ' hidden') + '>' + saveText(saveState) + '</span><label class="pn-from">с <select class="ps-start" title="С какого месяца считается план">' + startMonths() + '</select></label>' +
                (st.view === 'money' ? '<button type="button" class="pn-btn" data-ps-xlsx>Excel</button>' : '') + '<button type="button" class="pn-btn pn-q" data-help aria-expanded="' + !!st.help + '" title="Как это считается">?</button>' : '') + '</div>';
    }
    function note(t) { return '<p class="ps-note"' + (st.help ? '' : ' hidden') + '>' + t + '</p>'; }
    function monthSpans(weeks) {
        var out = [], last = null;
        weeks.forEach(function (w) {
            var key = w.year + '-' + w.month;
            if (last && last.key === key) last.n++; else { last = { key: key, n: 1, label: MSHORT[w.month] }; out.push(last); }
        });
        return out;
    }
    function isoWeek(ymd) {
        var p = ymd.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2])), day = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + 4 - day);
        var y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        return Math.ceil(((d - y0) / 86400000 + 1) / 7);
    }
    // цвет по величине внутри колонки: много зелёное, мало красное (общая шкала NrHeat); z: середина это ноль, inv: меньше значит лучше
    function heatRanges(calc, cols) {
        var out = {};
        if (root.NrHeat) cols.forEach(function (c) { if (c.heat) out[c.k] = root.NrHeat.scale(calc.filter(function (x) { return cellAny(x, c.k) && (c.heat === 'z' || x[c.k] > 0); }).map(function (x) { return x[c.k]; }), c.heat === 'z'); });
        return out;
    }
    function heatOf(col, c, heat) { var k = col.k; return col.heat && heat[k] && cellAny(c, k) && (col.heat === 'z' || c[k] > 0) ? hue(root.NrHeat.tone(c[k], heat[k], col.heat === 'inv')) : ''; }
    function hue(t) { return t ? '--hc:var(' + (t > 0 ? '--green' : '--red') + ');--hv:' + Math.abs(t).toFixed(2) : ''; }
    function paintCell(el, col, c, heat) { var k = col.k, h = heatOf(col, c, heat); el.textContent = fval(c[k], cellAny(c, k), k); el.setAttribute('data-t', tone(k, c)); el.toggleAttribute('data-hc', !!h); el.style.cssText = h; }
    var SUM_KEYS = ['orders', 'sales', 'ret', 'giveNet', 'giveSum', 'mkt', 'logi', 'commR', 'storR', 'taxR', 'profit', 'pay', 'sup', 'fOrders', 'fSales', 'fProfit', 'fPay'], AVG_KEYS = ['ordersDay', 'price', 'priceSpp', 'drr', 'roi'];
    function totalOf(calc, k) {
        var vals = calc.filter(function (c) { return cellAny(c, k) && Number.isFinite(c[k]); }).map(function (c) { return c[k]; });
        if (!vals.length) return '';
        if (SUM_KEYS.indexOf(k) >= 0) return fval(vals.reduce(function (a, x) { return a + x; }, 0), true, k);
        if (AVG_KEYS.indexOf(k) >= 0) return fval(vals.reduce(function (a, x) { return a + x; }, 0) / vals.length, true, k);
        return '';
    }
    // недельная таблица: недели строками, показатели колонками. ci = индекс цвета (для таблицы цвета), иначе основной блок
    var HEADS = { per: '', ord: 'Заказы и продажи', price: 'Цена', money: 'Расходы', res: 'Результат', stock: 'Остатки', fact: 'Факт' };
    function weeklyHtml(b, weeks, calc, keys, ci) {
        var isColor = ci !== undefined && ci !== null, attr = isColor ? 'data-ccalc' : 'data-calc', pre = isColor ? b.id + '|' + ci + '|' : b.id + '|';
        var hide = isColor ? [] : hiddenGroups(), today = todayMsk();
        var cols = keys.map(colDef).filter(function (c) { return c.k !== 'month' && c.k !== 'wk' && c.k !== 'status' && hide.indexOf(c.g) < 0; }), heat = heatRanges(calc, cols);
        var gr = '', run = null; cols.forEach(function (c, i) { if (run && run.g === c.g) run.n++; else { if (run) gr += '<th colspan="' + run.n + '">' + HEADS[run.g] + '</th>'; run = { g: c.g, n: 1 }; } c = i; }); if (run) gr += '<th colspan="' + run.n + '">' + HEADS[run.g] + '</th>';
        var first = function (i) { return i > 0 && cols[i - 1].g !== cols[i].g ? ' g' : ''; };
        var head = '<tr class="pn-gr">' + gr + '</tr><tr class="pn-hd">' + cols.map(function (c, j) { return '<th class="' + first(j) + '">' + (c.k === 'period' ? 'Неделя' : c.label) + '</th>'; }).join('') + '</tr>' +
            '<tr class="pn-sum"><th>Итого</th>' + cols.slice(1).map(function (c, j) { return '<td class="' + first(j + 1) + '" data-tot="' + pre + c.k + '">' + totalOf(calc, c.k) + '</td>'; }).join('') + '</tr>';
        var body = weeks.map(function (w, i) {
            var c = calc[i], now = w.start <= today && today <= w.end;
            return (i === 0 || weeks[i - 1].month !== w.month ? '<tr class="pn-mo"><th>' + MONTHS[w.month] + '</th><td colspan="' + (cols.length - 1) + '"></td></tr>' : '') +
                '<tr class="' + (now ? 'now' : w.end < today ? 'past' : '') + '">' + cols.map(function (col, j) {
                    var k = col.k, cls = (first(j) + (col.bold ? ' b' : '')).trim();
                    if (k === 'period') return '<th>' + ddmm(w.start) + ' – ' + ddmm(w.end) + '</th>';
                    if (col.input && !isColor) {
                        var v = ((b.data || {})[w.start] || {})[k];
                        return '<td class="pn-in ' + cls + '"><input class="ps-in' + (col.text ? ' pn-txt' : '') + '" type="text"' + (col.text ? '' : ' inputmode="decimal"') + ' aria-label="' + col.label + ', ' + ddmm(w.start) + '" data-b="' + b.id + '" data-w="' + w.start + '" data-k="' + k + '" value="' + esc(has(v) ? v : '') + '"></td>';
                    }
                    if (k === 'comment') return '<td></td>';
                    var h = heatOf(col, c, heat);
                    return '<td class="' + cls + '" ' + attr + '="' + pre + i + '|' + k + '" data-t="' + tone(k, c) + '"' + (h ? ' data-hc style="' + h + '"' : '') + '>' + fval(c[k], cellAny(c, k), k) + '</td>';
                }).join('') + '</tr>';
        }).join('');
        return '<div class="pn-scroll pn-wk"><table class="pn-t pn-wt"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
    }
    // обновление на месте: текст, цвет чисел и итоги, фокус не сбивается
    function paintWeekly(host, attr, pre, calc, keys) {
        var heat = heatRanges(calc, keys.map(colDef));
        host.querySelectorAll('[' + attr + '^="' + pre + '"]').forEach(function (el) {
            var p = el.getAttribute(attr).split('|'), c = calc[Number(p[p.length - 2])], col = colDef(p[p.length - 1]);
            if (c && col) paintCell(el, col, c, heat);
        });
        host.querySelectorAll('[data-tot^="' + pre + '"]').forEach(function (el) { el.textContent = totalOf(calc, el.getAttribute('data-tot').split('|').pop()); });
    }
    // таблица «цвет × неделя» (поставки): недели колонками, сверху итог
    function suppliesHtml(b, weeks) {
        var cols = b.colors || [], tot = cols.map(function (c) { return colTotal(c, weeks); }), grand = tot.reduce(function (a, x) { return a + x; }, 0), today = todayMsk();
        var wk = function (f) { return weeks.map(function (w, i) { return f(w, (i === 0 || weeks[i - 1].month !== w.month ? 'g' : '') + (w.start <= today && today <= w.end ? ' now' : ''), i); }).join(''); };
        var head = '<tr class="pn-gr"><th colspan="3"></th>' + monthSpans(weeks).map(function (m) { return '<th colspan="' + m.n + '">' + m.label + '</th>'; }).join('') + '</tr>' +
            '<tr class="pn-hd"><th>Цвет</th><th>Всего</th><th>Доля</th>' + wk(function (w, c) { return '<th class="' + c + '" title="' + ddmm(w.start) + ' – ' + ddmm(w.end) + '">' + ddmm(w.start) + '</th>'; }) + '</tr>' +
            '<tr class="pn-sum"><th>Итого</th><td data-ctotq="' + b.id + '|all">' + nfmt(grand) + '</td><td></td>' + wk(function (w, c, i) {
                var t = 0; cols.forEach(function (x) { t += num((x.qty || {})[w.start]); });
                return '<td class="' + c + '" data-suptot="' + b.id + '|' + i + '">' + (t ? nfmt(t) : '') + '</td>';
            }) + '</tr>';
        var rows = cols.map(function (c, ci) {
            return '<tr><th><span>' + photo(c.nm) + '<input class="ps-cn" type="text" data-b="' + b.id + '" data-ci="' + ci + '" placeholder="Название цвета" value="' + esc(c.name || '') + '"></span></th>' +
                '<td class="b" data-ctotq="' + b.id + '|' + ci + '">' + nfmt(tot[ci]) + '</td><td data-ctotp="' + b.id + '|' + ci + '">' + (grand ? Math.round(tot[ci] / grand * 100) : 0) + '%</td>' + wk(function (w, cl) {
                    var v = (c.qty || {})[w.start];
                    return '<td class="pn-in ' + cl + '"><input class="ps-in" type="text" inputmode="decimal" aria-label="Поставка ' + esc(c.name || '') + ', ' + ddmm(w.start) + '" data-b="' + b.id + '" data-ci="' + ci + '" data-w="' + w.start + '" data-k="qty" value="' + esc(has(v) ? v : '') + '"></td>';
                }) + '</tr>';
        }).join('');
        return '<div class="pn-scroll"><table class="pn-t pn-st"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div>' + (cols.length < 12 ? '<button type="button" class="pn-btn" data-ps-color="' + b.id + '">Добавить цвет</button>' : '');
    }
    // из чего считается план: вводимые числа двумя списками, рядом то, что посчиталось
    var PSETS = [['Деньги', ['cogs', 'buyout', 'comm', 'tax', 'spp']], ['Доставка и хранение', ['logi', 'extra', 'back', 'stor']], ['Габариты', ['dl', 'dw', 'dh', 'vol']]];
    function paramsHtml(b) {
        var Pc = calcParams(b.params), pr = b.params || {}, weeks = sheetWeeks(st.sheet.start, st.sheet.count);
        var line = function (k) {
            var p = PARAMS.filter(function (x) { return x.k === k; })[0], v = pr[k];
            return '<label><span>' + p.label + '</span><input class="ps-pin" type="text" inputmode="decimal" data-b="' + b.id + '" data-p="' + k + '" value="' + esc(has(v) ? v : '') + '" placeholder="' + (k === 'vol' && num(pr.dl) * num(pr.dw) * num(pr.dh) > 0 ? volOf(pr) : '') + '"></label>';
        };
        var out = function (id, label, val) { return '<div><span>' + label + '</span><b data-pcalc="' + b.id + '|' + id + '">' + val + '</b></div>'; };
        var toClient = num(pr.logi) + (volOf(pr) - 1) * num(pr.extra), invest = Pc.cogs * weeks.reduce(function (a, w) { return a + supOf(b, w.start); }, 0);
        return '<div class="pn-par">' + PSETS.map(function (g) { return '<section><h4>' + g[0] + '</h4>' + g[1].map(line).join('') + '</section>'; }).join('') +
            '<section class="pn-res"><h4>Получилось</h4>' + out('vol', 'Объём, л', volOf(pr)) + out('toClient', 'Логистика до клиента', fnum(toClient, true)) + out('unitLogi', 'Логистика на 1 выкуп', fnum(Pc.unitLogi, true)) +
            out('unitStor', 'Хранение в день', (Math.round(Pc.unitStor * 1000) / 1000).toLocaleString('ru')) + out('invest', 'Вложения в товар', fnum(invest, true)) + '</section></div>';
    }
    function kfmt(v) { var a = Math.abs(v); return a >= 1e6 ? (Math.round(v / 1e5) / 10).toLocaleString('ru') + ' млн' : a >= 1e4 ? nfmt(v / 1e3) + ' тыс' : nfmt(v); }
    /** Столбики по неделям: план серым, факт поверх чёрным. rows: [{p, f, w}]; рисуем html-блоками, ширина любая. */
    function barsHtml(title, rows, unit) {
        var last = -1, today = todayMsk(); rows.forEach(function (r, i) { if (r.any ? r.p || r.f : false) last = i; });
        rows = rows.slice(0, last + 1);
        if (!rows.length) return '<section class="pn-ch"><h4>' + title + '</h4><p class="pn-mu">Плана пока нет.</p></section>';
        var mx = rows.reduce(function (a, r) { return Math.max(a, Math.abs(r.p || 0), r.f || 0); }, 0) || 1;
        var bar = function (t, v) { return '<' + t + (v < 0 ? ' class="neg"' : '') + ' style="height:' + (Math.abs(v || 0) / mx * 100).toFixed(1) + '%"></' + t + '>'; };
        return '<section class="pn-ch"><h4>' + title + ' <span>до ' + kfmt(mx) + ' ' + unit + ' в неделю</span></h4><div class="pn-bars">' + rows.map(function (r, i) {
            var now = r.w.start <= today && today <= r.w.end, nx = rows[i + 1], m = (i === 0 || rows[i - 1].w.month !== r.w.month) && (!nx || nx.w.month === r.w.month);
            var t = ddmm(r.w.start) + ' – ' + ddmm(r.w.end) + '\nПлан: ' + nfmt(r.p || 0) + (r.f ? '\nФакт: ' + nfmt(r.f) : '');
            return '<div class="' + (now ? 'now' : '') + '" title="' + t + '">' + bar('i', r.p) + (r.f ? bar('u', r.f) : '') + (m ? '<em>' + MSHORT[r.w.month] + '</em>' : '') + '</div>';
        }).join('') + '</div></section>';
    }
    var LEG = '<div class="pn-leg"><span><i></i>План</span><span><u></u>Факт</span></div>';
    function chartsHtml(calc, weeks) {
        var row = function (p, f) { return calc.map(function (c, i) { return { w: weeks[i], any: c.any || c.fAny, p: c[p], f: c.fAny ? c[f] : 0 }; }); };
        return '<div class="pn-chs">' + barsHtml('Заказы', row('orders', 'fOrders'), 'шт') + barsHtml('Продажи', row('sales', 'fSales'), 'шт') + barsHtml('К перечислению', row('pay', 'fPay'), 'сом') + barsHtml('Чистая прибыль', row('profit', 'fProfit'), 'сом') + '</div>' + LEG;
    }
    // скрыть или показать группы колонок недельной таблицы (как группировка столбцов в Excel), выбор запоминается
    var GROUPS = [['ord', 'Заказы и продажи'], ['price', 'Цена'], ['money', 'Расходы'], ['res', 'Результат'], ['stock', 'Остатки'], ['fact', 'Факт']];
    function hiddenGroups() { try { return JSON.parse(localStorage.getItem('nr_plan_hide') || '["stock"]'); } catch (e) { return ['stock']; } }
    function groupBar() {
        var h = hiddenGroups();
        return '<div class="pn-seg pn-cols" role="group" aria-label="Колонки">' + GROUPS.map(function (g) { return '<button type="button" data-ps-gt="' + g[0] + '" aria-pressed="' + (h.indexOf(g[0]) < 0) + '">' + g[1] + '</button>'; }).join('') + '</div>';
    }
    // Модель в списке: мини-график заказов по неделям и итоги впереди. Внутренности рисуются только у открытой (22 модели целиком это 97 тысяч узлов)
    function ahead(b, weeks) {
        var c = calcBlock(b, weeks), now = todayMsk(), t = { orders: 0, sales: 0, pay: 0, profit: 0, w: [] };
        c.forEach(function (x, i) { if (weeks[i].end < now) return; t.w.push(x.orders); if (weeks[i].start <= now) return; t.orders += x.orders; t.sales += x.sales; t.pay += x.pay; t.profit += x.profit; });
        return t;
    }
    function spark(w) {
        var last = -1; w.forEach(function (v, i) { if (v > 0) last = i; }); w = w.slice(0, Math.max(last + 1, 1)).slice(0, 30);
        var mx = Math.max.apply(null, w.concat([1]));
        return '<svg class="pn-sk" viewBox="0 0 120 22" aria-hidden="true">' + w.map(function (v, i) { var h = v > 0 ? Math.max(1.5, v / mx * 22) : 0; return '<rect x="' + i * 4 + '" y="' + (22 - h).toFixed(1) + '" width="2.6" height="' + h.toFixed(1) + '" rx=".8"/>'; }).join('') + '</svg>';
    }
    function blockName(b) { var a = artOf(b.nm); return b.title || (a && a.name) || 'Новый план'; }
    function firstNm(b) { return b.nm || ((b.colors || []).filter(function (c) { return c.nm; })[0] || {}).nm; }
    function isOpen(b) { var o = st.openB || {}; return b.id in o ? o[b.id] : !b.title; }
    function cells(t) { return ['orders', 'sales', 'pay', 'profit'].map(function (k) { return '<span data-l="' + { orders: 'Заказов', sales: 'Продаж', pay: 'К перечислению', profit: 'ЧП' }[k] + '"' + (k === 'profit' && t[k] < 0 ? ' data-t="neg"' : '') + '>' + nfmt(t[k]) + '</span>'; }).join(''); }
    function rowHtml(b, weeks, op) {
        var t = ahead(b, weeks), n = (b.colors || []).filter(function (c) { return c.name || c.nm; }).length;
        return '<button type="button" class="pn-row" data-ps-open="' + b.id + '" aria-expanded="' + !!op + '"><span class="pn-nm">' + photo(firstNm(b)) + '<b>' + esc(blockName(b)) + '</b>' + (n > 1 ? '<small>' + n + ' цв.</small>' : '') + '</span>' + spark(t.w) + cells(t) + '<i aria-hidden="true"></i></button>';
    }
    var SECS = [['weeks', 'Недели'], ['sup', 'Поставки'], ['par', 'Расчёт'], ['charts', 'Графики'], ['colors', 'Цвета']];
    function secNow() { var v; try { v = localStorage.getItem('nr_plan_sec'); } catch (e) { /* без памяти */ } return SECS.some(function (x) { return x[0] === v; }) ? v : 'weeks'; }
    function secHtml(b, weeks, sec) {
        if (sec === 'sup') return suppliesHtml(b, weeks);
        if (sec === 'par') return paramsHtml(b);
        if (sec === 'colors') return '<div class="pn-csl">' + (b.colors || []).map(function (c, ci) { return colorSectionHtml(b, ci, weeks); }).join('') + '</div>';
        var calc = calcBlock(b, weeks, factsOf(b, st.facts));
        if (sec === 'charts') return '<div data-charts="' + b.id + '">' + chartsHtml(calc, weeks) + '</div>';
        return weeklyHtml(b, weeks, calc, COLS.map(function (c) { return c.k; }));
    }
    function blockHtml(b, weeks) {
        var op = isOpen(b); if (!op) return '<section class="pn-blk" data-blk="' + b.id + '">' + rowHtml(b, weeks) + '</section>';
        var sec = secNow();
        var opts = '<option value="">Выберите артикул</option>' + st.articles.map(function (a) { return '<option value="' + a.nm_id + '"' + (String(a.nm_id) === String(b.nm) ? ' selected' : '') + '>' + esc(a.name) + ' · ' + a.nm_id + '</option>'; }).join('');
        return '<section class="pn-blk open" data-blk="' + b.id + '">' + rowHtml(b, weeks, true) + '<div class="pn-in-b"><div class="pn-tools"><div class="pn-seg" role="tablist">' + SECS.map(function (x) { return '<button type="button" role="tab" data-ps-sec="' + x[0] + '" aria-selected="' + (x[0] === sec) + '">' + x[1] + '</button>'; }).join('') + '</div>' + (sec === 'weeks' ? groupBar() : '') + '<span class="pn-sp"></span>' + (sec === 'par' ? '<span class="ps-wbn" data-wbn="' + b.id + '"></span>' : '') + (sec === 'par' || !b.nm ? '<select class="ps-art" data-ps-art="' + b.id + '" aria-label="Артикул для расчёта">' + opts + '</select>' : '') + (sec === 'par' ? '<button type="button" class="pn-btn" data-ps-wb="' + b.id + '"' + (b.nm ? '' : ' disabled') + ' title="Габариты, тарифы, комиссия, выкуп и СПП с WB">Обновить с WB</button>' : '') +
            (st.sheet.blocks.length > 1 ? '<button type="button" class="pn-btn pn-del" data-ps-del="' + b.id + '" aria-label="Убрать модель из плана" title="Убрать модель из плана">×</button>' : '') + '</div>' + secHtml(b, weeks, sec) + '</div></section>';
    }
    /** Открыли модель: прокручиваем её недели к текущей, прошлое остаётся выше */
    function toNow(box) { [].forEach.call((box || st.host).querySelectorAll('.pn-wk'), function (s) { var n = s.querySelector('tr.now'), h = s.querySelector('thead'); if (!n || !h) return; var p = n.previousElementSibling; s.scrollTop = Math.max(0, n.offsetTop - h.offsetHeight - (p ? p.offsetHeight : 0)); }); }
    function redraw(b) { var sec = st.host.querySelector('[data-blk="' + b.id + '"]'); if (!sec) return; var t = document.createElement('div'); t.innerHTML = blockHtml(b, weekCtx().weeks); var n = t.firstChild; sec.replaceWith(n); toNow(n); }
    function weekCtx() {
        var sh = st.sheet, weeks = sheetWeeks(sh.start, sh.count), seen = {};
        var mi = -1, last = '';
        weeks.forEach(function (w) { var k = w.year + '-' + w.month; w.first = !seen[k]; seen[k] = 1; if (k !== last) { mi++; last = k; } w.alt = mi % 2 === 1; });
        return { weeks: weeks };
    }
    function artOptions(sel) {
        return '<option value="">Артикул цвета (для факта)</option>' + st.articles.map(function (a) { return '<option value="' + a.nm_id + '"' + (String(a.nm_id) === String(sel) ? ' selected' : '') + '>' + esc(a.name) + ' · ' + a.nm_id + '</option>'; }).join('');
    }
    function colorSectionHtml(b, ci, weeks) {
        var c = b.colors[ci], key = b.id + '|' + ci, open = !!(st.open && st.open[key]), cb = colorBlock(b, ci, weeks);
        return '<div class="pn-cs" data-cs="' + key + '"><div><button type="button" data-ps-ctoggle="' + key + '" aria-expanded="' + open + '"><i aria-hidden="true"></i>' + photo(c.nm) + '<b>' + esc(c.name || ('Цвет ' + (ci + 1))) + '</b><span>' + Math.round(cb.share * 100) + '% заказов</span></button>' +
            '<select class="ps-cart" data-ps-cart="' + key + '" aria-label="Артикул цвета">' + artOptions(c.nm) + '</select></div>' + (open ? weeklyHtml(b, weeks, calcBlock(cb, weeks, (st.facts || {})[cb.nm]), COLOR_COLS, ci) : '') + '</div>';
    }
    function renderSales() {
        var weeks = weekCtx().weeks, t = { orders: 0, sales: 0, pay: 0, profit: 0, w: [] }, many = st.sheet.blocks.length > 1;
        if (many) st.sheet.blocks.forEach(function (b) { var x = ahead(b, weeks); ['orders', 'sales', 'pay', 'profit'].forEach(function (k) { t[k] += x[k]; }); x.w.forEach(function (v, i) { t.w[i] = (t.w[i] || 0) + v; }); });
        st.host.innerHTML = viewTabs() + note('Строка это модель, суммы считаются по неделям впереди. Внутри вводите заказы, цену, ДРР, раздачи и поставки: продажи, расходы, перечисление и прибыль посчитаются сами. План заказов и продаж сам уходит в РНП, поровну на 7 дней недели.') +
            '<div class="pn-list"><div class="pn-row pn-lh"><span>Модель</span><span>Заказы по неделям</span><span>Заказов</span><span>Продаж</span><span>К перечислению</span><span>ЧП</span><i></i></div>' +
            (many ? '<div class="pn-row pn-lt"><span class="pn-nm"><b>Всего впереди</b></span>' + spark(t.w) + cells(t) + '<i></i></div>' : '') +
            st.sheet.blocks.map(function (b) { return blockHtml(b, weeks); }).join('') + '</div><button type="button" class="pn-btn" data-ps-add>Добавить модель</button>';
        toNow();
    }
    // Факт недель из РНП (заказы, продажи, к перечислению, ЧП по финотчёту): подтягивается сам, в фоне
    var factsTimer = null;
    function loadFacts() {
        clearTimeout(factsTimer);
        factsTimer = setTimeout(async function () {
            var cur = st; if (!cur || !cur.factsFn || !cur.sheet) return;
            var nms = []; cur.sheet.blocks.forEach(function (b) { nms.push(b.nm); (b.colors || []).forEach(function (c) { nms.push(c.nm); }); }); nms = nms.filter(function (v, i) { return v && nms.indexOf(v) === i; });
            if (!nms.length) { cur.facts = {}; return; }
            var weeks = sheetWeeks(cur.sheet.start, cur.sheet.count), today = todayMsk();
            var to = weeks[weeks.length - 1].end < today ? weeks[weeks.length - 1].end : today;
            if (weeks[0].start > to) { cur.facts = {}; return; }
            try { cur.facts = await cur.factsFn(nms, weeks[0].start, to); } catch (e) { if (root.console) console.warn('[planning] facts', e && e.message); return; }
            if (st !== cur) return;
            if (cur.view === 'money') keepScroll(renderMoney);
            else if (cur.view === 'sales') cur.sheet.blocks.forEach(function (b) { refreshCalc(b); });
        }, 200);
    }
    // выгрузка «Плана вывода денег» в Excel: те же колонки, что на экране
    function exportMoney() {
        if (!root.NrXlsx) return;
        var sh = st.sheet, weeks = sheetWeeks(sh.start, sh.count), plan = moneyPlan(sh.blocks, weeks, undefined, st.facts);
        var rows = [['Приблизительный план вывода денег'], ['Месяц', 'Неделя с', 'План к перечислению, сом', 'План ЧП, сом', 'Затраты на маркетинг, сом', 'Поставки, шт', 'Факт к перечислению, сом', 'Факт ЧП, сом']];
        weeks.forEach(function (w, i) {
            var t = plan[i], r = function (v, a) { return a ? Math.round(v) : ''; };
            rows.push([MSHORT[w.month], w.start.split('-').reverse().join('.'), r(t.pay, t.any), r(t.profit, t.any), r(t.mkt, t.any), r(t.sup, t.any), r(t.fpay, t.fany), r(t.fprofit, t.fany)]);
        });
        var tot = sumPlan(plan);
        rows.push(['Итого', '', Math.round(tot.pay), Math.round(tot.profit), Math.round(tot.mkt), Math.round(tot.sup), Math.round(tot.fpay), Math.round(tot.fprofit)]);
        root.NrXlsx.download(rows, 'plan-vyvoda-deneg.xlsx');
    }
    function renderMoney() {
        var sh = st.sheet, weeks = sheetWeeks(sh.start, sh.count), plan = moneyPlan(sh.blocks, weeks, undefined, st.facts), tot = sumPlan(plan), today = todayMsk(), H = root.NrHeat, sc = {};
        plan.forEach(function (t) { t.fany = t.fany && !!(t.fpay || t.fprofit); }); // финотчёта за неделю ещё нет: пусто, а не ноль
        ['pay', 'profit'].forEach(function (k) { if (H) sc[k] = H.scale(plan.filter(function (t) { return t.any; }).map(function (t) { return t[k]; }), true); });
        var tint = function (k, v) { var h = H && sc[k] ? hue(H.tone(v, sc[k])) : ''; return h ? ' data-hc style="' + h + '"' : ''; };
        var fact = function (f, p, any) { return '<td data-t="' + (!any || !(p > 0) ? '' : f >= p ? 'pos' : f < p * 0.8 ? 'neg' : '') + '">' + fnum(f, any) + '</td>'; };
        var z = function (v, any) { return v ? fnum(v, any) : ''; };
        var line = function (t, any, fany, heat) {
            return '<td class="b"' + (heat && any ? tint('pay', t.pay) : '') + '>' + z(t.pay, any) + '</td><td' + (heat && any ? tint('profit', t.profit) : '') + '>' + z(t.profit, any) + '</td><td>' + z(t.mkt, any) + '</td><td>' + z(t.sup, any) + '</td>' + fact(t.fpay, t.pay, fany).replace('<td', '<td class="g"') + fact(t.fprofit, t.profit, fany);
        };
        var last = -1; plan.forEach(function (t, i) { if (t.any || t.fany) last = i; });
        var months = []; plan.slice(0, last + 1).forEach(function (t, i) { var w = weeks[i], k = w.year + '-' + w.month, m = months[months.length - 1]; if (!m || m.k !== k) months.push(m = { k: k, w: w, l: [] }); m.l.push(i); });
        var body = months.map(function (m) {
            var s = sumPlan(m.l.map(function (i) { return plan[i]; }));
            return '<tr class="pn-mo"><th>' + MONTHS[m.w.month] + '</th>' + line(s, true, m.l.some(function (i) { return plan[i].fany; })) + '</tr>' + m.l.map(function (i) {
                var w = weeks[i], t = plan[i];
                return '<tr class="' + (w.start <= today && today <= w.end ? 'now' : w.end < today ? 'past' : '') + '"><th>' + ddmm(w.start) + ' – ' + ddmm(w.end) + '</th>' + line(t, t.any, t.fany, true) + '</tr>';
            }).join('');
        }).join('');
        st.host.innerHTML = viewTabs() + note('Считается из «Плана продаж». Деньги и прибыль приходят через ' + PAYOUT_LAG + ' недели после продаж, маркетинг и поставки стоят в своей неделе. Факт из РНП (финотчёт WB) с тем же сдвигом. Вводить здесь ничего не нужно.') +
            (last < 0 ? '<p class="pn-none">Плана пока нет. Внесите заказы и цену в «Плане продаж», и здесь появятся недели.</p>' :
                barsHtml('К выводу по неделям', plan.map(function (t, i) { return { w: weeks[i], any: t.any || t.fany, p: t.any ? t.pay : 0, f: t.fany ? t.fpay : 0 }; }), 'сом') + LEG +
                '<div class="pn-scroll pn-mw"><table class="pn-t pn-mt"><thead><tr class="pn-hd"><th>Неделя</th><th>К выводу</th><th>ЧП</th><th>Маркетинг</th><th>Поставки, шт</th><th class="g">К выводу, факт</th><th>ЧП, факт</th></tr>' +
                '<tr class="pn-sum"><th>Всего</th>' + line(tot, true, plan.some(function (t) { return t.fany; })) + '</tr></thead><tbody>' + body + '</tbody></table></div>');
    }
    // пересчёт блока на месте после ввода: фокус и прокрутка не сбиваются
    function refreshCalc(b) {
        var cx = weekCtx(), weeks = cx.weeks, calc = calcBlock(b, weeks, factsOf(b, st.facts)), keys = COLS.map(function (c) { return c.k; });
        var tots = (b.colors || []).map(function (c) { return colTotal(c, weeks); }), grand = tots.reduce(function (a, x) { return a + x; }, 0);
        st.host.querySelectorAll('[data-ctotq^="' + b.id + '|"]').forEach(function (el) {
            var i = el.getAttribute('data-ctotq').split('|')[1];
            el.textContent = nfmt(i === 'all' ? grand : tots[Number(i)] || 0);
        });
        st.host.querySelectorAll('[data-ctotp^="' + b.id + '|"]').forEach(function (el) {
            var i = Number(el.getAttribute('data-ctotp').split('|')[1]);
            el.textContent = (grand ? Math.round((tots[i] || 0) / grand * 100) : 0) + '%';
        });
        st.host.querySelectorAll('[data-suptot^="' + b.id + '|"]').forEach(function (el) {
            var i = Number(el.getAttribute('data-suptot').split('|')[1]), t = 0;
            (b.colors || []).forEach(function (c) { t += num((c.qty || {})[weeks[i].start]); });
            el.textContent = t ? nfmt(t) : '';
        });
        // константы артикула, посчитанные по формулам
        var Pc = calcParams(b.params), pr = b.params || {}, toClient = num(pr.logi) + (volOf(pr) - 1) * num(pr.extra);
        var pc = { vol: volOf(pr), toClient: fnum(toClient, true), unitLogi: fnum(Pc.unitLogi, true), unitStor: (Math.round(Pc.unitStor * 1000) / 1000).toLocaleString('ru'), invest: fnum(Pc.cogs * weeks.reduce(function (a, w) { return a + supOf(b, w.start); }, 0), true) };
        st.host.querySelectorAll('[data-pcalc^="' + b.id + '|"]').forEach(function (el) { var k = el.getAttribute('data-pcalc').split('|')[1]; if (k in pc) el.textContent = pc[k]; });
        paintWeekly(st.host, 'data-calc', b.id + '|', calc, keys);
        var ch = st.host.querySelector('[data-charts="' + b.id + '"]'); if (ch) ch.innerHTML = chartsHtml(calc, weeks);
        var rw = st.host.querySelector('[data-blk="' + b.id + '"] > .pn-row'); if (rw) rw.outerHTML = rowHtml(b, weeks, isOpen(b));
        var cc = {};
        st.host.querySelectorAll('[data-ccalc^="' + b.id + '|"]').forEach(function (el) {
            var ci = Number(el.getAttribute('data-ccalc').split('|')[1]);
            if (!cc[ci]) { var cb = colorBlock(b, ci, weeks); cc[ci] = calcBlock(cb, weeks, (st.facts || {})[cb.nm]); paintWeekly(st.host, 'data-ccalc', b.id + '|' + ci + '|', cc[ci], COLOR_COLS); }
        });
    }
    // План заказов и продаж из листа ложится в РНП: неделя ÷ 7 на каждый день (rnp_plans.planned_orders / planned_sales).
    // Недели, которые были из листа и опустели, обнуляются; ручные планы «Плана для РНП» не трогаем.
    var syncQueue = {}, syncTimer = null;
    function queueSync(b) {
        syncQueue[b.id] = b;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(flushSync, 700);
    }
    function dayVal(v) { return Math.round(v / 7 * 1e6) / 1e6; }
    // кому уходит план в РНП: если у цветов выбраны артикулы, то каждому цвету его доля, иначе общий артикул блока
    function syncTargets(b, weeks) {
        var cols = b.colors || [], t = [];
        if (cols.some(function (c) { return c.nm; })) {
            cols.forEach(function (c, ci) { if (c.nm) { var cb = colorBlock(b, ci, weeks); t.push({ obj: c, nm: c.nm, calc: calcBlock(cb, weeks), data: cb.data }); } });
        } else if (b.nm) t.push({ obj: b, nm: b.nm, calc: calcBlock(b, weeks), data: b.data || {} });
        return t;
    }
    async function sendPlans(cur, rows) { try { return await cur.db.from('rnp_plans').upsert(rows, { onConflict: 'cabinet_id,nm_id,plan_date' }); } catch (e) { return { error: e }; } }
    async function flushSync() {
        clearTimeout(syncTimer); syncTimer = null;
        var cur = st, q = syncQueue; syncQueue = {};
        if (!cur || !cur.db || !cur.sheet) return;
        var weeks = sheetWeeks(cur.sheet.start, cur.sheet.count), now = new Date().toISOString(), rows = [], changed = false;
        var push = function (nm, wk, o, s) { weekDaysOf(wk).forEach(function (d) { rows.push({ cabinet_id: cur.cab, nm_id: Number(nm), plan_date: d, planned_orders: o, planned_sales: s, updated_at: now }); }); };
        Object.keys(q).forEach(function (id) {
            var b = q[id], targets = syncTargets(b, weeks);
            [b].concat(b.colors || []).forEach(function (o) {
                o.synced = o.synced || {};
                var tg = targets.filter(function (t) { return t.obj === o; })[0];
                // артикул сменился или цвет/блок больше не получатель: снимаем план, который раньше положили
                if (Object.keys(o.synced).length && (!tg || String(o.snm) !== String(tg.nm))) {
                    Object.keys(o.synced).forEach(function (wk) { if (o.snm) push(o.snm, wk, null, null); });
                    o.synced = {}; o.snm = null; changed = true;
                }
                if (!tg) return;
                weeks.forEach(function (w, i) {
                    var c = tg.calc[i], hasO = has((tg.data[w.start] || {}).orders);
                    if (c.any && hasO) { push(tg.nm, w.start, dayVal(c.orders), dayVal(c.sales)); if (!o.synced[w.start]) { o.synced[w.start] = 1; changed = true; } o.snm = tg.nm; }
                    else if (o.synced[w.start]) { push(tg.nm, w.start, null, null); delete o.synced[w.start]; changed = true; }
                });
            });
        });
        if (!rows.length) return;
        var res = await sendPlans(cur, rows);
        if (res && res.error) {
            if (root.console) console.warn('[planning] sync to RNP', res.error.message);
            // Кабинет уже другой: его очередь не трогаем, повторяем ровно эти строки прежнего кабинета
            if (st !== cur) { setTimeout(function () { sendPlans(cur, rows); }, 5000); return; }
            Object.keys(q).forEach(function (id) { if (!syncQueue[id]) syncQueue[id] = q[id]; }); clearTimeout(syncTimer); syncTimer = setTimeout(flushSync, 5000); return;
        }
        if (changed) saveSheet(cur);
        if (cur.onSaved) cur.onSaved();
    }
    function weekDaysOf(ymd) { var o = []; for (var i = 0; i < 7; i++) o.push(addDays(ymd, i)); return o; }
    function findBlock(id) { return st.sheet.blocks.filter(function (x) { return x.id === id; })[0]; }
    function parseVal(t) {
        var raw = String(t.value).trim().replace(/\s/g, '').replace(',', '.'), v = raw === '' ? '' : Number(raw);
        if (raw !== '' && !Number.isFinite(v)) { t.classList.add('is-err'); return null; }
        t.classList.remove('is-err'); return v;
    }
    // «Подтянуть с WB»: габариты и предмет из карточки, тарифы логистики и хранения WB, комиссия предмета,
    // % выкупа и СПП по факту за 30 дней. Обычный выбор артикула заполняет только пустые поля, кнопка обновляет все эти поля.
    var WB_PARAMS = ['dl', 'dw', 'dh', 'logi', 'extra', 'stor', 'comm', 'buyout', 'spp'];
    async function wbFn(name, body) {
        try { var r = await st.db.functions.invoke(name, { body: body || {} }); return r && r.data && r.data.ok ? r.data : null; } catch (e) { return null; }
    }
    async function autofill(b, force) {
        var cur = st; if (!cur || !cur.db || !b.nm) return;
        var note = function (t) { var el = cur.host && cur.host.querySelector('[data-wbn="' + b.id + '"]'); if (el) el.textContent = t; };
        note('Тянем данные WB…');
        var nm = Number(b.nm), got = [], from = new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10);
        var fill = function (k, v) {
            var n = Number(v); if (!Number.isFinite(n) || n <= 0) return;
            if (force || !has(b.params[k])) { b.params[k] = Math.round(n * 100) / 100; got.push(k); }
        };
        try {
            var a = ((await cur.db.from('rnp_articles').select('dim_l_cm,dim_w_cm,dim_h_cm,subject_name').eq('cabinet_id', cur.cab).eq('nm_id', nm).limit(1)).data || [])[0];
            if (a) { fill('dl', a.dim_l_cm); fill('dw', a.dim_w_cm); fill('dh', a.dim_h_cm); }
            var tr = await wbFn('wb-tariffs');
            if (tr) { fill('logi', tr.delivery_base); fill('extra', tr.delivery_liter); fill('stor', tr.storage_liter); }
            if (a && a.subject_name) {
                var cm = await wbFn('wb-commission', { subjects: [a.subject_name] });
                var it = cm && cm.items && cm.items[String(a.subject_name).trim().toLowerCase()];
                if (it) fill('comm', it.fbo || it.fbs);
            }
            var rows = (await cur.db.from('rnp_daily_data').select('buyout_pct,spp_pct,orders_count').eq('cabinet_id', cur.cab).eq('nm_id', nm).gte('date', from)).data || [];
            var bo = rows.filter(function (r) { return num(r.orders_count) >= 3 && num(r.buyout_pct) > 0; }), sp = rows.filter(function (r) { return num(r.spp_pct) > 0; });
            if (bo.length) fill('buyout', bo.reduce(function (x, r) { return x + num(r.buyout_pct); }, 0) / bo.length);
            if (sp.length) fill('spp', sp.reduce(function (x, r) { return x + num(r.spp_pct); }, 0) / sp.length);
        } catch (e) { if (root.console) console.warn('[planning] autofill', e && e.message); }
        if (st !== cur) return;
        if (got.length) {
            saveSheet();
            got.forEach(function (k) { var i = cur.host.querySelector('.ps-pin[data-b="' + b.id + '"][data-p="' + k + '"]'); if (i) i.value = b.params[k]; });
            var vi = cur.host.querySelector('.ps-pin[data-b="' + b.id + '"][data-p="vol"]');
            if (vi) vi.placeholder = num(b.params.dl) * num(b.params.dw) * num(b.params.dh) > 0 ? volOf(b.params) + ' (по габаритам)' : '';
            refreshCalc(b); queueSync(b);
        }
        note(got.length ? 'Подтянуто с WB: ' + got.length + ' из ' + WB_PARAMS.length + ' полей' : 'С WB ничего нового');
    }

    // как в Excel: Enter и стрелки вверх/вниз ходят по ячейкам, а вставка из Excel (табличный текст) раскладывается по неделям и строкам
    function cellInput(tr, idx) { var td = tr && tr.children[idx]; return td && td.querySelector ? td.querySelector('.ps-in') : null; }
    function moveCell(t, dir) {
        var td = t.closest('td'), tr = td && td.parentElement; if (!tr) return false;
        var idx = Array.prototype.indexOf.call(tr.children, td), row = dir > 0 ? tr.nextElementSibling : tr.previousElementSibling;
        while (row) { var n = cellInput(row, idx); if (n) { n.focus(); n.select(); return true; } row = dir > 0 ? row.nextElementSibling : row.previousElementSibling; }
        return false;
    }
    function onCellKey(e) {
        var t = e.target; if (!t.classList || !t.classList.contains('ps-in')) return;
        if (e.key === 'Enter' || e.key === 'ArrowDown') { if (moveCell(t, e.shiftKey && e.key === 'Enter' ? -1 : 1)) e.preventDefault(); }
        else if (e.key === 'ArrowUp') { if (moveCell(t, -1)) e.preventDefault(); }
    }
    function onCellPaste(e) {
        var t = e.target; if (!t.classList || !t.classList.contains('ps-in')) return;
        var txt = (e.clipboardData && e.clipboardData.getData('text')) || '';
        if (txt.indexOf('\t') < 0 && txt.indexOf('\n') < 0) return;
        e.preventDefault();
        var lines = txt.replace(/\r/g, '').split('\n'); if (lines.length && lines[lines.length - 1] === '') lines.pop();
        var td = t.closest('td'), tr = td.parentElement, idx = Array.prototype.indexOf.call(tr.children, td), row = tr;
        lines.forEach(function (ln) {
            while (row && !cellInput(row, idx)) row = row.nextElementSibling;
            if (!row) return;
            ln.split('\t').forEach(function (v, c) {
                var inp = cellInput(row, idx + c); if (!inp) return;
                inp.value = v.trim().replace(/\s/g, '').replace(',', '.');
                inp.dispatchEvent(new Event('change', { bubbles: true }));
            });
            row = row.nextElementSibling;
        });
    }

    function onSheetEvent(e) {
        var t = e.target;
        if (e.type === 'change' && t.classList && t.classList.contains('ps-in')) {
            var b = findBlock(t.dataset.b); if (!b) return true;
            if (t.dataset.k === 'comment') { b.data = b.data || {}; var cw = (b.data[t.dataset.w] = b.data[t.dataset.w] || {}); if (t.value.trim()) cw.comment = t.value.trim(); else delete cw.comment; saveSheet(); return true; }
            var v = parseVal(t); if (v === null) return true;
            if (t.dataset.k === 'qty') {
                var col = (b.colors || [])[Number(t.dataset.ci)]; if (!col) return true;
                col.qty = col.qty || {};
                if (v === '') delete col.qty[t.dataset.w]; else col.qty[t.dataset.w] = v;
            } else {
                b.data = b.data || {}; var wk = (b.data[t.dataset.w] = b.data[t.dataset.w] || {});
                if (v === '') delete wk[t.dataset.k]; else wk[t.dataset.k] = v;
            }
            saveSheet(); refreshCalc(b); queueSync(b); return true;
        }
        if (e.type === 'change' && t.classList && t.classList.contains('ps-start')) {
            if (/^\d{4}-\d{2}$/.test(t.value)) { st.sheet.start = mondayOnOrBefore(t.value + '-01'); saveSheet(); st.sheet.blocks.forEach(queueSync); render(); loadFacts(); }
            return true;
        }
        if (e.type === 'change' && t.classList && t.classList.contains('ps-cn')) {
            var cb = findBlock(t.dataset.b), cc = cb && (cb.colors || [])[Number(t.dataset.ci)]; if (cc) { cc.name = t.value.trim(); saveSheet(); } return true;
        }
        if (e.type === 'change' && t.classList && t.classList.contains('ps-pin')) {
            var pb = findBlock(t.dataset.b); if (!pb) return true;
            var pv = parseVal(t); if (pv === null) return true;
            pb.params = pb.params || {};
            if (pv === '') delete pb.params[t.dataset.p]; else pb.params[t.dataset.p] = pv;
            saveSheet(); refreshCalc(pb); queueSync(pb);
            if (['dl', 'dw', 'dh'].indexOf(t.dataset.p) >= 0) { var vi = st.host.querySelector('.ps-pin[data-b="' + pb.id + '"][data-p="vol"]'); if (vi) vi.placeholder = num(pb.params.dl) * num(pb.params.dw) * num(pb.params.dh) > 0 ? volOf(pb.params) + ' (по габаритам)' : ''; }
            return true;
        }
        if (e.type === 'change' && t.matches && t.matches('.ps-cart')) {
            var cp = t.dataset.psCart.split('|'), cbk = findBlock(cp[0]), cc2 = cbk && cbk.colors[Number(cp[1])];
            if (cc2) {
                cc2.nm = t.value;
                if (t.value && !cc2.name) { var art = st.articles.filter(function (a) { return String(a.nm_id) === String(t.value); })[0]; if (art) { cc2.name = art.name; var ni = st.host.querySelector('.ps-cn[data-b="' + cbk.id + '"][data-ci="' + cp[1] + '"]'); if (ni) ni.value = cc2.name; } }
                saveSheet(); queueSync(cbk); loadFacts();
                var cxy = weekCtx(), bx = st.host.querySelector('[data-cs="' + t.dataset.psCart + '"]');
                if (bx) { var tm2 = document.createElement('div'); tm2.innerHTML = colorSectionHtml(cbk, Number(cp[1]), cxy.weeks); bx.replaceWith(tm2.firstChild); }
            }
            return true;
        }
        if (e.type === 'change' && t.matches && t.matches('.ps-art')) {
            var bb = findBlock(t.dataset.psArt); if (bb) { bb.nm = t.value; saveSheet(); queueSync(bb); var wbb = st.host.querySelector('[data-ps-wb="' + bb.id + '"]'); if (wbb) wbb.disabled = !bb.nm; loadFacts(); if (bb.nm) autofill(bb, false); } return true;
        }
        if (e.type !== 'click') return false;
        var btn = t.closest && t.closest('button'); if (!btn) return false;
        if (btn.dataset.view) { st.view = btn.dataset.view; try { localStorage.setItem('nr_plan_view', st.view); } catch (e) { /* без памяти */ } render(); if (st.view !== 'rnp') loadFacts(); if (st.view === 'rnp') loadPlans().then(function () { if (st && st.view === 'rnp') patchCells(); }).catch(function () { /* без планов */ }); return true; }
        if (btn.dataset.psCtoggle) {
            var kp = btn.dataset.psCtoggle.split('|'), tb = findBlock(kp[0]);
            if (tb && tb.colors[Number(kp[1])]) {
                st.open = st.open || {}; st.open[btn.dataset.psCtoggle] = !st.open[btn.dataset.psCtoggle];
                var cxx = weekCtx(), box = st.host.querySelector('[data-cs="' + btn.dataset.psCtoggle + '"]');
                if (box) { var tmp = document.createElement('div'); tmp.innerHTML = colorSectionHtml(tb, Number(kp[1]), cxx.weeks); box.replaceWith(tmp.firstChild); }
            }
            return true;
        }
        if (btn.dataset.psOpen) { var ob = findBlock(btn.dataset.psOpen); if (ob) { st.openB = st.openB || {}; st.openB[ob.id] = !isOpen(ob); redraw(ob); } return true; }
        if (btn.dataset.psSec) {
            try { localStorage.setItem('nr_plan_sec', btn.dataset.psSec); } catch (e) { /* без памяти */ }
            st.sheet.blocks.filter(isOpen).forEach(redraw); return true;
        }
        if (btn.dataset.psGt) {
            var hg = hiddenGroups(), gi = hg.indexOf(btn.dataset.psGt);
            if (gi >= 0) hg.splice(gi, 1); else hg.push(btn.dataset.psGt);
            try { localStorage.setItem('nr_plan_hide', JSON.stringify(hg)); } catch (e) { /* без памяти */ }
            st.sheet.blocks.filter(isOpen).forEach(redraw); return true;
        }
        if (btn.hasAttribute('data-ps-xlsx')) { exportMoney(); return true; }
        if (btn.dataset.psColor) { var ab = findBlock(btn.dataset.psColor); if (ab && ab.colors.length < 12) { ab.colors.push({ name: '', nm: '', qty: {} }); saveSheet(); redraw(ab); } return true; }
        if (btn.dataset.psWb) { var wb = findBlock(btn.dataset.psWb); if (wb && wb.nm) autofill(wb, true); return true; }
        if (btn.hasAttribute('data-ps-add')) { var nb = newBlock('b' + Date.now().toString(36)); st.sheet.blocks.push(nb); (st.openB = st.openB || {})[nb.id] = true; try { localStorage.setItem('nr_plan_sec', 'par'); } catch (e) { /* без памяти */ } saveSheet(); renderSales(); var ns = st.host.querySelector('[data-blk="' + nb.id + '"]'); if (ns) ns.scrollIntoView({ block: 'nearest' }); return true; }
        if (btn.dataset.psDel) {
            var del = findBlock(btn.dataset.psDel);
            if (del && del.title && !btn._ok) { askDel(btn); return true; } // план модели удаляется по второму нажатию
            if (del) queueSync(Object.assign({}, del, { nm: '', colors: (del.colors || []).map(function (c) { return Object.assign({}, c, { nm: '' }); }) }));
            st.sheet.blocks = st.sheet.blocks.filter(function (x) { return x.id !== btn.dataset.psDel; }); saveSheet(); keepScroll(renderSales); return true;
        }
        return false;
    }
    function askDel(btn) { btn._ok = true; btn.textContent = 'Убрать?'; btn.classList.add('ask'); setTimeout(function () { btn._ok = false; if (btn.isConnected) { btn.textContent = '×'; btn.classList.remove('ask'); } }, 3000); }
    function keepScroll(fn) {
        var q = '.pn-scroll', at = [].map.call(st.host.querySelectorAll(q), function (e) { return [e.scrollLeft, e.scrollTop]; });
        fn(); [].forEach.call(st.host.querySelectorAll(q), function (e, i) { if (at[i]) { e.scrollLeft = at[i][0]; e.scrollTop = at[i][1]; } });
    }
    function render() {
        if (st.view === 'rnp') { renderRnp(); return; }
        if (!st.sheet) st.sheet = loadSheet();
        if (st.view === 'money') renderMoney(); else renderSales();
    }

    /** Свежие планы подставляем по клеткам: ту, где человек сейчас набирает, не трогаем, курсор остаётся. */
    function patchCells() {
        Array.prototype.forEach.call(st.host.querySelectorAll('.rnp-plan-cell input'), function (i) {
            if (i === document.activeElement) return;
            var a = st.articles.filter(function (x) { return String(x.nm_id) === i.dataset.nm; })[0], w = st.weeks[Number(i.dataset.w) - 1];
            if (a && w) i.closest('td').outerHTML = cellHtml(a, w);
        });
        // итоги строки, группы и кабинета: на месте, без перерисовки
        var list = rnpList(), cats = []; list.forEach(function (a) { if (cats.indexOf(a.cat || '') < 0) cats.push(a.cat || ''); });
        st.host.querySelectorAll('tr[data-art]').forEach(function (r) { r.lastElementChild.textContent = artAll(artOf(r.dataset.art)); });
        st.host.querySelectorAll('tr[data-sum]').forEach(function (r) {
            var l = r.dataset.sum === '*' ? list : list.filter(function (a) { return (a.cat || '') === cats[Number(r.dataset.sum)]; });
            while (r.children.length > 1) r.lastElementChild.remove(); r.insertAdjacentHTML('beforeend', sumCells(l));
        });
    }

    async function saveWeek(nm, week, raw, silent) {
        var col = st.metric;
        var t = String(raw == null ? '' : raw).replace(/\s/g, '').replace(',', '.');
        var val = t === '' ? null : Number(t);
        if (t !== '' && !Number.isFinite(val)) return false;
        var now = new Date().toISOString();
        var rows = week.dates.map(function (d) {
            var o = { cabinet_id: st.cab, nm_id: Number(nm), plan_date: d, updated_at: now };
            o[col] = val;
            return o;
        });
        var res = await st.db.from('rnp_plans').upsert(rows, { onConflict: 'cabinet_id,nm_id,plan_date' });
        if (res.error) { if (root.console) console.warn('[planning] save', res.error.message); return false; }
        week.dates.forEach(function (d) {
            var r = ((st.plans[nm] = st.plans[nm] || {})[d] = st.plans[nm][d] || { nm_id: Number(nm), plan_date: d });
            r[col] = val;
        });
        if (!silent && st.onSaved) st.onSaved();
        return true;
    }

    function onEvent(e) {
        var t = e.target;
        if (!st || onSheetEvent(e)) return;
        if (e.type === 'change' && t.matches('.rnp-plan-cell input')) {
            var w = st.weeks[Number(t.dataset.w) - 1];
            saveWeek(t.dataset.nm, w, t.value).then(function (ok) {
                t.classList.toggle('is-err', !ok);
                if (ok && st) patchCells();
            });
            return;
        }
        if (e.type === 'input' && t.matches('.rnp-plan-search')) { st.query = t.value; st.host.querySelector('.pn-rt tbody').innerHTML = rnpBody(); return; }
        if (e.type !== 'click') return;
        var b = t.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-help')) { st.help = !st.help; b.setAttribute('aria-expanded', String(st.help)); var nt = st.host.querySelector('.ps-note'); if (nt) nt.hidden = !st.help; return; }
        if (b.dataset.metric) { st.metric = b.dataset.metric; render(); return; }
        if (b.dataset.month) {
            st.monthKey = shiftMonth(st.monthKey, Number(b.dataset.month));
            st.weeks = weeksOf(st.monthKey);
            render(); var mk = st.monthKey; loadPlans().then(function () { if (st && st.monthKey === mk && st.view === 'rnp') patchCells(); }).catch(function () { /* останется то, что есть */ });
            return;
        }
        if (b.hasAttribute('data-fill')) {
            var inp = b.parentNode.querySelector('input');
            var val = inp.value;
            var nm = b.dataset.nm;
            Promise.all(st.weeks.map(function (wk) { return saveWeek(nm, wk, val, true); })).then(function () {
                if (st.onSaved) st.onSaved();
                render();
            });
        }
    }

    var EV = ['click', 'change', 'input'];
    /** Ушли со страницы или сменили кабинет: последнюю правку дописываем в прежний кабинет, нажатия снимаем. */
    function detach() {
        if (!st) return; var ph = st.pageHost;
        flushAll();
        EV.forEach(function (t) { ph.removeEventListener(t, onEvent); }); ph.removeEventListener('keydown', onCellKey); ph.removeEventListener('paste', onCellPaste);
        st = null; return ph;
    }
    /** Кабинет сменили: лист прежнего кабинета убираем с экрана. */
    function drop() { var ph = detach(); if (ph) ph.innerHTML = ''; }

    function open(opts) {
        var ph = opts.host; if (!ph) return;
        var was = st && st.cab === opts.cabinetId ? { openB: st.openB, open: st.open } : {}; // тот же кабинет открыли ещё раз: раскрытые модели остаются
        detach();
        ph.innerHTML = '<div class="pn-page" aria-label="Планирование"></div>';
        var key = String(opts.monthKey || '').slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(key)) key = todayMsk().slice(0, 7);
        saveState = 'saved';
        st = { factsFn: opts.facts || null, facts: {}, db: opts.db, cab: opts.cabinetId, articles: opts.articles || [], monthKey: key, weeks: weeksOf(key), metric: 'planned_orders', plans: {}, query: '', host: ph.firstChild, pageHost: ph, view: savedView(), onSaved: opts.onSaved };
        st.openB = was.openB; st.open = was.open;
        EV.forEach(function (t) { ph.addEventListener(t, onEvent); }); ph.addEventListener('keydown', onCellKey); ph.addEventListener('paste', onCellPaste);
        render();
        pullSheet().then(loadFacts).catch(function () { /* останется память браузера */ }); loadFacts();
        loadPlans().then(function () { if (st && st.view === 'rnp') patchCells(); }).catch(function () { /* планы РНП подгрузятся при открытии вкладки */ });
    }

    root.NrPlanning = { open: open, drop: drop, weeksOf: weeksOf, calcBlock: calcBlock, calcParams: calcParams, colorBlock: colorBlock, sheetWeeks: sheetWeeks, moneyPlan: moneyPlan, sumPlan: sumPlan };
})(typeof window !== 'undefined' ? window : globalThis);
