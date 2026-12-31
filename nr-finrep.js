/* РНП → «Финансовый отчёт» (от владельца, 23 декабря 2026, макет утверждён, «делай отчёт»): таблица «Прибыль» прямо на сайте.
 * Прошлые недели перенесены готовыми цифрами (fin_weeks.v), дальше всё собирается само из готовых дней (dash_fin_daily, fin_sales_daily),
 * операционные расходы вносятся здесь или у артикула в РНП (fin_expenses). Только Wildberries, как в таблице владельца.
 * Устройство: РАСЧЁТ (без сети, проверяется тестом) → ДАННЫЕ → ТАБЛИЦА → ОКНО РАСХОДА. */
(function (root) {
    'use strict';
    var TX = root.NrTax || (typeof require === 'function' ? require('./nr-tax.js') : null);
    var doc = root.document, LIVE = '2026-08-24';           // с этого понедельника дни на сайте полные
    var CAT = { give: 'Раздачи', ads: 'Реклама, внесённая вручную', art: 'Расходы артикулов', pay: 'Зарплата', rent: 'Аренда', misc: 'Прочие расходы' };
    var MN = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], MF = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

    /* ───── РАСЧЁТ ─────  v: [0 до СПП, 1 с СПП, 2 к перечислению, 3 логистика, 4 хранение, 5 приёмка, 6 штрафы, 7 удержания, 8 себестоимость, 9 шт, 10 из удержаний не продвижение («Джем» и прочее; в перенесённых неделях не выделено)] */
    function num(x) { return Number(x) || 0; }
    function shift(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
    function days(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1; }
    function monthEnd(d) { return new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10); }
    // Неделя отчёта: пн–вс, на стыке месяцев режется (так же WB делит отчёты)
    function weekEnd(d) { var w = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7, e = shift(d, 6 - w), m = monthEnd(d); return e < m ? e : m; }
    function add(a, b) { return a.map(function (x, i) { return x + (b[i] || 0); }); }
    function zero() { return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; }
    /** Дни недели a..b. Реклама стоит в тот день, когда её удержал WB (раз в неделю), дневной расход кампаний сюда не идёт. */
    function weekDays(a, b, by, sales, today) {
        var out = [];
        for (var d = a; d <= b && d <= today; d = shift(d, 1)) {
            var r = by[d] || {}, t = r.t || {}, s = sales[d] || [0, 0];
            out.push({ a: d, b: d, v: [num(s[0]), num(t.realization), num(t.to_transfer), num(t.delivery), num(t.storage), num(t.acceptance), num(t.penalty), num(t.deduction), num(r.c), num(s[1]), num(t.deduction) - num(r.adv)] });
        }
        return out;
    }
    /** Все недели: перенесённые готовыми, затем собранные из дней. Возвращает {w: недели, d: дни}. */
    function build(weeks, daily, sales, today) {
        var w = [], ds = [], paid = {}, last = '';
        weeks.forEach(function (x) { paid[x.a] = !!x.paid; if (x.v) { w.push({ a: x.a, b: x.b, v: x.v.map(num) }); if (x.b > last) last = x.b; } });
        w.sort(function (x, y) { return x.a < y.a ? -1 : 1; });
        for (var a = last && last >= LIVE ? shift(last, 1) : LIVE; a <= today;) {
            var b = weekEnd(a), l = weekDays(a, b, daily, sales, today);
            ds = ds.concat(l); w.push({ a: a, b: b, v: l.reduce(function (s, x) { return add(s, x.v); }, zero()) }); a = shift(b, 1);
        }
        w.forEach(function (x) { x.paid = !!paid[x.a]; });
        return { w: w, d: ds };
    }
    // Часть расхода, попавшая в a..b (разложенный расход делится поровну по дням)
    function part(e, a, b) {
        if (!e.d_to) return e.d >= a && e.d <= b ? num(e.amount) : 0;
        var f = e.d > a ? e.d : a, t = e.d_to < b ? e.d_to : b;
        return f > t ? 0 : num(e.amount) * days(f, t) / days(e.d, e.d_to);
    }
    function catOf(e) { return e.nm_id ? 'art' : e.cat; }
    function exp(list, a, b, cat) { return list.reduce(function (s, e) { return s + (!cat || catOf(e) === cat ? part(e, a, b) : 0); }, 0); }
    function calc(v, op, tax) { var out = v[2] - v[3] - v[4] - v[5] - v[6] - v[7], gr = out - v[8]; return { out: out, gr: gr, tax: tax, net: gr - tax - op }; }
    function columns(m, view, per, rule) {
        var tax = function (c) { return calc(c.v, 0, 0).out * TX.at(rule, c.a) / 100; };   // недели режутся по месяцам, ставка внутри недели одна
        if (view === 'd') return m.d.filter(function (c) { return c.a.slice(0, 7) === per; }).map(function (c) { return { a: c.a, b: c.b, v: c.v, h: String(+c.a.slice(8)), tax: tax(c) }; });
        var w = m.w.filter(function (c) { return per === 'all' || c.a.slice(0, 4) === per; }).map(function (c) { return { a: c.a, b: c.b, v: c.v, paid: c.paid, h: c.a === c.b ? dm(c.a) : dm(c.a) + '–' + dm(c.b), tax: tax(c) }; });
        if (view === 'w') return w;
        var o = {}, r = [];
        w.forEach(function (c) { var k = c.a.slice(0, 7), x = o[k]; if (!x) { x = o[k] = { a: k + '-01', b: monthEnd(k + '-01'), v: zero(), h: MN[+k.slice(5) - 1], tax: 0 }; r.push(x); } x.v = add(x.v, c.v); x.tax += c.tax; });
        return r;
    }
    // Штук в перенесённых неделях 2025 года нет: средний чек и прибыль на штуку считаем только по неделям, где они есть
    function withQty(cs) { return cs.filter(function (c) { return c.v[9]; }); }

    /* ───── ДАННЫЕ ───── */
    var S = { cab: '', view: 'w', per: '', hid: { pct: 0 }, raw: null, m: null, e: [], token: 0, arts: [], err: false, first: true, gone: {} };
    function sb() { return root.supabase; }
    function cabId() { var c = root.currentCabinetId; if (c) return c; try { return root.localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function lsGet(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch (e) { return null; } }
    function lsSet(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* места нет */ } }
    function toast(t, a, b) { try { root.NrUi.toast(t, a, b); } catch (e) { /* без тоста */ } }
    function today() { return new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10); }   // Бишкек
    function ok(r) { if (r && r.error) throw r.error; return (r && r.data) || []; }
    function pageAll(make) {
        var out = [], from = 0;
        return (function next() { return Promise.resolve(make().range(from, from + 999)).then(function (r) { var d = ok(r); out = out.concat(d); if (d.length < 1000) return out; from += 1000; return next(); }); })();
    }
    function useCab(cab) {
        if (S.cab === cab) return;
        S.cab = cab; S.m = null; S.raw = null; S.e = []; S.err = false; S.arts = []; S.loadE = null; S.token++;
        var c = lsGet('nr_fr_' + cab); if (c && c.w) { S.raw = c; S.e = c.e || []; S.arts = c.arts || []; S.m = build(c.w, c.d, c.s, today()); } else if (c && c.e) S.e = c.e;
    }
    /** Налог из настроек РНП, как в РНП и на дашборде: выключен или в эти даты не действует, значит строки нет. */
    function taxRule() { return S.raw && S.raw.tax || null; }
    function taxed(cs) { return !!cs.length && TX.any(taxRule(), cs[0].a, cs[cs.length - 1].b); }
    function remember() { lsSet('nr_fr_' + S.cab, Object.assign({}, S.raw || {}, { e: S.e, arts: S.arts })); }
    function changed() { if (visible()) draw(true); try { doc.dispatchEvent(new root.CustomEvent('nr-expenses')); } catch (e) { /* РНП обновится при следующем открытии */ } }
    function slim(e) { return { id: e.id, d: e.d, d_to: e.d_to, cat: e.cat, nm_id: e.nm_id, amount: e.amount, note: e.note || '', item: e.item || '', who: e.who || '', rub: e.rub || null, rate: e.rate || null }; }
    // База без новых граф: статью и контрагента кладём в комментарий, запись не теряем
    function plain(x) { return { d: x.d, d_to: x.d_to, cat: x.cat, nm_id: x.nm_id, amount: x.amount, note: [x.item, x.who, x.note].filter(Boolean).join(' · ') }; }
    // Расходы нужны и отчёту, и РНП, и дашборду, и «Логистике → Расходы»: один общий запрос
    function loadExpenses(cab, fresh) {   // внесённое или удалённое, пока ответ шёл, старым ответом не затираем
        useCab(cab); if (fresh && S.loadE && S.loadE.done) S.loadE = null; if (S.loadE || !sb()) return S.loadE || Promise.resolve();
        var my = S.token, t0 = Date.now();
        S.loadE = pageAll(function () { return sb().from('fin_expenses').select('*').eq('cabinet_id', cab).order('d').order('id'); }).then(function (l) {   // «*»: графы item, who, rub, rate есть не во всех копиях базы
            if (my !== S.token) return; var ids = {}; l = l.map(slim).filter(function (e) { ids[e.id] = 1; return !S.gone[e.id]; });
            var n = l.concat(S.e.filter(function (e) { return !ids[e.id] && (e.tmp || e.at >= t0); })), was = JSON.stringify(S.e); S.e = n; if (S.loadE) S.loadE.done = true; if (JSON.stringify(n) !== was) { remember(); changed(); }
        });
        S.loadE.catch(function () { if (my === S.token) S.loadE = null; });
        return S.loadE;
    }
    function load() {
        var cab = cabId(); if (!cab || !sb()) return;
        useCab(cab); draw(); var my = S.token; S.loadE = null;
        Promise.all([
            pageAll(function () { return sb().from('fin_weeks').select('a,b,paid,v').eq('cabinet_id', cab).order('a'); }),
            pageAll(function () { return sb().from('dash_fin_daily').select('d,cost_wb,adv:wb->adv,tot:wb->tot').eq('cabinet_id', cab).gte('d', LIVE).order('d'); }),
            pageAll(function () { return sb().from('fin_sales_daily').select('d,base,qty').eq('cabinet_id', cab).gte('d', LIVE).order('d'); }),
            loadExpenses(cab),
            readArts(cab),
            Promise.resolve(sb().from('rnp_settings').select('options').eq('cabinet_id', cab).maybeSingle()).then(function (r) { if (r.error) throw r.error; return r.data && r.data.options || {}; })
        ]).then(function (r) {
            if (my !== S.token) return;
            var d = {}, s = {}, K = ['realization', 'to_transfer', 'delivery', 'storage', 'acceptance', 'penalty', 'deduction'];
            r[1].forEach(function (x) { var t = {}; K.forEach(function (k) { if (x.tot && num(x.tot[k])) t[k] = num(x.tot[k]); }); d[String(x.d).slice(0, 10)] = { c: num(x.cost_wb), adv: num(x.adv), t: t }; });
            r[2].forEach(function (x) { s[String(x.d).slice(0, 10)] = [num(x.base), num(x.qty)]; });
            setArts(r[4]);
            S.raw = { w: r[0], d: d, s: s, tax: TX.rule(r[5]) }; S.err = false; S.m = build(r[0], d, s, today()); remember(); draw(true);
        }).catch(function (e) { if (my !== S.token) return; root.console && root.console.warn('[Финотчёт]', e && e.message); if (!S.m) { S.err = true; draw(); } });
    }
    /** Сумма расходов за даты для РНП: nm число = артикул, список = группа, null = весь кабинет. */
    function sum(from, to, nm) {
        var set = nm == null ? null : [].concat(nm).map(String);
        return S.e.reduce(function (s, e) { return s + (!set || (e.nm_id && set.indexOf(String(e.nm_id)) >= 0) ? part(e, from, to) : 0); }, 0);
    }
    /** Куда ушли расходы за даты: own по статьям (артикула, группы или всего кабинета), shared общие расходы кабинета, которые в группу не входят. */
    function split(from, to, nm) {
        var set = nm == null ? null : [].concat(nm).map(String), r = { own: {}, shared: 0 };
        S.e.forEach(function (e) {
            var v = part(e, from, to), k = e.item || (e.nm_id ? 'Расходы артикулов' : CAT[e.cat]) || 'Прочее'; if (!v) return;
            if (!set || e.nm_id && set.indexOf(String(e.nm_id)) >= 0) r.own[k] = (r.own[k] || 0) + v; else if (!e.nm_id) r.shared += v;
        });
        return r;
    }
    function readArts(cab) { return pageAll(function () { return sb().from('rnp_articles').select('nm_id,name').eq('cabinet_id', cab).eq('is_active', true).order('nm_id'); }); }
    function setArts(l) { S.arts = l.filter(function (a) { return a.nm_id > 0; }).map(function (a) { return [a.nm_id, a.name || String(a.nm_id)]; }).sort(function (x, y) { return String(x[1]).localeCompare(String(y[1]), 'ru'); }); }
    /** Артикулы для выбора «Куда записать», если отчёт ещё не открывали. */
    function loadArts(cab) { useCab(cab); var my = S.token; if (S.arts.length || !sb()) return Promise.resolve(); return readArts(cab).then(function (l) { if (my === S.token) { setArts(l); remember(); } }); }
    function saveExpense(x) {
        var cab = S.cab, row = Object.assign({ id: 'tmp' + Date.now() + Math.random(), tmp: 1 }, x); S.e = S.e.concat(row); changed();
        var put = function (v) { return Promise.resolve(sb().from('fin_expenses').insert(Object.assign({ cabinet_id: cab }, v)).select('id').single()); };
        return put(x).then(function (r) { return r.error && r.error.code === 'PGRST204' ? put(plain(x)) : r; }).then(function (r) {
            if (r.error) throw r.error; if (cab !== S.cab) return; row.id = r.data.id; row.at = Date.now(); delete row.tmp; remember(); if (doc.getElementById('frp-ov')) items();
        }).catch(function () { if (cab === S.cab) { S.e = S.e.filter(function (e) { return e !== row; }); changed(); } toast('error', 'Расход не сохранился', 'Внесите его ещё раз.'); });
    }
    function dropExpense(id) {
        var row = S.e.filter(function (e) { return e.id === id; })[0], cab = S.cab; if (!row || row.tmp) return;
        S.gone[id] = 1; S.e = S.e.filter(function (e) { return e !== row; }); items(); changed();
        Promise.resolve(sb().from('fin_expenses').delete().eq('id', id).select('id')).then(function (r) { if (r.error || !(r.data || []).length) throw new Error('no'); if (cab === S.cab) remember(); })
            .catch(function () { delete S.gone[id]; if (cab === S.cab) { S.e = S.e.concat(row); changed(); } toast('error', 'Расход не удалился', 'Попробуйте ещё раз.'); });
    }
    function setPaid(a) {
        var c = S.m && S.m.w.filter(function (x) { return x.a === a; })[0], cab = S.cab; if (!c) return;
        c.paid = !c.paid; draw(true); var now = c.paid;
        Promise.resolve(sb().from('fin_weeks').upsert({ cabinet_id: cab, a: c.a, b: c.b, paid: now }, { onConflict: 'cabinet_id,a' })).then(function (r) { if (r.error) throw r.error;
            if (cab !== S.cab || !S.raw) return; var w = S.raw.w.filter(function (x) { return x.a === a; })[0]; if (w) w.paid = now; else S.raw.w.push({ a: c.a, b: c.b, paid: now, v: null }); remember(); })
            .catch(function () { if (cab === S.cab) { c.paid = !now; draw(true); } toast('error', 'Отметка не сохранилась', 'Нажмите ещё раз.'); });
    }

    /* ───── ТАБЛИЦА ───── */
    function nf(x) { var v = Math.round(x) || 0; return (v < 0 ? '−' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+$)/g, '\u00a0'); }
    function pc(x) { return isFinite(x) ? (x * 100).toFixed(1).replace('.', ',').replace('-', '−') + '%' : ''; }
    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt() + ';'; }); }
    function dm(s) { return s.slice(8) + '.' + s.slice(5, 7); }
    function dmy(s) { return dm(s) + '.' + s.slice(0, 4); }
    function V(i) { return function (c) { return c.v[i]; }; }
    function share(f) { return function (c) { return c.v[0] > 0 ? f(c) / c.v[0] : null; }; /* возвратов больше продаж: процент от минуса врал («маржа 177%» при убытке) */ }
    // [вид строки, раздел, название, формула, формат]: s раздел, k итог, n чистая прибыль, e расход (вводится)
    var ROWS = [
        ['s', 'inc', 'Продажи'], ['', 'inc', 'Продажи до СПП', V(0)], ['', 'inc', 'Продажи с СПП', V(1)], ['', 'inc', 'Продано, шт', function (c) { return c.v[9] || null; }], ['', 'inc', 'Средний чек', function (c) { return c.v[9] ? c.v[0] / c.v[9] : null; }, 'q'],
        ['s', 'wb', 'Расходы Wildberries'], ['', 'wb', 'Комиссия', function (c) { return c.v[0] - c.v[2]; }], ['', 'wb', 'Логистика', V(3)], ['', 'wb', 'Хранение', V(4)], ['', 'wb', 'Приёмка', V(5)], ['', 'wb', 'Штрафы', V(6)], ['', 'wb', 'Продвижение (реклама)', function (c) { return c.v[7] - (c.v[10] || 0); }], ['', 'wb', '«Джем» и прочие удержания', V(10)],
        ['k', '', 'К выводу на счёт', function (c) { return c.k.out; }], ['', '', 'Себестоимость', V(8)], ['k', '', 'Валовая прибыль', function (c) { return c.k.gr; }, 'pm'],
        ['s', 'op', 'Операционные расходы']].concat(Object.keys(CAT).map(function (k) { return ['e', 'op', CAT[k], k]; }), [
        ['k', '', 'Всего операционных', function (c) { return c.op; }], ['', '', 'Налог', function (c) { return c.k.tax; }, 'tax'],
        ['n', '', 'ЧИСТАЯ ПРИБЫЛЬ', function (c) { return c.k.net; }, 'pm'],
        ['s', 'pct', 'Проценты от продаж до СПП'], ['', 'pct', 'Маржинальность', share(function (c) { return c.k.gr; }), '%c'], ['', 'pct', 'Рентабельность к себестоимости', function (c) { return c.v[8] > 0 ? c.k.gr / c.v[8] : null; }, '%c'],
        ['', 'pct', 'Комиссия', share(function (c) { return c.v[0] - c.v[2]; }), '%'], ['', 'pct', 'Логистика', share(V(3)), '%'], ['', 'pct', 'Хранение', share(V(4)), '%'], ['', 'pct', 'Реклама (ДРР)', share(function (c) { return c.v[7] - (c.v[10] || 0); }), '%'],
        ['', 'pct', 'Все услуги WB', share(function (c) { return c.v[0] - c.k.out; }), '%'], ['', 'pct', 'Себестоимость', share(V(8)), '%'], ['', 'pct', 'Валовая прибыль на 1 шт', function (c) { return c.v[9] ? c.k.gr / c.v[9] : null; }, 'q']]);
    function visible() { var t = doc && doc.getElementById('tab-rnp-finrep'); return !!t && t.classList.contains('active'); }
    function months() { var o = []; for (var d = LIVE.slice(0, 8) + '01', t = today(); d <= t; d = shift(monthEnd(d), 1)) o.push(d.slice(0, 7)); return o.slice(-5); }
    function periods() { return S.view === 'd' ? months().map(function (m) { return [m, MN[+m.slice(5) - 1]]; }) : years().map(function (y) { return [y, y]; }).concat([['all', 'Всё']]); }
    function years() { var y = {}; ((S.m || {}).w || []).forEach(function (c) { y[c.a.slice(0, 4)] = 1; }); y[today().slice(0, 4)] = 1; return Object.keys(y).sort().reverse(); }
    /** Новый год начался, а отчётов ещё нет: открываем прошлый год, а не пустую таблицу. */
    function lastYear(ps, w) { var f = ps.filter(function (p) { return w.some(function (c) { return c.a.slice(0, 4) === p[0] && c.v[0]; }); })[0]; return (f || ps[0])[0]; }
    function total(cs) { var t = { v: cs.reduce(function (s, c) { return add(s, c.v); }, zero()), op: 0, tax: 0 }; cs.forEach(function (c) { t.op += c.op; t.tax += c.tax; }); t.k = calc(t.v, t.op, t.tax); return t; }
    /** Неделя идёт или только закончилась, а рекламу WB ещё не списал: вместо «0» пишем «ещё нет», прибыль пока без неё. */
    function adWait(c) { return S.view === 'w' && c.v[1] > 0 && !Math.round(c.v[7] - (c.v[10] || 0)) && c.b >= shift(today(), -7); }
    function tableHtml(cs, wait) {
        var g = '', i = 0, sk = '<i class="nr-skel frp-w"></i>', tot = total(cs), q = total(withQty(cs));
        while (i < cs.length) { var n = S.view === 'm' ? 4 : 7, k = cs[i].a.slice(0, n), j = i; while (j < cs.length && cs[j].a.slice(0, n) === k) j++; g += '<th class="m" colspan="' + (j - i) + '">' + (n === 4 ? k : MF[+k.slice(5) - 1] + ' ' + k.slice(0, 4)) + '</th>'; i = j; }
        var h = '<thead><tr><th class="l"></th><th class="t"></th>' + g + '</tr><tr><th class="l">Показатель</th><th class="t">ИТОГ</th>' + cs.map(function (c) { return S.view === 'w' ? '<th title="Отчёт WB с ' + dmy(c.a) + ' по ' + dmy(c.b) + '">' + c.h + '</th>' : '<th>' + c.h + '</th>'; }).join('') + '</tr></thead><tbody>';
        if (S.view === 'w') h += '<tr><td class="l">Выплачено</td><td class="t"></td>' + cs.map(function (c) { return '<td><button type="button" class="frp-ok" data-pd="' + c.a + '" aria-pressed="' + !!c.paid + '" aria-label="Выплачено, неделя с ' + dm(c.a) + '">' + (c.paid ? '✓' : '') + '</button></td>'; }).join('') + '</tr>';
        ROWS.forEach(function (r) {
            var kind = r[0], sec = r[1], f = r[3], t = r[4];
            if (kind === 's') { h += '<tr class="s"><td class="l"><button type="button" data-s="' + sec + '" aria-expanded="' + !S.hid[sec] + '">' + (S.hid[sec] ? '▸' : '▾') + ' ' + r[2] + '</button></td><td class="t"></td><td colspan="' + cs.length + '"></td></tr>'; return; }
            if (sec && S.hid[sec] || t === 'tax' && !taxed(cs)) return;
            if (kind === 'e') {
                var all = cs.reduce(function (s, c) { return s + exp(S.e, c.a, c.b, f); }, 0);
                if (f === 'ads' && !all) return;   // пополнения рекламы приходят сами из отчёта WB («Продвижение»), вручную не вносим, иначе вычтутся дважды
                h += '<tr class="e"><td class="l">' + r[2] + '</td><td class="t">' + (all ? nf(all) : '') + '</td>' + cs.map(function (c) { var v = exp(S.e, c.a, c.b, f); return '<td class="c"><button type="button" data-e="' + f + '" data-a="' + c.a + '" data-b="' + c.b + '"' + (v ? '' : ' class="z"') + ' aria-label="' + r[2] + ', ' + dm(c.a) + '">' + (v ? nf(v) : '+') + '</button></td>'; }).join('') + '</tr>'; return;
            }
            var cell = function (v) { return v == null || !isFinite(v) ? '' : t && t[0] === '%' ? pc(v) : nf(v); }, cl = function (v) { return (t === 'pm' || t === '%c') && v ? (v < 0 ? ' r' : ' g') : ''; }, tv = f(t === 'q' ? q : tot);
            h += '<tr class="' + kind + '"><td class="l" title="' + r[2] + '">' + r[2] + '</td><td class="t' + (wait ? '' : cl(tv)) + '">' + (wait ? sk : cell(tv)) + '</td>' + cs.map(function (c) { var v = wait ? null : f(c); return '<td class="' + cl(v).trim() + '">' + (wait ? sk : (r[2] === 'Продвижение (реклама)' || r[2] === 'Реклама (ДРР)') && adWait(c) ? '<span class="frp-wt" title="WB спишет рекламу одной суммой за неделю, прибыль пока без неё">ещё нет</span>' : cell(v)) + '</td>'; }).join('') + '</tr>';
        });
        return h + '</tbody>';
    }
    function pills(tot, wait, tax) {
        var p = function (n, v, c) { return '<span>' + n + '<b class="' + (c || '') + '">' + (wait ? '<i class="nr-skel frp-w"></i>' : v) + '</b></span>'; };
        return p('Чистая прибыль', nf(tot.k.net), tot.k.net < 0 ? 'r' : 'g') + p('Продажи', nf(tot.v[0])) + p('К выводу', nf(tot.k.out)) + p('Операционные', nf(tot.op)) + (tax ? p('Налог', nf(tot.k.tax)) : '') + p('Чистая маржа', tot.v[0] ? pc(tot.k.net / tot.v[0]) : '');
    }
    function seg(id, list, cur) { return '<div class="frp-sw" data-g="' + id + '">' + list.map(function (x) { return '<button type="button" data-k="' + x[0] + '" aria-pressed="' + (x[0] === cur) + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
    function draw(keep) {
        var host = doc && doc.getElementById('frp-host'); if (!host) return;
        if (!host.firstElementChild) { host.innerHTML = '<div class="frp-top"></div><div class="frp-pills"></div><div class="frp-box" tabindex="0" role="region" aria-label="Финансовый отчёт"><table class="frp-t"></table></div>'; host.addEventListener('click', onClick); keep = false; }
        var ps = periods(); if (S.auto || !ps.some(function (p) { return p[0] === S.per; })) { S.per = S.view === 'd' ? ps[ps.length - 1][0] : lastYear(ps, (S.m || {}).w || []); S.auto = !S.m; }
        var wait = !S.m, m = S.m || build([], {}, {}, today()), cs = columns(m, S.view, S.per, taxRule()), box = host.querySelector('.frp-box'), x = box.scrollLeft, y = box.scrollTop;
        host.querySelector('.frp-top').innerHTML = seg('view', [['d', 'Дни'], ['w', 'Недели'], ['m', 'Месяцы']], S.view) + seg('per', ps, S.per) + '<button type="button" class="frp-add">+ Расход</button>';
        if (S.err) { box.classList.remove('wait'); host.querySelector('.frp-pills').innerHTML = ''; box.innerHTML = '<div class="frp-err">Отчёт не загрузился. <button type="button" data-retry>Повторить</button></div>'; return; }
        if (!box.querySelector('.frp-t')) box.innerHTML = '<table class="frp-t"></table>';
        cs.forEach(function (c) { c.op = exp(S.e, c.a, c.b); c.k = calc(c.v, c.op, c.tax); });
        host.querySelector('.frp-pills').innerHTML = pills(total(cs), wait, taxed(cs));
        box.classList.toggle('wait', wait); var tb = box.querySelector('.frp-t'); tb.innerHTML = tableHtml(cs, wait);
        // Граница между месяцами: линия слева у первой колонки месяца
        if (S.view === 'w') Array.prototype.forEach.call(tb.rows, function (tr) { if (tr.cells.length === cs.length + 2) cs.forEach(function (c, i) { if (i && c.a.slice(0, 7) !== cs[i - 1].a.slice(0, 7)) tr.cells[i + 2].classList.add('mb'); }); });
        if (keep && !S.first) { box.scrollLeft = x; box.scrollTop = y; } else { box.scrollLeft = 1e6; if (!keep) box.scrollTop = 0; }
        if (!wait) S.first = false;
    }
    function onClick(e) {
        var b = e.target.closest('button'); if (!b) return; var g = b.closest('.frp-sw');
        if (g) { S[g.getAttribute('data-g')] = b.getAttribute('data-k'); S.first = true; S.auto = false; lsSet('nr_fr_view', { v: S.view, p: S.per }); draw(); return; }
        if (b.hasAttribute('data-retry')) { S.err = false; draw(); load(); return; }
        if (b.classList.contains('frp-add')) { openDlg({}); return; }
        if (b.hasAttribute('data-s')) { var s = b.getAttribute('data-s'); S.hid[s] = S.hid[s] ? 0 : 1; draw(true); return; }
        if (b.hasAttribute('data-pd')) { setPaid(b.getAttribute('data-pd')); return; }
        if (b.hasAttribute('data-e')) openDlg({ cat: b.getAttribute('data-e'), a: b.getAttribute('data-a'), b: b.getAttribute('data-b') });
    }

    /* ───── ОКНО РАСХОДА ───── (его же открывает РНП: openDlg({cat:'art', nm, a, b})) */
    var D = null;
    function chips(name, list, cur) { return '<div class="frp-ch" data-c="' + name + '">' + list.map(function (x) { return '<button type="button" data-k="' + x[0] + '" aria-pressed="' + (x[0] === cur) + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
    function closeDlg() { var o = doc.getElementById('frp-ov'); if (o) o.remove(); D = null; doc.removeEventListener('keydown', onKey, true); }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeDlg(); } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); submit(); } }
    function items() {
        var h = doc.querySelector('#frp-ov .frp-its'); if (!h || !D) return;
        var l = D.a ? S.e.filter(function (e) { return part(e, D.a, D.b) > 0 && (!D.cat || catOf(e) === D.cat) && (!D.nm || String(e.nm_id) === String(D.nm)); }) : [];
        h.innerHTML = l.map(function (e) { var a = S.arts.filter(function (x) { return String(x[0]) === String(e.nm_id); })[0]; return '<div class="frp-it"><span>' + esc([dm(e.d) + (e.d_to ? '–' + dm(e.d_to) : ''), e.item || CAT[e.cat], a && a[1], e.who, e.note].filter(Boolean).join(' · ')) + '</span><b>' + nf(num(e.amount)) + '</b><button type="button" data-x="' + esc(e.id) + '" aria-label="Удалить расход ' + nf(num(e.amount)) + '"' + (e.tmp ? ' disabled' : '') + '>×</button></div>'; }).join('');
    }
    function openDlg(o) {
        closeDlg(); useCab(cabId()); var t = today();
        D = { cat: o.cat || '', a: o.a, b: o.b, nm: o.nm || '', c: o.cat && o.cat !== 'art' && o.cat !== 'ads' ? o.cat : 'misc', how: 'one' };
        var arts = S.arts.slice(); if (o.nm && !arts.some(function (a) { return String(a[0]) === String(o.nm); })) arts.unshift([o.nm, o.name || o.nm]);
        var pre = o.nm || (o.cat === 'art' && arts[0] ? arts[0][0] : ''), ov = doc.createElement('div'); ov.className = 'tkb-ov'; ov.id = 'frp-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="tkb-md frp-md" role="dialog" aria-modal="true" aria-label="Расход"><h3>' + (o.a ? (o.a === o.b ? dm(o.a) : dm(o.a) + ' – ' + dm(o.b)) : 'Новый расход') + '</h3><div class="frp-its"></div>' +
            '<label for="frp-sum">Сумма, сом</label><input id="frp-sum" inputmode="decimal" autocomplete="off" placeholder="0">' +
            '<label>Статья</label>' + chips('c', Object.keys(CAT).filter(function (k) { return k !== 'art' && k !== 'ads'; }).map(function (k) { return [k, CAT[k]]; }), D.c) +
            '<label for="frp-art">К чему относится</label><select id="frp-art"><option value="">Общий расход кабинета</option>' + arts.map(function (a) { return '<option value="' + esc(a[0]) + '"' + (String(a[0]) === String(pre) ? ' selected' : '') + '>' + esc(a[1]) + '</option>'; }).join('') + '</select>' +
            '<label for="frp-day">Дата</label><input id="frp-day" type="date" value="' + (o.b ? (o.b > t && o.a <= t ? t : o.b) : t) + '"><label>Как учесть</label>' + chips('how', [['one', 'В этот день'], ['month', 'Разложить на месяц']], 'one') +
            '<label for="frp-note">Комментарий</label><input id="frp-note" autocomplete="off" maxlength="200" placeholder="Необязательно"><div class="frp-go"><button type="button" data-no>Отмена</button><button type="button" class="p" data-yes>Сохранить</button></div></div>';
        ov.addEventListener('click', function (e) {
            if (e.target === ov) { closeDlg(); return; } var b = e.target.closest('button'), g; if (!b) return;
            if ((g = b.closest('.frp-ch'))) { D[g.getAttribute('data-c')] = b.getAttribute('data-k'); Array.prototype.forEach.call(g.children, function (x) { x.setAttribute('aria-pressed', x === b); }); }
            else if (b.hasAttribute('data-x')) dropExpense(b.getAttribute('data-x')); else if (b.hasAttribute('data-no')) closeDlg(); else if (b.hasAttribute('data-yes')) submit();
        });
        doc.body.appendChild(ov); doc.addEventListener('keydown', onKey, true); items(); doc.getElementById('frp-sum').focus();
    }
    function submit() {
        var g = function (i) { return doc.getElementById(i).value; }, s = parseFloat(g('frp-sum').replace(/[\s\u00a0]/g, '').replace(',', '.')), d = g('frp-day'), nm = g('frp-art');
        if (!(s > 0)) { doc.getElementById('frp-sum').focus(); toast('error', 'Укажите сумму'); return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < '2025-01-01') { toast('error', 'Выберите дату'); return; }
        var mon = D.how === 'month', x = { d: mon ? d.slice(0, 8) + '01' : d, d_to: mon ? monthEnd(d) : null, cat: D.c, nm_id: nm ? Number(nm) : null, amount: Math.round(s * 100) / 100, note: g('frp-note').trim() };
        closeDlg(); saveExpense(x); toast('success', nf(s) + ' сом · ' + CAT[x.cat]);
    }

    /* ───── СТРАНИЦА ───── */
    function open() {
        var v = lsGet('nr_fr_view'); if (v && S.first) { if (/^[dwm]$/.test(v.v)) S.view = v.v; S.per = v.p || S.per; }
        var cab = cabId(); if (cab) useCab(cab); draw();
        (function go(n) { if (!visible()) return; if (cabId() && sb()) load(); else if (n < 60) setTimeout(function () { go(n + 1); }, 300); })(0);
    }
    if (doc) doc.addEventListener('nr-tax', function (e) { if (S.raw && S.cab === cabId()) { S.raw.tax = e.detail; remember(); if (visible()) draw(true); } });
    if (doc) doc.addEventListener('cabinet-changed', function () { closeDlg(); if (visible()) { S.first = true; open(); } });
    root.NrFinRep = { lastYear: lastYear, cab: function () { return S.cab; }, open: open, dialog: openDlg, sum: sum, split: split, loadArts: loadArts, load: loadExpenses, save: saveExpense, drop: dropExpense, list: function () { return S.e; }, arts: function () { return S.arts; }, _build: build, _columns: columns, _calc: calc, _part: part, _exp: exp, _weekEnd: weekEnd };
    if (typeof module !== 'undefined') module.exports = root.NrFinRep;
})(typeof window !== 'undefined' ? window : globalThis);
