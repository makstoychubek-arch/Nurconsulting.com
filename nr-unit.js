/* «Товары → Юнит-экономика» (от владельца, 28 декабря 2026: «отдельно в товарах, просто разложены расходы на 1 выкупленный,
 * примерная юнитка с учётом габаритов»). Строка это связка или артикул, колонки это расходы на одну выкупленную штуку.
 * Логистика «по габаритам»: тариф растёт с литражом карточки и подогнан под логистику этого кабинета (calib), умножен на доставки
 * и возвраты, которые приходятся на одну выкупленную. «По отчёту»: сколько WB удержал на самом деле.
 * Устройство: СЧЁТ → ДАННЫЕ → РИСОВАНИЕ → НАЖАТИЯ → API. Стили .un-* в конце nr-mono.css. */
(function (root) {
    'use strict';
    var TX = root.NrTax || (typeof require === 'function' ? require('./nr-tax.js') : null);
    var DAYS = 28, MIN_TRIPS = 20;
    /** Статьи расхода на 1 шт: ключ, название, пояснение */
    var ITEMS = [['comm', 'Комиссия', 'Цена минус «к перечислению»: комиссия площадки и эквайринг'], ['log', 'Логистика', ''], ['stor', 'Удержания', 'Хранение, штрафы и прочие удержания из финотчёта'], ['ads', 'Реклама', 'Расход кампаний на этот артикул'],
        ['tax', 'Налог', 'Ставка из «Настроек РНП», от суммы к выводу'], ['cost', 'Себестоимость', 'Из «Товары → Цены»'], ['other', 'Прочее', 'Расходы на штуку из РНП']];

    /* ───────── СЧЁТ ───────── */
    function num(v) { v = Number(v); return isFinite(v) ? v : 0; }
    function litres(a) { var l = num(a.dim_l_cm) * num(a.dim_w_cm) * num(a.dim_h_cm) / 1000; return l > 0 ? Math.round(l * 10) / 10 : null; }
    /** Вес доставки относительно первого литра: у WB мелочь до литра дешевле, дальше прибавка за каждый литр (k = цена литра ÷ цена первого). */
    function weight(v, k) { return v > 1 ? 1 + (v - 1) * (k || 14 / 46) : [[0.2, 23], [0.4, 26], [0.6, 29], [0.8, 30], [1, 32]].filter(function (x) { return v <= x[0]; })[0][1] / 46; }
    /** По кабинету: цена первого литра, цена возврата и сколько поездок обычно приходится на одну выкупленную. t: тариф WB, если отчёт пуст. */
    function calib(rows, t) {
        var k = t && t.delivery_base > 0 ? num(t.delivery_liter) / t.delivery_base : 14 / 46, c = { k: k, base: null, back: null, out: null, ret: null, comm: null, stor: 0, ads: 0 }, s = { ls: 0, w: 0, dl: 0, lsAll: 0, b: 0, o: 0, net: 0, ss: 0, n: 0, tt: 0, st: 0, ad: 0 };
        rows.forEach(function (x) {
            var a = x.agg, v = litres(x); if (!a) return; var net = Math.max(0, a.n - a.r);
            if (v && a.lc > 0 && a.ls > 0) { s.ls += a.ls; s.w += a.lc * weight(v, k); }
            if (a.lc > 0) { s.dl += a.dl; s.lsAll += a.ls; s.b += a.cc + a.r; }
            s.o += a.n + a.cc; s.net += net; s.ss += a.ss; s.n += a.n; s.tt += a.tt; s.st += a.st + a.pn; s.ad += a.ad;
        });
        if (s.w > 0) c.base = s.ls / s.w; else if (t && t.delivery_base > 0) c.base = num(t.delivery_base);
        c.back = s.b > 0 && s.dl > s.lsAll ? (s.dl - s.lsAll) / s.b : t && t.rate > 0 ? 50 * t.rate : 0;
        if (s.net > 0) { c.out = s.o / s.net; c.ret = Math.max(0, c.out - 1); c.stor = s.st / s.net; var p = s.ss / s.n; if (p > 0) { c.comm = Math.max(0, 1 - s.tt / s.net / p); c.ads = s.ad / s.net / p; } }
        return c;
    }
    /** Юнитка артикула x = {cost_price, dim_*, other…, agg, price} на 1 выкупленную штуку. null: считать не из чего. */
    function unit(x, c, taxPct) {
        var a = x.agg, net = a ? Math.max(0, a.n - a.r) : 0, v = litres(x), u = { net: net, litres: v, guess: false, costNo: !(num(x.cost_price) > 0) };
        if (net > 0 && a.ss > 0) {
            u.price = a.ss / a.n; u.comm = u.price - a.tt / net; u.logF = a.dl / net; u.stor = (a.st + a.pn) / net; u.ads = a.ad / net; u.tax = num(taxPct) / 100 * (a.tt - a.dl - a.st - a.pn - a.ad) / net;
        } else {
            if (!(x.price > 0) || c.comm == null) return null;
            u.guess = true; u.price = x.price; u.comm = u.price * c.comm; u.logF = null; u.stor = c.stor; u.ads = u.price * c.ads; u.taxP = num(taxPct);
        }
        var own = a && net > 0 && a.n + a.cc >= MIN_TRIPS;
        u.out = own ? (a.n + a.cc) / net : c.out; u.ret = own ? (a.cc + a.r) / net : c.ret;
        u.one = v && c.base > 0 && !x.oz ? c.base * weight(v, c.k) : null;
        u.logD = u.one != null && u.out > 0 ? u.one * u.out + num(c.back) * u.ret : null;
        u.cost = num(x.cost_price); u.other = num(x.other_costs_unit != null && x.other_costs_unit !== '' ? x.other_costs_unit : x.other_costs) + num(x.logistics_unit);
        return u;
    }
    /** Итог под выбранную логистику: mode dims или fact. Чего нет, берём из другой. */
    function close(u, mode) {
        var o = {}; Object.keys(u).forEach(function (k) { o[k] = u[k]; });
        o.log = mode === 'fact' ? (u.logF != null ? u.logF : u.logD) : (u.logD != null ? u.logD : u.logF); if (o.log == null) { o.log = 0; o.logNo = true; }
        if (o.guess) o.tax = num(o.taxP) / 100 * (o.price - o.comm - o.log - o.stor - o.ads);
        o.sum = ITEMS.reduce(function (s, i) { return s + num(o[i[0]]); }, 0); o.profit = o.price - o.sum; o.margin = o.price > 0 ? o.profit / o.price * 100 : 0; return o;
    }
    /** Среднее по связке: взвешено выкупами, без прикидок (если продаж нет ни у кого, простое среднее). */
    function mean(list) {
        var l = list.filter(function (u) { return !u.guess; }), simple = !l.length; if (simple) l = list; if (!l.length) return null;
        var W = l.reduce(function (s, u) { return s + (simple ? 1 : u.net); }, 0), o = { guess: simple, net: simple ? 0 : W, costNo: l.some(function (u) { return u.costNo; }) };
        ['price', 'comm', 'log', 'stor', 'ads', 'tax', 'cost', 'other', 'sum', 'profit'].forEach(function (k) { o[k] = l.reduce(function (s, u) { return s + num(u[k]) * (simple ? 1 : u.net); }, 0) / W; });
        o.margin = o.price > 0 ? o.profit / o.price * 100 : 0; return o;
    }

    root.NrUnit = { litres: litres, weight: weight, calib: calib, unit: unit, close: close, mean: mean };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.NrUnit;
    var doc = root.document; if (!doc) return;

    /* ───────── ДАННЫЕ ───────── */
    var S = { cab: '', mp: 'wb', rows: null, tax: 0, mode: 'dims', open: {}, det: '', token: 0, prices: {} };
    try { if (root.localStorage.getItem('nr_un_mode') === 'fact') S.mode = 'fact'; } catch (e) { /* по габаритам */ }
    function cabId() { return root.NrRnpPrices ? root.NrRnpPrices.cabId() : ''; }
    function mp() { try { return root.NrMp && root.NrMp.get ? root.NrMp.get() : 'wb'; } catch (e) { return 'wb'; } }
    function rd(k) { try { return JSON.parse(root.localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function key() { return 'nr_un_v2_' + S.cab + '_' + S.mp; }
    async function all(make, order) {
        var out = [];
        for (var i = 0; ; i += 1000) { var q = make(); order.forEach(function (o) { q = q.order(o); }); var r = await q.range(i, i + 999); if (r.error) throw r.error; out = out.concat(r.data || []); if ((r.data || []).length < 1000) return out; }
    }
    function arr(v) { return Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : []; }
    async function load() {
        var db = root.supabase, cab = cabId(), m = mp(); if (!db || !cab) return;
        if (cab !== S.cab || m !== S.mp || !S.rows) { S.cab = cab; S.mp = m; S.det = ''; var c = rd(key()); S.rows = c && c.rows || null; S.tax = c && c.tax || 0; paint(); }
        var my = ++S.token, y = Date.now() + 216e5 - 864e5, iso = function (n) { return new Date(y - n * 864e5).toISOString().slice(0, 10); }, to = iso(0), from = iso(DAYS - 1);
        try {
            var wb = m !== 'ozon', oz = m !== 'wb', no = Promise.resolve([]), rpc = function (n, p) { return Promise.resolve(db.rpc(n, p)).then(function (r) { if (r.error) throw r.error; return r.data || []; }); };
            var r = await Promise.all([
                wb ? all(function () { return db.from('rnp_articles').select('nm_id,name,card_title,subject_name,photo_url,cost_price,other_costs,other_costs_unit,logistics_unit,dim_l_cm,dim_w_cm,dim_h_cm').eq('cabinet_id', cab).eq('is_active', true); }, ['id']) : no,
                wb ? all(function () { return db.from('rnp_daily_data').select('nm_id,sales_count,returns_count,cancels_count,sales_sum,realization,to_transfer,delivery_sum,log_to_client_sum,log_to_client_cnt,storage_sum,penalty_sum,deduction_sum').eq('cabinet_id', cab).gte('date', from).lte('date', to); }, ['date', 'nm_id']) : no,
                wb ? all(function () { return db.from('advertising_daily_stats').select('data').eq('cabinet_id', cab).gte('stat_date', from).lte('stat_date', to); }, ['stat_date', 'campaign_id']) : no,
                db.from('rnp_settings').select('options').eq('cabinet_id', cab).limit(1), oz ? rpc('ozon_rnp_articles', { p_cabinet: cab }) : no, oz ? rpc('ozon_finance_daily', { p_cabinet: cab, p_from: from, p_to: to }) : no
            ]);
            if (my !== S.token) return;
            var by = {}, op = r[3].data && r[3].data[0] && r[3].data[0].options || {};
            r[1].forEach(function (d) {
                var g = by[d.nm_id] = by[d.nm_id] || { n: 0, r: 0, cc: 0, ss: 0, real: 0, tt: 0, dl: 0, ls: 0, lc: 0, st: 0, pn: 0, ad: 0 };
                g.n += num(d.sales_count); g.r += num(d.returns_count); g.cc += num(d.cancels_count); g.ss += num(d.sales_sum); g.real += num(d.realization); g.tt += num(d.to_transfer); g.dl += num(d.delivery_sum); g.ls += num(d.log_to_client_sum); g.lc += num(d.log_to_client_cnt); g.st += num(d.storage_sum); g.pn += num(d.penalty_sum) + num(d.deduction_sum);
            });
            r[2].forEach(function (x) { var d = x.data || {}, l = [].concat(arr(d.nm), arr(d.nms), arr(d.nmIds)); arr(d.apps).forEach(function (ap) { l = l.concat(arr(ap.nm), arr(ap.nms), arr(ap.nmIds)); }); l.forEach(function (n) { var g = by[n.nmId != null ? n.nmId : n.nm_id]; if (g) g.ad += num(n.sum) || num(n.spend); }); });
            var pr = (rd('nr_rp_' + cab) || {}).prices || {};
            var rows = r[0].map(function (a) { a.agg = by[a.nm_id] || null; a.price = num(pr[a.nm_id]); return a; }), ob = {};
            // Ozon: те же строки по дням, что в РНП (сом, доставленные, с рекламой Ozon)
            r[5].forEach(function (d) {
                var g = ob[d.nm_id] = ob[d.nm_id] || { n: 0, r: 0, cc: 0, ss: 0, real: 0, tt: 0, dl: 0, ls: 0, lc: 0, st: 0, pn: 0, ad: 0 };
                g.n += num(d.sales_count); g.r += num(d.returns_count); g.cc += num(d.cancels_count); g.ss += num(d.sales_sum); g.real += num(d.realization); g.tt += num(d.to_transfer); g.dl += num(d.delivery_sum); g.st += num(d.storage_sum); g.pn += num(d.penalty_sum) + num(d.deduction_sum); g.ad += num(d.ad_charged);
            });
            r[4].forEach(function (a) { rows.push({ nm_id: a.nm_id, name: a.name, card_title: a.card_title, photo_url: a.photo_url, cost_price: a.cost_price, agg: ob[a.nm_id] || null, oz: 1 }); });
            S.rows = rows; S.tax = TX.at(TX.rule(op), TX.today());
            var keep = function () { try { root.localStorage.setItem(key(), JSON.stringify({ rows: rows, tax: S.tax })); } catch (e) { /* память полна */ } };
            keep(); paint();
            // Товар без продаж считаем по его цене. «Цены» на этом устройстве ещё не открывали: берём её у WB сами, строки добавятся тихо
            var ask = rows.filter(function (x) { return !x.oz && !(x.price > 0) && !(x.agg && x.agg.ss > 0); }).map(function (x) { return Number(x.nm_id); }), got = {};
            if (!ask.length || typeof root.callWbProxy !== 'function') return;
            for (var i = 0; i < ask.length; i += 200) { var pg = await Promise.resolve(root.callWbProxy('prices_get', { nmIds: ask.slice(i, i + 200) }, cab)).catch(function () { return null; }); ((pg && pg.items) || []).forEach(function (t) { got[t.nmID] = Math.round(num(t.discounted)); }); }
            if (my !== S.token || !Object.keys(got).length) return;
            rows.forEach(function (x) { if (!x.oz && got[x.nm_id] > 0) x.price = got[x.nm_id]; }); keep(); paint();
        } catch (e) { if (root.console) console.warn('[nr-unit]', e && e.message); if (my === S.token && !S.rows) { S.rows = []; S.err = true; paint(); } }
    }

    /* ───────── РИСОВАНИЕ ───────── */
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function f(v) { return Math.round(num(v)).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' '); }
    function f1(v) { return (Math.round(num(v) * 10) / 10).toLocaleString('ru-RU'); }
    function photo(a) { var u = a && a.photo_url ? String(a.photo_url).replace('/images/big/', '/images/c246x328/') : ''; if (!u && a && !a.oz) try { u = root.RNP.wbPhotoUrl(a.nm_id, 'c246x328') || ''; } catch (e) { /* без фото */ } return u ? '<img src="' + esc(u) + '" alt="" loading="lazy" decoding="async">' : '<i class="un-np"></i>'; }
    function pane() { return doc.getElementById('rnp-unit-pane'); }
    function dims(x) { var v = litres(x); return x.oz ? 'Ozon' : v ? [x.dim_l_cm, x.dim_w_cm, x.dim_h_cm].map(f1).join('×') + ' см, ' + f1(v) + ' л' : 'нет габаритов'; }
    /** Полоса «из чего цена»: расходы серым, остаток зелёным. В минусе расходы занимают всю полосу. */
    function bar(u) { var t = Math.max(u.price, u.sum) || 1; return '<span class="un-bar">' + ITEMS.map(function (i) { var w = Math.max(0, num(u[i[0]])) / t * 100; return w > 0.4 ? '<i class="' + i[0] + '" style="width:' + w.toFixed(1) + '%" title="' + i[1] + ' ' + f(u[i[0]]) + '"></i>' : ''; }).join('') + (u.profit > 0 ? '<i class="up" style="width:' + (u.profit / t * 100).toFixed(1) + '%" title="Остаётся ' + f(u.profit) + '"></i>' : '') + '</span>'; }
    function tail(u) { var c = u.costNo ? '' : u.profit < 0 ? ' neg' : ' pos'; return '<span class="un-p' + c + '">' + (u.costNo ? 'нет себеса' : f(u.profit)) + '</span><span class="un-m' + c + '">' + (u.costNo ? '' : f1(u.margin) + '%') + '</span>'; }
    /** Пустые колонки (налог выключен, расходов на штуку нет) не показываем */
    function cols() { return S.cols || ITEMS; }
    var FEW = 5; // меньше выкупов: реклама и удержания на штуку скачут, это не юнит-экономика товара
    function few(u) { return !u.guess && u.net < FEW; }
    function line(u) { return '<span class="un-c" data-l="Цена"><b>' + f(u.price) + '</b></span>' + bar(u) + cols().map(function (i) { return '<span class="un-e">' + (num(u[i[0]]) ? f(u[i[0]]) : '') + '</span>'; }).join('') + tail(u); }
    function head() { return '<div class="un-r un-h"><span>На 1 выкупленную, сом</span><span>Цена</span><span>Из чего цена</span>' + cols().map(function (i) { return '<span title="' + esc(i[0] === 'log' ? (S.mode === 'fact' ? 'Из финотчёта WB' : 'По литражу карточки и проценту выкупа') : i[2]) + '">' + i[1] + '</span>'; }).join('') + '<span>Остаётся</span><span title="Остаётся ÷ цена. В РНП и ABC маржа считается от «К перечислению», поэтому там процент выше">% от цены</span></div>'; }
    function det(x, u) {
        var how = u.logD == null ? (x.oz ? 'Логистика по начислениям Ozon.' : 'Габаритов нет в карточке WB, логистика из отчёта.') :
            f1(u.litres) + ' л: одна доставка ' + f(u.one) + ' сом. На 1 выкупленную приходится ' + f1(u.out) + ' доставки' + (u.ret > 0.05 ? ' и ' + f1(u.ret) + ' возврата' : '') + ', выкупают ' + f(100 / u.out) + '%.' + (u.logF != null ? ' По отчёту WB вышло ' + f(u.logF) + ' сом.' : '');
        return '<div class="un-d"><dl>' + '<div class="t"><dt>Цена</dt><dd>' + f(u.price) + '</dd></div>' + ITEMS.map(function (i) { var v = num(u[i[0]]); return '<div><dt>' + i[1] + '</dt><dd>' + (v ? '−' + f(v) : '0') + '<small>' + (u.price > 0 && v ? f1(v / u.price * 100) + '%' : '') + '</small></dd></div>'; }).join('') + '<div class="t"><dt>Остаётся</dt><dd class="' + (u.profit < 0 ? 'neg' : 'pos') + '">' + f(u.profit) + '<small>' + f1(u.margin) + '%</small></dd></div></dl>' +
            '<div class="un-how"><p>' + how + '</p>' + (u.guess ? '<p>Выкупов за ' + DAYS + ' дней нет: комиссия, хранение и реклама взяты средние по кабинету.</p>' : '<p>Посчитано по ' + f(u.net) + ' выкупленным за ' + DAYS + ' дней.</p>') + '<label>Если цена <input type="text" inputmode="numeric" data-try="' + x.nm_id + '" value="' + Math.round(u.price) + '" aria-label="Своя цена"> сом, остаётся <b data-res="' + x.nm_id + '">' + f(u.profit) + '</b></label></div></div>';
    }
    /** Своя цена: комиссия, налог и реклама идут процентом от цены, остальное не меняется */
    function tryPrice(u, p) { var k = u.price > 0 ? (u.comm + u.tax + u.ads) / u.price : 0; return p - p * k - u.log - u.stor - u.cost - u.other; }
    function model() {
        if (!S.rows) return null;
        var c = calib(S.rows.filter(function (x) { return !x.oz; }), (rd('nr_wb_tariff_v1') || {}).body), has = function (x) { return x.oz || !root.NrStrip || root.NrStrip.has('unit', x.nm_id); }, by = {};
        var list = S.rows.filter(has).map(function (x) { var u = unit(x, c, S.tax); return u && { x: x, u: close(u, S.mode) }; }).filter(Boolean);
        list.forEach(function (o) { by[o.x.nm_id] = o; });
        var gs = (root.NrStrip ? root.NrStrip.groups('unit') : []).map(function (g) { return { name: g.name, l: g.items.map(function (a) { var o = by[a.nm_id]; delete by[a.nm_id]; return o; }).filter(Boolean) }; });
        var rest = list.filter(function (o) { return by[o.x.nm_id]; }), oz = rest.filter(function (o) { return o.x.oz; }), wb = rest.filter(function (o) { return !o.x.oz; });
        if (wb.length) gs.push({ name: gs.length ? 'Остальное' : 'Все артикулы', l: wb }); if (oz.length) gs.push({ name: 'Ozon', l: oz });
        gs = gs.filter(function (g) { return g.l.length; }); gs.forEach(function (g) { g.l.sort(function (a, b) { return b.u.net - a.u.net; }); g.u = mean(g.l.map(function (o) { return o.u; })); });
        return { list: list, groups: gs, all: mean(list.map(function (o) { return o.u; })), skip: S.rows.filter(has).length - list.length };
    }
    function skel() { var o = ''; for (var i = 0; i < 9; i++) o += '<div class="un-r"><span class="un-nm"><i class="un-np"></i><i class="nrs" style="width:120px;height:12px;border-radius:6px"></i></span>' + new Array(12).join('<span><i class="nrs" style="width:60%;height:12px;border-radius:6px"></i></span>') + '</div>'; return o; }
    function body() {
        var m = S.m = model(); S.cols = m && ITEMS.filter(function (i) { return i[0] !== 'tax' && i[0] !== 'other' || m.list.some(function (o) { return Math.round(num(o.u[i[0]])); }); });
        if (!m) return head() + skel();
        if (!m.list.length) return '<p class="un-no">' + (S.err ? 'Не удалось загрузить цифры, обновите страницу.' : 'Выкупов за ' + DAYS + ' дней нет, считать не из чего.') + '</p>';
        var one = m.groups.length === 1 || !!(root.NrStrip && root.NrStrip.selected('unit'));
        return head() + '<div class="un-r un-all"><span class="un-nm"><span><b>В среднем</b><small>остаётся с 1 штуки, сом</small></span></span>' + line(m.all) + '</div>' + m.groups.map(function (g) {
            var op = one || !!S.open[g.name];
            return '<button type="button" class="un-r un-g' + (few(g.u) ? ' few' : '') + '" data-g="' + esc(g.name) + '" aria-expanded="' + op + '"><span class="un-nm">' + photo(g.l[0].x) + '<span><b>' + esc(g.name) + '</b><small>' + g.l.length + ' арт.' + (few(g.u) ? ', мало выкупов: ' + f(g.u.net) : g.l[0].x.oz ? '' : ', ' + dims(g.l[0].x)) + '</small></span></span>' + line(g.u) + '</button>' + (op ? g.l.map(function (o) {
                var id = String(o.x.nm_id), on = S.det === id;
                return '<button type="button" class="un-r un-a' + (o.u.guess ? ' guess' : few(o.u) ? ' few' : '') + '" data-a="' + id + '" aria-expanded="' + on + '"><span class="un-nm">' + photo(o.x) + '<span><b>' + esc(o.x.name || o.x.nm_id) + '</b><small>' + dims(o.x) + (o.u.guess ? ', прикидка' : few(o.u) ? ', мало выкупов: ' + f(o.u.net) : '') + '</small></span></span>' + line(o.u) + '</button>' + (on ? det(o.x, o.u) : '');
            }).join('') : '');
        }).join('') + (m.skip ? '<p class="un-foot">' + 'Без цены и выкупов, не показаны: ' + m.skip + '</p>' : '');
    }
    function paint() {
        var p = pane(); if (!p || !doc.getElementById('tab-rnp').classList.contains('ru-on')) return;
        if (!p.querySelector('.un')) {
            p.innerHTML = '<div class="rps-row">' + root.NrRnpPrices.tabsHtml('unit') + '</div><div class="un"><div class="pn-seg un-mode" role="group" aria-label="Логистика"><button type="button" data-m="dims">Логистика по габаритам</button><button type="button" data-m="fact">По отчёту WB</button></div><div class="un-t"></div></div>';
            if (!p._un) { p._un = 1; p.addEventListener('click', click); p.addEventListener('input', input); }
        }
        if (root.NrStrip && S.cab) root.NrStrip.attach('unit', { bar: p.querySelector('.rps-row'), db: root.supabase, cabinetId: S.cab, onChange: relist, phone: true });
        relist();
    }
    function relist() {
        var p = pane(), t = p && p.querySelector('.un-t'); if (!t) return; var i = doc.activeElement; if (i && i.hasAttribute && i.hasAttribute('data-try') && t.contains(i)) return; // человек вводит свою цену
        [].forEach.call(p.querySelectorAll('[data-m]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-m') === S.mode)); });
        p.querySelector('.un-mode').hidden = S.mp === 'ozon'; t.innerHTML = body(); t.style.setProperty('--un-n', cols().length);
    }

    /* ───────── НАЖАТИЯ ───────── */
    function click(e) {
        var b = e.target.closest('[data-vw],[data-m],[data-g],[data-a]'); if (!b) return;
        if (b.hasAttribute('data-vw')) { root.NrRnpPrices.setView(b.getAttribute('data-vw')); return; }
        if (b.hasAttribute('data-m')) { S.mode = b.getAttribute('data-m'); try { root.localStorage.setItem('nr_un_mode', S.mode); } catch (er) { /* без памяти */ } }
        else if (b.hasAttribute('data-g')) { var g = b.getAttribute('data-g'); S.open[g] = b.getAttribute('aria-expanded') !== 'true'; }
        else { var a = b.getAttribute('data-a'); S.det = S.det === a ? '' : a; }
        if (doc.activeElement && doc.activeElement.blur && doc.activeElement.hasAttribute('data-try')) doc.activeElement.blur();
        relist();
    }
    function input(e) {
        var t = e.target, id = t.getAttribute && t.getAttribute('data-try'); if (!id || !S.m) return;
        var o = S.m.list.filter(function (x) { return String(x.x.nm_id) === id; })[0], v = num(String(t.value).replace(/\s/g, '').replace(',', '.')), r = pane().querySelector('[data-res="' + id + '"]'); if (!o || !r) return;
        var p = tryPrice(o.u, v); r.textContent = v > 0 ? f(p) : ''; r.className = p < 0 ? 'neg' : 'pos';
    }
    root.NrUnit.open = load; root.NrUnit.tryPrice = tryPrice;
    ['nr-mp-change', 'cabinet-changed'].forEach(function (n) { doc.addEventListener(n, function () { var t = doc.getElementById('tab-rnp'); if (n === 'cabinet-changed') { S.token++; S.rows = null; } if (t && t.classList.contains('ru-on') && t.classList.contains('active')) load(); }); });
})(typeof window !== 'undefined' ? window : globalThis);
