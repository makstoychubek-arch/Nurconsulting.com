/**
 * РНП «Планирование»: все планы в одном окне, по неделям.
 * Строка — артикул, колонка — неделя месяца (пн–вс), вкладки — показатель (заказы, продажи, ДРР, расход РК…).
 * Число в ячейке записывается на все 7 дней недели в rnp_plans, и РНП показывает его в строках плана этих дней.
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

    function cellHtml(a, w) {
        var v = weekValue(a.nm_id, w);
        var m = metric();
        var shown = v === '' ? '' : (v === null ? '' : String(PCS[m.id] ? up(v) : v));
        var mixed = v === null ? weekStats(a.nm_id, w) : null;
        var ph = v === null ? 'ср. ' + (PCS[m.id] ? up(mixed.avg) : Math.round(mixed.avg * 10) / 10) : '—';
        var tot = m.sum && typeof v === 'number' && v > 0
            ? '<span class="rnp-plan-sum" title="Итого за неделю">Σ ' + (PCS[m.id] ? up(v * 7) : Math.round(v * 7)).toLocaleString('ru') + '</span>'
            : (m.sum && mixed ? '<span class="rnp-plan-sum" title="По дням: ' + esc(mixed.per) + '">Σ ' + (PCS[m.id] ? up(mixed.sum) : Math.round(mixed.sum)).toLocaleString('ru') + ' · по дням</span>' : '');
        return '<td class="rnp-plan-cell' + (v === null ? ' is-mixed' : '') + '"><div class="rnp-plan-cellbox">' +
            '<input type="text" inputmode="decimal" data-nm="' + a.nm_id + '" data-w="' + w.n + '" value="' + esc(shown) + '" placeholder="' + ph + '">' +
            '<button type="button" class="rnp-plan-fill" data-fill data-nm="' + a.nm_id + '" data-w="' + w.n + '" title="Поставить это значение на все недели месяца">⇉</button></div>' + tot + '</td>';
    }

    function renderRnp() {
        var host = st.host;
        var m = metric();
        var q = (st.query || '').toLowerCase();
        var list = st.articles.filter(function (a) { return !q || String(a.name).toLowerCase().indexOf(q) >= 0 || String(a.nm_id).indexOf(q) >= 0; });
        var p = st.monthKey.split('-').map(Number);
        var tabs = METRICS.map(function (x) {
            return '<button type="button" class="rnp-plan-tab' + (x.id === st.metric ? ' is-on' : '') + '" data-metric="' + x.id + '">' + x.label + '</button>';
        }).join('');
        var head = st.weeks.map(function (w) {
            return '<th><b>' + w.n + ' нед</b><span>' + ddmm(w.start) + '–' + ddmm(w.end) + '</span></th>';
        }).join('');
        var body = list.map(function (a) {
            return '<tr><th class="rnp-plan-art" title="' + esc(a.name) + '">' + esc(a.name) + '</th>' + st.weeks.map(function (w) { return cellHtml(a, w); }).join('') + '</tr>';
        }).join('');
        host.innerHTML =
            '<div class="rnp-plan-head"><div class="rnp-plan-title">Планирование</div>' +
            '<div class="rnp-plan-month"><button type="button" data-month="-1" aria-label="Предыдущий месяц">‹</button><b>' + MONTHS[p[1] - 1] + ' ' + p[0] + '</b><button type="button" data-month="1" aria-label="Следующий месяц">›</button></div>' +
            '<input class="rnp-plan-search" type="search" placeholder="Поиск артикула" value="' + esc(st.query || '') + '">' +
            '<button type="button" class="rnp-plan-close" data-close aria-label="Закрыть">' + (st.pageHost ? '‹ РНП' : '×') + '</button></div>' +
            '<div class="rnp-plan-tabs">' + tabs + '<span class="rnp-plan-unit">' + m.unit + '</span></div>' +
            '<div class="rnp-plan-hint">Впиши число в неделю: оно встанет на все 7 дней этой недели в РНП (строка плана). Пусто — план не задан.</div>' +
            '<div class="rnp-plan-scroll"><table class="rnp-plan-table"><thead><tr><th>Артикул</th>' + head + '</tr></thead><tbody>' +
            (body || '<tr><td colspan="' + (st.weeks.length + 1) + '" class="rnp-plan-empty">Нет артикулов</td></tr>') + '</tbody></table></div>';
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
        { k: 'orders', label: 'План заказов (шт.)', g: 'ord', input: 1, heat: 'up' }, { k: 'ordersDay', label: 'План заказов в день', g: 'ord', heat: 'up' },
        { k: 'sales', label: 'План продаж (шт.)', g: 'ord', heat: 'up' }, { k: 'ret', label: 'Возвраты', g: 'ord' },
        { k: 'price', label: 'Цена до СПП', g: 'price', input: 1, heat: 'up' }, { k: 'priceSpp', label: 'Цена после СПП', g: 'price' },
        { k: 'giveNet', label: 'Раздачи (чистыми)', g: 'money', input: 1 }, { k: 'giveSum', label: 'Раздачи (сумм)', g: 'money', input: 1 }, { k: 'drr', label: 'План ДРР, %', g: 'money', input: 1 },
        { k: 'mkt', label: 'Внутренний маркетинг', g: 'money' }, { k: 'logiU', label: 'Логистика на 1 шт.', g: 'money' }, { k: 'logi', label: 'Логистика', g: 'money' },
        { k: 'commR', label: 'Комиссия', g: 'money' }, { k: 'storR', label: 'Хранение', g: 'money' }, { k: 'taxR', label: 'Налог', g: 'money' }, { k: 'cogsU', label: 'Себес 1 ед', g: 'money' },
        { k: 'profit', label: 'План ЧП', g: 'money', heat: 'z', bold: 1 }, { k: 'roi', label: '% прибыли от себеса', g: 'money', heat: 'z' },
        { k: 'pay', label: 'План к перечислению', g: 'res', heat: 'z', bold: 1 }, { k: 'cashPlan', label: 'План кассовая прибыль', g: 'res', heat: 'z' },
        { k: 'stock', label: 'Остаток МП', g: 'stock', heat: 'up' }, { k: 'stockAll', label: 'Общий остаток', g: 'stock' }, { k: 'cumSup', label: 'Для расчёта кассы', g: 'stock' }, { k: 'sup', label: 'Поставки', g: 'stock' },
        { k: 'fOrders', label: 'Факт заказов (нед)', g: 'fact', heat: 'up' }, { k: 'fSales', label: 'Факт продаж (нед)', g: 'fact', heat: 'up' }, { k: 'fProfit', label: 'Факт ЧП', g: 'fact', heat: 'z' },
        { k: 'fPay', label: 'Факт к перечислению', g: 'fact', heat: 'z' }, { k: 'cashFact', label: 'Факт кассовая прибыль', g: 'fact', heat: 'z' },
        { k: 'pfOrders', label: 'Заказы: факт к плану, %', g: 'fact' }, { k: 'pfProfit', label: 'ЧП: факт к плану, %', g: 'fact' },
        { k: 'comment', label: 'КОММЕНТ', g: 'fact', input: 1, text: 1, w: 160 },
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
            var g = num(x.orders), k = num(x.price), o = num(x.drr) / 100, sup = supOf(b, w.start), give = num(x.giveSum);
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
        saveState = v;
        var el = st && st.host && st.host.querySelector('.ps-save');
        if (el) { el.textContent = v === 'saved' ? 'Сохранено' : v === 'saving' ? 'Сохраняю…' : 'Не сохранилось, повторю'; el.setAttribute('data-s', v); }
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
    // цвет только у чисел: зелёный хорошо, серый внимание, красный плохо (как в РНП)
    var TONES = ['ps-pos', 'ps-amb', 'ps-neg', 'ps-bgp', 'ps-bgm', 'ps-bgn'];
    function isFactKey(k) { return k.charAt(0) === 'f' || k.indexOf('pf') === 0 || k === 'cashFact'; }
    function tone(k, c) {
        var v = c[k];
        if (v === null || v === undefined || !Number.isFinite(v) || !cellAny(c, k)) return '';
        if (k === 'pfOrders' || k === 'pfProfit') return v >= 100 ? ' ps-pos ps-bgp' : v >= 80 ? ' ps-amb ps-bgm' : ' ps-neg ps-bgn';
        if (k === 'profit' || k === 'fProfit') return v < 0 ? ' ps-neg' : v > 0 ? ' ps-pos' : '';
        if (k === 'cashPlan' || k === 'cashFact' || k === 'pay' || k === 'fPay') return v < 0 ? ' ps-neg' : '';
        if (k === 'stock') return v <= 0 ? ' ps-neg ps-bgn' : (v < c.orders ? ' ps-amb ps-bgm' : '');
        return '';
    }
    function setTone(el, k, c) { TONES.forEach(function (t) { el.classList.remove(t); }); el.classList.toggle('ps-fact', isFactKey(k) && cellAny(c, k) && c[k] !== null && c[k] !== undefined); var t = tone(k, c).trim(); if (t) t.split(' ').forEach(function (x) { el.classList.add(x); }); }
    function cellAny(c, k) { return FACT_KEYS.indexOf(k) >= 0 || k.indexOf('pf') === 0 ? c.fAny : (k === 'cashPlan' ? c.cashShow : c.any); }

    // после обновления страницы остаёмся на том же листе
    function savedView() { try { var v = localStorage.getItem('nr_plan_view'); return v === 'money' || v === 'rnp' ? v : 'sales'; } catch (e) { return 'sales'; } }
    function viewTabs() {
        var V = [['sales', 'План продаж'], ['money', 'План вывода денег'], ['rnp', 'План для РНП']];
        return '<div class="ps-tabs">' + V.map(function (x) { return '<button type="button" class="ps-tab' + (st.view === x[0] ? ' is-on' : '') + '" data-view="' + x[0] + '">' + x[1] + '</button>'; }).join('') + (st.view === 'rnp' ? '' : '<button type="button" class="ps-help' + (st.help ? ' is-on' : '') + '" data-help aria-expanded="' + !!st.help + '" title="Как это считается">?</button>') +
            (st.view === 'rnp' ? '' : '<label class="ps-startl" title="С какого месяца считается план: до него недель в таблице нет">Старт <input class="ps-start" type="month" value="' + (st.sheet ? addDays(st.sheet.start, 6).slice(0, 7) : '') + '"></label><span class="ps-save" data-s="' + saveState + '">' + (saveState === 'saved' ? 'Сохранено' : saveState === 'saving' ? 'Сохраняю…' : 'Не сохранилось, повторю') + '</span><button type="button" class="rnp-plan-close ps-back" data-close>‹ РНП</button>') + '</div>';
    }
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
    function heatOf(col, c, heat) { var k = col.k; return col.heat && heat[k] && cellAny(c, k) && (col.heat === 'z' || c[k] > 0) ? root.NrHeat.bg(c[k], heat[k], col.heat === 'inv') : ''; }
    var SUM_KEYS = ['orders', 'sales', 'ret', 'giveNet', 'giveSum', 'mkt', 'logi', 'commR', 'storR', 'taxR', 'profit', 'pay', 'sup', 'fOrders', 'fSales', 'fProfit', 'fPay'], AVG_KEYS = ['ordersDay', 'price', 'priceSpp', 'drr', 'roi'];
    function totalOf(calc, k) {
        var vals = calc.filter(function (c) { return cellAny(c, k) && Number.isFinite(c[k]); }).map(function (c) { return c[k]; });
        if (!vals.length) return '';
        if (SUM_KEYS.indexOf(k) >= 0) return fval(vals.reduce(function (a, x) { return a + x; }, 0), true, k);
        if (AVG_KEYS.indexOf(k) >= 0) return fval(vals.reduce(function (a, x) { return a + x; }, 0) / vals.length, true, k);
        return '';
    }
    // недельная таблица: недели строками, показатели колонками. ci = индекс цвета (для таблицы цвета), иначе основной блок
    function weeklyHtml(b, weeks, calc, keys, ci) {
        var isColor = ci !== undefined && ci !== null, attr = isColor ? 'data-ccalc' : 'data-calc', pre = isColor ? b.id + '|' + ci + '|' : b.id + '|';
        var cols = keys.map(colDef), heat = heatRanges(calc, cols);
        var tot = '<tr class="ps-totrow"><th class="ps-t0" colspan="3">Итого</th>' + cols.slice(3).map(function (c) { return '<td class="ps-g-' + c.g + '" data-tot="' + pre + c.k + '">' + totalOf(calc, c.k) + '</td>'; }).join('') + '</tr>';
        var head = '<tr class="ps-hrow">' + cols.map(function (c, j) { return '<th class="ps-gh-' + c.g + ' ps-cj' + j + '"' + (c.w ? ' style="min-width:' + c.w + 'px"' : '') + '>' + c.label + '</th>'; }).join('') + '</tr>';
        var body = weeks.map(function (w, i) {
            var c = calc[i], alt = w.alt ? ' ps-malt' : '';
            return '<tr class="ps-wr' + (w.first ? ' ps-mfirst' : '') + '">' + cols.map(function (col, j) {
                var k = col.k, cls = 'ps-cj' + j + ' ps-g-' + col.g + (col.bold ? ' ps-bold' : '');
                if (k === 'month') return '<th class="' + cls + alt + '">' + MSHORT[w.month] + '</th>';
                if (k === 'wk') return '<th class="' + cls + alt + '">' + isoWeek(w.start) + '</th>';
                if (k === 'period') return '<th class="' + cls + alt + '">' + ddmm(w.start) + ' – ' + ddmm(w.end) + '</th>';
                if (k === 'status') return '<td class="ps-st ' + cls + '" ' + attr + '="' + pre.replace(/\|$/, '') + '|' + i + '|status">' + (c.fAny ? 'факт' : '') + '</td>';
                if (col.input && !isColor) {
                    var v = ((b.data || {})[w.start] || {})[k];
                    return '<td class="ps-c ' + cls + '"><input class="ps-in' + (col.text ? ' ps-txt' : '') + '" type="text"' + (col.text ? '' : ' inputmode="decimal"') + ' data-b="' + b.id + '" data-w="' + w.start + '" data-k="' + k + '" value="' + esc(has(v) ? v : '') + '"></td>';
                }
                if (k === 'comment') return '<td class="ps-c ' + cls + '"></td>';
                var bg = heatOf(col, c, heat);
                var fact = isFactKey(k) && cellAny(c, k) && c[k] !== null && c[k] !== undefined ? ' ps-fact' : '';
                return '<td class="ps-c ps-calc ' + cls + tone(k, c) + fact + '" ' + attr + '="' + pre + i + '|' + k + '"' + (bg ? ' style="background:' + bg + '"' : '') + '>' + fval(c[k], cellAny(c, k), k) + '</td>';
            }).join('') + '</tr>';
        }).join('');
        return '<div class="ps-scroll ps-wk"><table class="ps-table ps-wtab"><thead>' + tot + head + '</thead><tbody>' + body + '</tbody></table></div>';
    }
    // обновление на месте: текст, цвет чисел, тепловая заливка и итоги, фокус не сбивается
    function paintWeekly(root, attr, pre, calc, keys) {
        var heat = heatRanges(calc, keys.map(colDef));
        root.querySelectorAll('[' + attr + '^="' + pre + '"]').forEach(function (el) {
            var p = el.getAttribute(attr).split('|'), k = p[p.length - 1], c = calc[Number(p[p.length - 2])], col = colDef(k);
            if (!c || k === 'status') { if (k === 'status' && c) el.textContent = c.fAny ? 'факт' : ''; return; }
            el.textContent = fval(c[k], cellAny(c, k), k); setTone(el, k, c);
            el.style.background = col ? heatOf(col, c, heat) : '';
        });
        root.querySelectorAll('[data-tot^="' + pre + '"]').forEach(function (el) { el.textContent = totalOf(calc, el.getAttribute('data-tot').split('|').pop()); });
    }
    // таблица «цвет × неделя» (поставки): недели колонками, внизу итого/дозаказ
    function suppliesHtml(b, weeks, spans) {
        var cols = b.colors || [], tot = cols.map(function (c) { return colTotal(c, weeks); }), grand = tot.reduce(function (a, x) { return a + x; }, 0);
        var wh = function (cls, f) { return weeks.map(function (w) { return '<th class="' + cls + (w.first ? ' ps-m' : '') + '">' + f(w) + '</th>'; }).join(''); };
        var head = '<tr class="ps-sh1"><th colspan="3" class="ps-shl"></th>' + spans.map(function (m) { return '<th colspan="' + m.n + '" class="ps-m">' + m.label + '</th>'; }).join('') + '</tr>' +
            '<tr class="ps-sh2"><th colspan="3" class="ps-shl">Начало</th>' + wh('', function (w) { return ddmm(w.start); }) + '</tr>' +
            '<tr class="ps-sh3"><th colspan="3" class="ps-shl">Конец</th>' + wh('', function (w) { return ddmm(w.end); }) + '</tr>' +
            '<tr class="ps-sh4"><th>Цвет / артикул</th><th>Кол-во</th><th>% распр.</th>' + wh('', function (w) { return isoWeek(w.start); }) + '</tr>';
        var rows = cols.map(function (c, ci) {
            return '<tr class="ps-cr"><td class="ps-cname"><input class="ps-cn" type="text" data-b="' + b.id + '" data-ci="' + ci + '" placeholder="Цвет / артикул" value="' + esc(c.name || '') + '"></td>' +
                '<td class="ps-cq" data-ctotq="' + b.id + '|' + ci + '">' + (tot[ci] ? Math.round(tot[ci]).toLocaleString('ru') : '0') + '</td>' +
                '<td class="ps-cp" data-ctotp="' + b.id + '|' + ci + '">' + (grand ? Math.round(tot[ci] / grand * 100) : 0) + '%</td>' + weeks.map(function (w) {
                    var v = (c.qty || {})[w.start];
                    return '<td class="ps-c' + (w.first ? ' ps-m' : '') + '"><input class="ps-in" type="text" inputmode="decimal" data-b="' + b.id + '" data-ci="' + ci + '" data-w="' + w.start + '" data-k="qty" value="' + esc(has(v) ? v : '') + '"></td>';
                }).join('') + '</tr>';
        }).join('');
        var foot = '<tr class="ps-sf"><td>Итого</td><td data-ctotq="' + b.id + '|all">' + Math.round(grand).toLocaleString('ru') + '</td><td>Дозаказ</td>' + weeks.map(function (w, i) {
            var t = 0; cols.forEach(function (c) { t += num((c.qty || {})[w.start]); });
            return '<td class="' + (w.first ? 'ps-m' : '') + '" data-suptot="' + b.id + '|' + i + '">' + (t ? Math.round(t).toLocaleString('ru') : 0) + '</td>';
        }).join('') + '</tr>';
        return '<div class="ps-scroll ps-sup"><table class="ps-table ps-suptab"><thead>' + head + '</thead><tbody>' + rows + (cols.length < 12 ? '<tr class="ps-addrow"><td colspan="3"><button type="button" class="ps-addc" data-ps-color="' + b.id + '">+ цвет</button></td><td colspan="' + weeks.length + '"></td></tr>' : '') + foot + '</tbody></table></div>';
    }
    // константы артикула таблицей: ключевые (выкуп, комиссия, налог, СПП) зелёные, расчётные серые
    function paramsHtml(b) {
        var Pc = calcParams(b.params), pr = b.params || {}, weeks = sheetWeeks(st.sheet.start, st.sheet.count);
        var inRow = function (p, key) {
            var v = pr[p.k], ph = p.k === 'vol' && num(pr.dl) * num(pr.dw) * num(pr.dh) > 0 ? volOf(pr) + ' (по габаритам)' : '';
            return '<tr class="' + (key ? 'ps-pk' : '') + '"><th>' + p.label + '</th><td><input class="ps-pin" type="text" inputmode="decimal" data-b="' + b.id + '" data-p="' + p.k + '" value="' + esc(has(v) ? v : '') + '" placeholder="' + esc(ph) + '"></td></tr>';
        };
        var KEY = ['buyout', 'comm', 'tax', 'spp'];
        var calcRow = function (id, label, val) { return '<tr class="ps-pc"><th>' + label + '</th><td data-pcalc="' + b.id + '|' + id + '">' + val + '</td></tr>'; };
        var toClient = num(pr.logi) + (volOf(pr) - 1) * num(pr.extra), invest = Pc.cogs * weeks.reduce(function (a, w) { return a + supOf(b, w.start); }, 0);
        return '<table class="ps-table ps-ptab"><tbody>' + PARAMS.map(function (p) { return inRow(p, KEY.indexOf(p.k) >= 0); }).join('') +
            calcRow('vol', 'Объём (л)', volOf(pr)) + calcRow('toClient', 'Логистика до клиента', fnum(toClient, true)) + calcRow('unitLogi', 'Юнит логистика', fnum(Pc.unitLogi, true)) +
            calcRow('unitStor', 'Юнит хранение', (Math.round(Pc.unitStor * 1000) / 1000).toLocaleString('ru')) + calcRow('invest', 'Вложения', fnum(invest, true)) + '</tbody></table>';
    }
    function smoothPath(pts, lo, hi) {
        if (!pts.length) return '';
        var cl = function (v) { return lo === undefined ? v : Math.min(hi, Math.max(lo, v)); };
        var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
        for (var i = 0; i < pts.length - 1; i++) {
            var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
            d += ' C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ',' + cl(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ',' + cl(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + ' ' + p2[0].toFixed(1) + ',' + p2[1].toFixed(1);
        }
        return d;
    }
    // график-область справа вверху, как в вашей таблице: продажи (шт.) и выручка по неделям, две шкалы
    function areaChart(calc, weeks) {
        var last = -1; calc.forEach(function (c, i) { if (c.any) last = i; });
        if (last < 0) return '<div class="ps-ch ps-chw"><div class="ps-cht">Продажи и выручка</div><div class="ps-che">нет данных</div></div>';
        var n = Math.max(last + 2, 8), W = 1040, H = 230, L = 56, R = 56, T = 12, B = 26, iw = W - L - R, ih = H - T - B;
        var S = calc.slice(0, n).map(function (c) { return Math.max(0, num(c.sales)); }), V = calc.slice(0, n).map(function (c) { return Math.max(0, num(c.sales) * num(c.price)); });
        var mS = Math.max.apply(null, S.concat([1])), mV = Math.max.apply(null, V.concat([1]));
        var x = function (i) { return L + (n > 1 ? iw * i / (n - 1) : iw / 2); };
        var yS = function (v) { return T + ih - ih * v / mS; }, yV = function (v) { return T + ih - ih * v / mV; };
        var ptsS = S.map(function (v, i) { return [x(i), yS(v)]; }), ptsV = V.map(function (v, i) { return [x(i), yV(v)]; });
        var area = function (pts, cls) { return '<path class="' + cls + '" d="' + smoothPath(pts, T, T + ih) + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + (T + ih) + ' L' + pts[0][0].toFixed(1) + ',' + (T + ih) + ' Z"/>'; };
        var grid = '';
        for (var g = 0; g <= 4; g++) {
            var yy = T + ih - ih * g / 4, f = function (v) { return v >= 1e6 ? (v / 1e6).toFixed(1).replace('.0', '') + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : Math.round(v); };
            grid += '<line class="psc-g" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '"/><text class="psc-t" x="' + (L - 6) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end">' + f(mV * g / 4) + '</text><text class="psc-t" x="' + (W - R + 6) + '" y="' + (yy + 3).toFixed(1) + '">' + f(mS * g / 4) + '</text>';
        }
        var lab = ''; weeks.slice(0, n).forEach(function (w, i) { if (i === 0 || weeks[i - 1].month !== w.month) lab += '<text class="psc-t" x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '">' + MSHORT[w.month] + '</text>'; });
        return '<div class="ps-ch ps-chw"><div class="ps-cht">Продажи и выручка по неделям</div><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Продажи и выручка">' + grid + area(ptsV, 'psc-av') + area(ptsS, 'psc-as') + '<path class="psc-lv" d="' + smoothPath(ptsV, T, T + ih) + '"/><path class="psc-ls" d="' + smoothPath(ptsS, T, T + ih) + '"/>' + lab + '</svg>' +
            '<div class="ps-leg"><span><i class="psc-kv"></i>Выручка, сом (слева)</span><span><i class="psc-ks"></i>Продажи, шт (справа)</span></div></div>';
    }
    function planFactChart(title, key, fkey, calc, weeks, money) {
        var last = -1; calc.forEach(function (c, i) { if (c.any || c.fAny) last = i; });
        if (last < 0) return '<div class="ps-ch"><div class="ps-cht">' + title + '</div><div class="ps-che">нет данных</div></div>';
        var n = Math.max(last + 2, 6), W = 520, H = 210, L = 52, R = 8, T = 10, B = 24, iw = W - L - R, ih = H - T - B;
        var P = calc.slice(0, n).map(function (c) { return Math.max(0, num(c[key])); }), F = calc.slice(0, n).map(function (c) { return c.fAny && c[fkey] != null ? Math.max(0, num(c[fkey])) : 0; });
        var max = Math.max.apply(null, P.concat(F).concat([1])), step = Math.pow(10, Math.floor(Math.log10(max))), top = Math.ceil(max / step) * step;
        var bw = iw / n, y = function (v) { return T + ih - ih * v / top; }, grid = '';
        for (var g = 0; g <= 3; g++) { var v = top * g / 3; grid += '<line class="psc-g" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text class="psc-t" x="' + (L - 6) + '" y="' + (y(v) + 3).toFixed(1) + '" text-anchor="end">' + (v >= 1e6 ? (v / 1e6).toFixed(1).replace('.0', '') + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : Math.round(v)) + '</text>'; }
        var bars = P.map(function (p, i) {
            var x0 = L + i * bw + bw * 0.12, w2 = bw * 0.38;
            return '<rect class="psc-bp" x="' + x0.toFixed(1) + '" y="' + y(p).toFixed(1) + '" width="' + w2.toFixed(1) + '" height="' + (T + ih - y(p)).toFixed(1) + '"/><rect class="psc-bf" x="' + (x0 + w2).toFixed(1) + '" y="' + y(F[i]).toFixed(1) + '" width="' + w2.toFixed(1) + '" height="' + (T + ih - y(F[i])).toFixed(1) + '"/>';
        }).join('');
        var pts = P.map(function (p, i) { return [L + i * bw + bw * 0.31, y(p)]; });
        var line = '<path class="psc-pl" d="' + smoothPath(pts, T, T + ih) + '"/>';
        var lab = ''; weeks.slice(0, n).forEach(function (w, i) { if (i === 0 || weeks[i - 1].month !== w.month) lab += '<text class="psc-t" x="' + (L + i * bw).toFixed(1) + '" y="' + (H - 7) + '">' + MSHORT[w.month] + '</text>'; });
        return '<div class="ps-ch"><div class="ps-cht">' + title + '</div><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + title + '">' + grid + bars + line + lab + '</svg></div>';
    }
    function chartsHtml(calc, weeks) {
        return '<div class="ps-charts">' + areaChart(calc, weeks) + planFactChart('План / факт к перечислению', 'pay', 'fPay', calc, weeks) + planFactChart('План / факт кассовая прибыль', 'cashPlan', 'cashFact', calc, weeks) +
            planFactChart('План / факт ЧП', 'profit', 'fProfit', calc, weeks) + planFactChart('План / факт заказов', 'orders', 'fOrders', calc, weeks) +
            '<div class="ps-leg ps-chl"><span><i class="psc-kp"></i>План</span><span><i class="psc-kf"></i>Факт</span></div></div>';
    }
    // скрыть или показать группы колонок недельной таблицы (как группировка столбцов в Excel), выбор запоминается
    var GROUPS = [['per', 'Период'], ['ord', 'Заказы и продажи'], ['price', 'Цена'], ['money', 'Расходы'], ['res', 'Результат'], ['stock', 'Остатки'], ['fact', 'Факт']];
    function hiddenGroups() { try { return JSON.parse(localStorage.getItem('nr_plan_hide') || '[]'); } catch (e) { return []; } }
    function groupBar() {
        var h = hiddenGroups();
        return '<div class="ps-gbar"><span>Колонки:</span>' + GROUPS.map(function (g) { return '<button type="button" class="ps-gt' + (h.indexOf(g[0]) >= 0 ? '' : ' is-on') + '" data-ps-gt="' + g[0] + '">' + g[1] + '</button>'; }).join('') + '</div>';
    }
    function applyGroups() {
        var h = hiddenGroups();
        st.host.querySelectorAll('.ps-wtab').forEach(function (t) { GROUPS.forEach(function (g) { t.classList.toggle('hide-' + g[0], h.indexOf(g[0]) >= 0); }); });
        st.host.querySelectorAll('.ps-gt').forEach(function (b) { b.classList.toggle('is-on', h.indexOf(b.dataset.psGt) < 0); });
    }
    // Модель (блок с title) закрыта строкой-итогом: 22 модели целиком это 97 тысяч узлов и 2 секунды на открытие
    function rowHtml(b, weeks) {
        var c = calcBlock(b, weeks), t = { orders: 0, sales: 0, pay: 0 };
        var now = todayMsk(); // итог только по неделям впереди
        c.forEach(function (x, i) { if (weeks[i].start <= now) return; t.orders += x.orders; t.sales += x.sales; t.pay += x.pay; });
        var n = function (v, u) { return '<span><b>' + Math.round(v).toLocaleString('ru') + '</b> ' + u + '</span>'; };
        return '<section class="ps-block ps-shut" data-blk="' + b.id + '"><button type="button" class="ps-row" data-ps-open="' + b.id + '" aria-expanded="false"><b class="ps-bn">' + esc(b.title) + '</b>' + n(t.orders, 'заказов впереди') + n(t.sales, 'продаж') + n(t.pay, 'сом к перечислению') + '<i aria-hidden="true">▾</i></button></section>';
    }
    function blockHtml(b, weeks, spans) {
        if (b.title && !(st.openB || {})[b.id]) return rowHtml(b, weeks);
        var calc = calcBlock(b, weeks, factsOf(b, st.facts));
        var opts = '<option value="">Выберите артикул</option>' + st.articles.map(function (a) { return '<option value="' + a.nm_id + '"' + (String(a.nm_id) === String(b.nm) ? ' selected' : '') + '>' + esc(a.name) + ' · ' + a.nm_id + '</option>'; }).join('');
        var keys = COLS.map(function (c) { return c.k; });
        return '<section class="ps-block" data-blk="' + b.id + '"><div class="ps-bh2">' + (b.title ? '<button type="button" class="ps-row" data-ps-open="' + b.id + '" aria-expanded="true"><b class="ps-bn">' + esc(b.title) + '</b><i aria-hidden="true">▴</i></button>' : '') + '<select class="ps-art" data-ps-art="' + b.id + '">' + opts + '</select>' +
            '<button type="button" class="ps-wb" data-ps-wb="' + b.id + '"' + (b.nm ? '' : ' disabled') + '>Подтянуть с WB</button><span class="ps-wbn" data-wbn="' + b.id + '"></span>' + (st.sheet.blocks.length > 1 ? '<button type="button" class="ps-del" data-ps-del="' + b.id + '" aria-label="Убрать блок">×</button>' : '') + '</div>' +
            suppliesHtml(b, weeks, spans) +
            '<div class="ps-mid"><div class="ps-pw">' + paramsHtml(b) + '</div><div class="ps-cw" data-charts="' + b.id + '">' + chartsHtml(calc, weeks) + '</div></div>' +
            groupBar() + weeklyHtml(b, weeks, calc, keys) +
            '<div class="ps-colsec">' + (b.colors || []).map(function (c, ci) { return colorSectionHtml(b, ci, weeks, spans); }).join('') + '</div></section>';
    }
    function weekCtx() {
        var sh = st.sheet, weeks = sheetWeeks(sh.start, sh.count), seen = {};
        var mi = -1, last = '';
        weeks.forEach(function (w) { var k = w.year + '-' + w.month; w.first = !seen[k]; seen[k] = 1; if (k !== last) { mi++; last = k; } w.alt = mi % 2 === 1; });
        return { weeks: weeks, spans: monthSpans(weeks) };
    }
    function artOptions(sel) {
        return '<option value="">Артикул цвета (для факта)</option>' + st.articles.map(function (a) { return '<option value="' + a.nm_id + '"' + (String(a.nm_id) === String(sel) ? ' selected' : '') + '>' + esc(a.name) + ' · ' + a.nm_id + '</option>'; }).join('');
    }
    function colorSectionHtml(b, ci, weeks, spans) {
        var c = b.colors[ci], key = b.id + '|' + ci, open = !!(st.open && st.open[key]), cb = colorBlock(b, ci, weeks), body = '';
        if (open) body = weeklyHtml(b, weeks, calcBlock(cb, weeks, (st.facts || {})[cb.nm]), COLOR_COLS, ci);
        return '<div class="ps-cs" data-cs="' + key + '"><div class="ps-csh"><button type="button" class="ps-cst" data-ps-ctoggle="' + key + '">' + (open ? '▾' : '▸') + ' Блок цвета: ' + esc(c.name || ('цвет ' + (ci + 1))) + ' <span>доля ' + Math.round(cb.share * 100) + '%</span></button>' +
            '<select class="ps-cart" data-ps-cart="' + key + '">' + artOptions(c.nm) + '</select></div>' + body + '</div>';
    }
    function renderSales() {
        var cx = weekCtx(), sh = st.sheet, weeks = cx.weeks, spans = cx.spans;
        st.host.innerHTML = viewTabs() +
            '<div class="ps-note"' + (st.help ? '' : ' hidden') + '>Один блок на артикул. Вверху константы артикула, ниже недели. Вводите план заказов, цену, ДРР, раздачи и поставки: продажи, возвраты, расходы, перечисление и ЧП считаются сами по формулам вашей таблицы. План заказов и продаж сам попадает в строки «План заказов» и «План продаж» РНП (неделя ÷ 7 на день). Внизу блока факт недель подтягивается из РНП (заказы, продажи, к перечислению, ЧП по финотчёту WB) и сравнивается с планом: зелёный от 100% плана, серый 80–99%, красный ниже. Заливка в колонках: много зелёное, мало красное.</div>' +
            sh.blocks.map(function (b) { return blockHtml(b, weeks, spans); }).join('') +
            '<div class="ps-foot"><button type="button" class="ps-add" data-ps-add>+ Добавить артикул</button></div>';
        applyGroups();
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
    // график по неделям: перечисление, ЧП и маркетинг (линии в серой шкале, без цвета)
    function moneyChart(plan, weeks) {
        var last = -1; plan.forEach(function (t, i) { if (t.any) last = i; });
        if (last < 0) return '';
        plan = plan.slice(0, Math.max(last + 2, 6)); weeks = weeks.slice(0, plan.length);
        var W = 880, H = 230, L = 64, R = 12, T = 14, B = 34, iw = W - L - R, ih = H - T - B;
        var max = 0; plan.forEach(function (t) { max = Math.max(max, t.pay, t.profit, t.mkt); });
        var step = Math.pow(10, Math.floor(Math.log10(max || 1))); var top = Math.ceil(max / step) * step || 1;
        var x = function (i) { return L + (plan.length > 1 ? iw * i / (plan.length - 1) : iw / 2); }, y = function (v) { return T + ih - ih * Math.max(0, v) / top; };
        var line = function (k, cls) { return '<polyline class="' + cls + '" fill="none" points="' + plan.map(function (t, i) { return x(i).toFixed(1) + ',' + y(t[k]).toFixed(1); }).join(' ') + '"/>'; };
        var grid = ''; for (var g = 0; g <= 4; g++) { var v = top * g / 4; grid += '<line class="psc-g" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text class="psc-t" x="' + (L - 8) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + (v >= 1e6 ? (v / 1e6).toFixed(1).replace('.0', '') + ' млн' : Math.round(v / 1e3) + ' тыс') + '</text>'; }
        var months = ''; weeks.forEach(function (w, i) { if (i === 0 || weeks[i - 1].month !== w.month) months += '<text class="psc-t" x="' + x(i).toFixed(1) + '" y="' + (H - 12) + '">' + MSHORT[w.month] + '</text>'; });
        return '<div class="ps-chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="План вывода денег по неделям">' + grid + months + line('mkt', 'psc-l3') + line('profit', 'psc-l2') + line('pay', 'psc-l1') + '</svg>' +
            '<div class="ps-leg"><span><i class="psc-k1"></i>К перечислению</span><span><i class="psc-k2"></i>ЧП</span><span><i class="psc-k3"></i>Маркетинг</span></div></div>';
    }
    // факт к плану: от 100% зелёный, 80–99% оранжевый, ниже красный
    function devTone(f, p, any) { if (!any || !(p > 0)) return ''; var r = f / p * 100; return r >= 100 ? 'ps-pos ps-bgp' : r >= 80 ? 'ps-amb ps-bgm' : 'ps-neg ps-bgn'; }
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
        var sh = st.sheet, weeks = sheetWeeks(sh.start, sh.count), plan = moneyPlan(sh.blocks, weeks, undefined, st.facts), tot = sumPlan(plan);
        var sc = {}, H = root.NrHeat;
        [['pay', 'any'], ['profit', 'any'], ['sup', 'any'], ['fpay', 'fany'], ['fprofit', 'fany']].forEach(function (x) { if (H) sc[x[0]] = H.scale(plan.filter(function (t) { return t[x[1]]; }).map(function (t) { return t[x[0]]; }), x[0] !== 'sup'); });
        var hb = function (t, k, any) { var b = any && t[k] && sc[k] ? H.bg(t[k], sc[k]) : ''; return b ? ' style="background:' + b + '"' : ''; };
        var rows = weeks.map(function (w, i) {
            var t = plan[i], first = i === 0 || weeks[i - 1].month !== w.month;
            return '<tr class="' + (first ? 'ps-mrow' : '') + '"><td class="ps-mo">' + MSHORT[w.month] + '</td><td>' + ddmm(w.start) + '</td><td' + hb(t, 'pay', t.any) + '>' + fnum(t.pay, t.any) + '</td><td class="' + (t.any && t.profit < 0 ? 'ps-neg' : t.any && t.profit > 0 ? 'ps-pos' : '') + '"' + hb(t, 'profit', t.any) + '>' + fnum(t.profit, t.any) + '</td><td>' + fnum(t.mkt, t.any) + '</td><td' + hb(t, 'sup', t.any) + '>' + fnum(t.sup, t.any) + '</td><td class="ps-fc ' + devTone(t.fpay, t.pay, t.fany) + '"' + hb(t, 'fpay', t.fany) + '>' + fnum(t.fpay, t.fany) + '</td><td class="ps-fc ' + (t.fany && t.fprofit < 0 ? 'ps-neg' : t.fany && t.fprofit > 0 ? 'ps-pos' : '') + '"' + hb(t, 'fprofit', t.fany) + '>' + fnum(t.fprofit, t.fany) + '</td></tr>';
        }).join('');
        var any = plan.some(function (t) { return t.any; }), anyF = plan.some(function (t) { return t.fany; });
        st.host.innerHTML = viewTabs() +
            '<div class="ps-note"' + (st.help ? '' : ' hidden') + '>Считается само из листа «План продаж»: перечисление и ЧП приходят через ' + PAYOUT_LAG + ' недели после продаж, маркетинг (внутренний и раздачи) и поставки стоят в той же неделе. Факт к перечислению и ЧП берутся из РНП (финотчёт WB) с тем же сдвигом. Вводить ничего не нужно.</div>' + moneyChart(plan, weeks) +
            '<div class="ps-foot ps-exp"><button type="button" class="ps-add" data-ps-xlsx>Скачать Excel</button></div>' +
            '<div class="ps-scroll ps-money"><table class="ps-table ps-mt"><thead><tr><th colspan="8" class="ps-title">Приблизительный план вывода денег</th></tr>' +
            '<tr class="ps-mh"><th>Месяц</th><th>Неделя</th><th class="ps-hg">План к перечислению, сом</th><th class="ps-hg">План ЧП, сом</th><th class="ps-ha">Затраты на маркетинг, сом</th><th class="ps-hs">Поставки, шт</th><th class="ps-fh">Факт к перечислению, сом</th><th class="ps-fh">Факт ЧП, сом</th></tr></thead><tbody>' + rows +
            '<tr class="ps-tot"><td colspan="2">Итого</td><td>' + fnum(tot.pay, any) + '</td><td>' + fnum(tot.profit, any) + '</td><td>' + fnum(tot.mkt, any) + '</td><td>' + fnum(tot.sup, any) + '</td><td>' + fnum(tot.fpay, anyF) + '</td><td>' + fnum(tot.fprofit, anyF) + '</td></tr></tbody></table></div>';
    }
    // пересчёт блока на месте после ввода: фокус и прокрутка не сбиваются
    function refreshCalc(b) {
        var cx = weekCtx(), weeks = cx.weeks, calc = calcBlock(b, weeks, factsOf(b, st.facts)), keys = COLS.map(function (c) { return c.k; });
        var tots = (b.colors || []).map(function (c) { return colTotal(c, weeks); }), grand = tots.reduce(function (a, x) { return a + x; }, 0);
        st.host.querySelectorAll('[data-ctotq^="' + b.id + '|"]').forEach(function (el) {
            var i = el.getAttribute('data-ctotq').split('|')[1];
            el.textContent = i === 'all' ? Math.round(grand).toLocaleString('ru') : Math.round(tots[Number(i)] || 0).toLocaleString('ru');
        });
        st.host.querySelectorAll('[data-ctotp^="' + b.id + '|"]').forEach(function (el) {
            var i = Number(el.getAttribute('data-ctotp').split('|')[1]);
            el.textContent = (grand ? Math.round((tots[i] || 0) / grand * 100) : 0) + '%';
        });
        st.host.querySelectorAll('[data-suptot^="' + b.id + '|"]').forEach(function (el) {
            var i = Number(el.getAttribute('data-suptot').split('|')[1]), t = 0;
            (b.colors || []).forEach(function (c) { t += num((c.qty || {})[weeks[i].start]); });
            el.textContent = t ? Math.round(t).toLocaleString('ru') : 0;
        });
        // константы артикула, посчитанные по формулам
        var Pc = calcParams(b.params), pr = b.params || {}, toClient = num(pr.logi) + (volOf(pr) - 1) * num(pr.extra);
        var pc = { vol: volOf(pr), toClient: fnum(toClient, true), unitLogi: fnum(Pc.unitLogi, true), unitStor: (Math.round(Pc.unitStor * 1000) / 1000).toLocaleString('ru'), invest: fnum(Pc.cogs * weeks.reduce(function (a, w) { return a + supOf(b, w.start); }, 0), true) };
        st.host.querySelectorAll('[data-pcalc^="' + b.id + '|"]').forEach(function (el) { var k = el.getAttribute('data-pcalc').split('|')[1]; if (k in pc) el.textContent = pc[k]; });
        paintWeekly(st.host, 'data-calc', b.id + '|', calc, keys);
        var ch = st.host.querySelector('[data-charts="' + b.id + '"]'); if (ch) ch.innerHTML = chartsHtml(calc, weeks);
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
                if (bx) { var tm2 = document.createElement('div'); tm2.innerHTML = colorSectionHtml(cbk, Number(cp[1]), cxy.weeks, cxy.spans); bx.replaceWith(tm2.firstChild); }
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
                if (box) { var tmp = document.createElement('div'); tmp.innerHTML = colorSectionHtml(tb, Number(kp[1]), cxx.weeks, cxx.spans); box.replaceWith(tmp.firstChild); applyGroups(); }
            }
            return true;
        }
        if (btn.dataset.psOpen) {
            var ob = findBlock(btn.dataset.psOpen), sec = btn.closest('.ps-block'), cxo = weekCtx(); if (!ob || !sec) return true;
            st.openB = st.openB || {}; st.openB[ob.id] = !st.openB[ob.id];
            var tmo = document.createElement('div'); tmo.innerHTML = blockHtml(ob, cxo.weeks, cxo.spans); sec.replaceWith(tmo.firstChild); applyGroups(); return true;
        }
        if (btn.dataset.psGt) {
            var hg = hiddenGroups(), gi = hg.indexOf(btn.dataset.psGt);
            if (gi >= 0) hg.splice(gi, 1); else hg.push(btn.dataset.psGt);
            try { localStorage.setItem('nr_plan_hide', JSON.stringify(hg)); } catch (e) { /* без памяти */ }
            applyGroups(); return true;
        }
        if (btn.hasAttribute('data-ps-xlsx')) { exportMoney(); return true; }
        if (btn.dataset.psColor) { var ab = findBlock(btn.dataset.psColor); if (ab && ab.colors.length < 12) { ab.colors.push({ name: '', nm: '', qty: {} }); saveSheet(); keepScroll(renderSales); } return true; }
        if (btn.dataset.psWb) { var wb = findBlock(btn.dataset.psWb); if (wb && wb.nm) autofill(wb, true); return true; }
        if (btn.hasAttribute('data-ps-add')) { st.sheet.blocks.push(newBlock('b' + Date.now().toString(36))); saveSheet(); keepScroll(renderSales); return true; }
        if (btn.dataset.psDel) {
            var del = findBlock(btn.dataset.psDel);
            if (del) queueSync(Object.assign({}, del, { nm: '', colors: (del.colors || []).map(function (c) { return Object.assign({}, c, { nm: '' }); }) }));
            st.sheet.blocks = st.sheet.blocks.filter(function (x) { return x.id !== btn.dataset.psDel; }); saveSheet(); keepScroll(renderSales); return true;
        }
        return false;
    }
    function keepScroll(fn) {
        var sc = st.host.querySelector('.ps-scroll'), x = sc ? sc.scrollLeft : 0, y = sc ? sc.scrollTop : 0, py = window.scrollY;
        fn(); sc = st.host.querySelector('.ps-scroll'); if (sc) { sc.scrollLeft = x; sc.scrollTop = y; }
    }
    function render() {
        if (st.pageHost && st.view !== 'rnp') { if (!st.sheet) st.sheet = loadSheet(); if (st.view === 'money') renderMoney(); else renderSales(); return; }
        renderRnp();
        if (st.pageHost) st.host.insertAdjacentHTML('afterbegin', viewTabs());
    }

    /** Свежие планы подставляем по клеткам: ту, где человек сейчас набирает, не трогаем, курсор остаётся. */
    function patchCells() {
        Array.prototype.forEach.call(st.host.querySelectorAll('.rnp-plan-cell input'), function (i) {
            if (i === document.activeElement) return;
            var a = st.articles.filter(function (x) { return String(x.nm_id) === i.dataset.nm; })[0], w = st.weeks[Number(i.dataset.w) - 1];
            if (a && w) i.closest('td').outerHTML = cellHtml(a, w);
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
        if (st && st.pageHost && onSheetEvent(e)) return;
        if (e.type === 'change' && t.matches('.rnp-plan-cell input')) {
            var w = st.weeks[Number(t.dataset.w) - 1];
            saveWeek(t.dataset.nm, w, t.value).then(function (ok) {
                t.classList.toggle('is-err', !ok);
                if (ok && st) patchCells();
            });
            return;
        }
        if (e.type === 'input' && t.matches('.rnp-plan-search')) { st.query = t.value; var pos = t.selectionStart; render(); var s = st.host.querySelector('.rnp-plan-search'); s.focus(); s.setSelectionRange(pos, pos); return; }
        if (e.type !== 'click') return;
        var b = t.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-close')) { close(); return; }
        if (b.hasAttribute('data-help')) { st.help = !st.help; b.classList.toggle('is-on', st.help); b.setAttribute('aria-expanded', String(st.help)); var nt = st.host.querySelector('.ps-note'); if (nt) nt.hidden = !st.help; return; }
        if (b.dataset.metric) { st.metric = b.dataset.metric; render(); return; }
        if (b.dataset.month) {
            st.monthKey = shiftMonth(st.monthKey, Number(b.dataset.month));
            st.weeks = weeksOf(st.monthKey);
            loadPlans().then(render).catch(function () { render(); });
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

    var pageMode = false;
    function close() {
        var el = document.getElementById('rnp-planning-overlay');
        if (el) el.remove();
        document.removeEventListener('keydown', onKey, true);
        if (st && st.pageHost && st._h) { ['click', 'change', 'input'].forEach(function (t) { st.pageHost.removeEventListener(t, st._h); }); st.pageHost.removeEventListener('keydown', onCellKey); st.pageHost.removeEventListener('paste', onCellPaste); }
        var wasPage = pageMode; pageMode = false;
        flushAll();
        st = null;
        if (wasPage && typeof root.showTab === 'function') root.showTab('rnp');
    }
    /** Кабинет сменили: последнюю правку дописываем в прежний кабинет и убираем его лист с экрана. */
    function drop() {
        if (!pageMode || !st) return;
        var ph = st.pageHost, go = root.showTab;
        root.showTab = null; try { close(); } finally { root.showTab = go; }
        if (ph) ph.innerHTML = '';
    }
    function onKey(e) { if (e.key === 'Escape') close(); }

    async function open(opts) {
        var ph = opts.host || null;
        flushAll();
        if (pageMode && st && st.pageHost) { pageMode = false; ['click', 'change', 'input'].forEach(function (t) { st.pageHost.removeEventListener(t, st._h); }); st.pageHost.removeEventListener('keydown', onCellKey); st.pageHost.removeEventListener('paste', onCellPaste); st = null; } else { pageMode = false; close(); }
        var overlay = null;
        if (ph) {
            pageMode = true;
            ph.innerHTML = '<div class="rnp-plan-panel rnp-plan-page" aria-label="Планирование"></div>';
        } else {
            overlay = document.createElement('div');
            overlay.id = 'rnp-planning-overlay';
            overlay.className = 'rnp-plan-overlay';
            overlay.innerHTML = '<div class="rnp-plan-panel" role="dialog" aria-label="Планирование"></div>';
            document.body.appendChild(overlay);
        }
        var key = String(opts.monthKey || '').slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(key)) key = todayMsk().slice(0, 7);
        st = { factsFn: opts.facts || null, facts: {}, db: opts.db, cab: opts.cabinetId, articles: opts.articles || [], monthKey: key, weeks: weeksOf(key), metric: 'planned_orders', plans: {}, query: '', host: (overlay || ph).firstChild, pageHost: ph, view: ph ? savedView() : 'rnp', onSaved: opts.onSaved };
        var evHost = overlay || ph;
        st._h = onEvent;
        if (overlay) overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close(); });
        evHost.addEventListener('click', onEvent);
        evHost.addEventListener('change', onEvent);
        evHost.addEventListener('input', onEvent);
        evHost.addEventListener('keydown', onCellKey);
        evHost.addEventListener('paste', onCellPaste);
        document.addEventListener('keydown', onKey, true);
        if (ph) { render(); pullSheet().then(loadFacts).catch(function () { /* останется память браузера */ }); loadFacts(); loadPlans().then(function () { if (st && st.view === 'rnp') patchCells(); }).catch(function () { /* планы РНП подгрузятся при открытии вкладки */ }); return; }
        st.host.innerHTML = '<div class="rnp-plan-loading"><div class="nrs-wrap" style="" aria-busy="true" aria-label="Загрузка"><i class="nrs nsk-lst" style="--n:8"></i></div></div>';
        var own = st;
        try { await loadPlans(); } catch (e) { if (st !== own) return; st.host.innerHTML = '<div class="rnp-plan-loading">Не удалось загрузить планы: ' + esc(e && e.message) + '</div>'; return; }
        if (st === own) render();
    }

    root.NrPlanning = { open: open, close: close, drop: drop, weeksOf: weeksOf, calcBlock: calcBlock, calcParams: calcParams, colorBlock: colorBlock, sheetWeeks: sheetWeeks, moneyPlan: moneyPlan, sumPlan: sumPlan };
})(typeof window !== 'undefined' ? window : globalThis);
