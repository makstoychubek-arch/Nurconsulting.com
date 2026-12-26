/* Телефон, дашборд: блок «Финансы» зеркалом WB | Ozon (владелец, 2 декабря 2026, макет «Финансы: зеркало WB и Ozon»).
   Строки в порядке РНП сверху вниз: Реализация, Комиссия, Логистика (с хранением), Штрафы, Прочие удержания, Реклама, К выводу, Себестоимость,
   Опер. прибыль. Слева WB, справа Ozon, полосы это доля от реализации своей площадки; внизу «Кто приносит больше прибыли».
   Формулы те же, что в РНП «Общий»: WB из итогов кабинета rnp_cabinet_totals и раскладки удержаний rnp_cabinet_fin_split (сом), Ozon из ozon_finance_daily
   (сом); себестоимость = (продажи − возвраты) × (себестоимость + прочие расходы) по артикулам; налог берётся из настроек РНП, если включён.
   Каркас лежит в dashboard.html (высота фиксирована), данные из кэша устройства сразу, свежие подставляются без перерисовки каркаса.
   Только телефон (на ПК блок скрыт, там карточки «Финансовый результат»). */
(function (root) {
    'use strict';
    var doc = root.document;
    var LABELS = { comm: 'Комиссия', logi: 'Логистика', pen: 'Штрафы', other: 'Прочие', ad: 'Реклама', tax: 'Налог', net: 'К выводу', cost: 'Себестоимость', profit: 'Опер. прибыль' };

    function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
    function nf(n) { var s = String(Math.abs(Math.round(num(n)))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return (n < 0 && Math.round(n) !== 0 ? '−' : '') + s; }
    function pc(v, t) { var x = t > 0 ? Math.abs(v) / t * 100 : 0; return (x > 0 && x < 0.05 ? '<0,1' : x.toFixed(1).replace('.', ',')) + '%'; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function sum(rows, k) { return (rows || []).reduce(function (s, r) { return s + num(r && r[k]); }, 0); }

    // ===== Чистые расчёты (проверяются тестом) =====
    /** WB: tot — строки rnp_cabinet_totals (по дням, сом), split — rnp_cabinet_fin_split (ded_adv), cost — себестоимость периода, taxPct — % налога. */
    function calcWb(tot, split, cost, taxPct) {
        var real = sum(tot, 'realization'), tt = sum(tot, 'to_transfer'), comp = sum(tot, 'compensation'), add = sum(tot, 'additional');
        var del = sum(tot, 'delivery'), stor = sum(tot, 'storage'), pen = sum(tot, 'penalty'), acc = sum(tot, 'acceptance'), ded = sum(tot, 'deduction');
        var adv = sum(split, 'ded_adv'), acq = sum(tot, 'acquiring');
        // Комиссия как в РНП: реализация − эквайринг − (к перечислению без компенсаций); эквайринг отдельно уходит в «Прочие».
        var comm = Math.max(0, real - acq - (tt - comp));
        var tax = num(taxPct) / 100 * real;
        var other = ded - adv - add - comp + acc + (real - (tt - comp) - comm);
        var net = tt + add - del - stor - pen - acc - ded - tax;
        return { real: real, comm: comm, logi: del + stor, pen: pen, other: other, ad: adv, tax: tax, net: net, cost: cost, profit: net - cost };
    }
    /** Ozon: rows — строки ozon_finance_daily (сом). К выводу = к перечислению − логистика − хранение − штрафы − удержания − реклама Ozon − налог. */
    function calcOz(rows, cost, taxPct) {
        var real = sum(rows, 'realization'), tt = sum(rows, 'to_transfer'), del = sum(rows, 'delivery_sum'), stor = sum(rows, 'storage_sum');
        var pen = sum(rows, 'penalty_sum'), ded = sum(rows, 'deduction_sum'), ad = sum(rows, 'ad_charged');
        var tax = num(taxPct) / 100 * real;
        var net = tt - del - stor - pen - ded - ad - tax;
        return { real: real, comm: Math.max(0, real - tt), logi: del + stor, pen: pen, other: ded, ad: ad, tax: tax, net: net, cost: cost, profit: net - cost };
    }
    /** Себестоимость: Σ (продажи − возвраты) × (себестоимость + прочие расходы) по артикулам. */
    function calcCost(rows, arts) {
        var by = {};
        (arts || []).forEach(function (a) { by[String(a.nm_id)] = num(a.cost_price) + (a.other_costs_unit != null && a.other_costs_unit !== '' ? num(a.other_costs_unit) : num(a.other_costs)); });
        return (rows || []).reduce(function (s, r) { return s + (num(r.sales_count) - num(r.returns_count)) * (by[String(r.nm_id)] || 0); }, 0);
    }
    /** Строки зеркала: [ключ, подпись, значение WB, значение Ozon, тип]; тип: real | cost | key | prof. */
    function rows(w, o) {
        var r = [['real', 'Реализация', w.real, o.real, 'real'], ['comm', LABELS.comm, -w.comm, -o.comm, 'cost'], ['logi', LABELS.logi, -w.logi, -o.logi, 'cost'], ['pen', LABELS.pen, -w.pen, -o.pen, 'cost'], ['other', LABELS.other, -w.other, -o.other, 'cost'], ['ad', LABELS.ad, -w.ad, -o.ad, 'cost']];
        if (w.tax || o.tax) r.push(['tax', LABELS.tax, -w.tax, -o.tax, 'cost']);
        r.push(['net', LABELS.net, w.net, o.net, 'key'], ['cost', LABELS.cost, -w.cost, -o.cost, 'cost']);
        if (w.opx) r.push(['opx', 'Расходы', -w.opx, 0, 'cost']);
        r.push(['profit', LABELS.profit, w.profit, o.profit, 'prof']);
        return r;
    }

    // ===== Отрисовка =====
    var S = { mode: 'som', data: null, key: '', cab: '', seq: 0, stale: false };
    function $(id) { return doc.getElementById(id); }
    function html(data) {
        var w = data.wb, o = data.oz, R = rows(w, o), hasO = !!data.hasOz;
        var h = '<div class="nrf-hd"><span class="nrf-t">Финансы · ' + esc(data.label || '') + '</span><span class="nrf-mini"><b data-fm="som" class="' + (S.mode === 'som' ? 'on' : '') + '">Сом</b><b data-fm="pct" class="' + (S.mode === 'pct' ? 'on' : '') + '">%</b></span></div>';
        h += '<div class="nrf-sides"><div class="nrf-s"><span class="nrf-nm"><i style="background:var(--wb,#8b3dff)"></i>Wildberries</span><span class="nrf-vl">' + nf(w.real) + '</span></div><div class="nrf-c">Реализация</div><div class="nrf-s nrf-r"><span class="nrf-nm">Ozon<i style="background:var(--oz,#005bff)"></i></span><span class="nrf-vl">' + (hasO ? nf(o.real) : '—') + '</span></div></div>';
        var pw = w.profit, po = o.profit, ps = pw + po, kw = w.net, ko = o.net, ks = kw + ko;
        R.forEach(function (r, i) {
            if (i === 0) return;
            var a = r[2], b = r[3], pa = w.real > 0 ? Math.abs(a) / w.real * 100 : 0, pb = o.real > 0 ? Math.abs(b) / o.real * 100 : 0;
            var key = r[4] === 'key' || r[4] === 'prof', cost = r[4] === 'cost', small = Math.max(pa, pb) < 0.5, bl = false, br = false;
            if (hasO && !small && a !== b) { if (cost) { bl = pa < pb; br = pb < pa; } else { bl = pa > pb; br = pb > pa; } }
            function vals(v, t, best, side, show) {
                if (!show) return '<div class="nrf-v"><b>—</b><u></u></div>';
                var main = S.mode === 'som' ? nf(v) : pc(v, t), sub = S.mode === 'som' ? pc(v, t) : nf(v), bb = '<b>' + main + '</b>', uu = '<u>' + sub + '</u>';
                return '<div class="nrf-v' + (best ? ' best' : '') + (r[4] === 'prof' ? ' gn' : '') + '">' + (side === 'l' ? bb + uu : uu + bb) + '</div>';
            }
            var shL = '', shR = '';
            if (hasO && (r[0] === 'net' || r[0] === 'profit') && ((r[0] === 'net' ? ks : ps) > 0)) {
                var s1 = (r[0] === 'net' ? kw / ks : pw / ps), s2 = 1 - s1;
                if (s1 >= 0 && s1 <= 1) { shL = '<span class="nrf-sh nrf-shl">' + Math.round(s1 * 100) + '% от общего</span>'; shR = '<span class="nrf-sh nrf-shr">' + Math.round(s2 * 100) + '% от общего</span>'; }
            }
            h += '<div class="nrf-row' + (key ? ' nrf-key' : '') + '"><div class="nrf-lc"><div class="nrf-bar"><i style="width:' + Math.min(pa * 1.8, 100).toFixed(1) + '%;background:var(--wb,#8b3dff);opacity:' + (cost ? '.5' : '1') + '"></i></div>' + vals(a, w.real, bl, 'l', true) + shL + '</div>' +
                '<div class="nrf-n">' + esc(r[1]) + '</div><div class="nrf-rc"><div class="nrf-bar"><i style="width:' + (hasO ? Math.min(pb * 1.8, 100).toFixed(1) : 0) + '%;background:var(--oz,#005bff);opacity:' + (cost ? '.5' : '1') + '"></i></div>' + vals(b, o.real, br, 'r', hasO) + shR + '</div></div>';
        });
        var tot = pw + po, wp = hasO && tot > 0 ? Math.max(0, Math.min(100, Math.round(pw / tot * 100))) : 100;
        var allReal = w.real + o.real, marg = allReal > 0 ? tot / allReal * 100 : 0;
        h += '<div class="nrf-who"><div class="nrf-wt"><span>' + (hasO ? 'Кто приносит больше прибыли' : 'Опер. прибыль') + '</span><span>' + nf(tot) + ' сом</span></div>' +
            '<div class="nrf-sp"><i style="width:' + wp + '%;background:var(--wb,#8b3dff)"></i><i style="width:' + (100 - wp) + '%;background:var(--oz,#005bff)"></i></div>' +
            (hasO ? '<div class="nrf-lb"><span><b style="color:var(--wb,#8b3dff)">WB</b>' + nf(pw) + '<u>' + wp + '%</u></span><span><u>' + (100 - wp) + '%</u>' + nf(po) + '<b style="color:var(--oz,#005bff)">Ozon</b></span></div>' : '') +
            '<div class="nrf-pill">маржа ' + marg.toFixed(1).replace('.', ',') + '%' + (hasO ? ' · WB ' + (w.real > 0 ? (pw / w.real * 100).toFixed(1).replace('.', ',') : '0') + '% · Ozon ' + (o.real > 0 ? (po / o.real * 100).toFixed(1).replace('.', ',') : '0') + '%' : '') + '</div></div>';
        return h;
    }
    /** Короткая карточка на дашборде (владелец, 5 декабря 2026): реализация WB и Ozon, прибыль, доли. Вся таблица открывается в окне по нажатию. */
    function compact(data) {
        var w = data.wb, o = data.oz, hasO = !!data.hasOz, pw = w.profit, po = o.profit, tot = pw + po, allReal = w.real + o.real;
        var wp = hasO && tot > 0 ? Math.max(0, Math.min(100, Math.round(pw / tot * 100))) : 100, marg = allReal > 0 ? tot / allReal * 100 : 0;
        var dot = function (c) { return '<i style="background:var(--' + c + ',#888)"></i>'; };
        return '<div class="nrfc"><div class="nrfc-hd"><span class="nrf-t">Финансы · ' + esc(data.label || '') + '</span><span class="nrfc-ar">↗</span></div>' +
            '<div class="nrfc-two"><div><span class="nrf-nm">' + dot('wb') + 'Wildberries</span><b class="nrfc-big">' + nf(w.real) + '</b><u>реализация</u></div><div><span class="nrf-nm">' + dot('oz') + 'Ozon</span><b class="nrfc-big">' + (hasO ? nf(o.real) : '—') + '</b><u>реализация</u></div></div>' +
            '<div class="nrfc-pr"><span>Опер. прибыль</span><span><b class="' + (tot < 0 ? 'neg' : 'gn') + '">' + nf(tot) + ' сом</b><em class="nrfc-pill">маржа ' + marg.toFixed(1).replace('.', ',') + '%</em></span></div>' +
            '<div class="nrfc-sp"><i style="width:' + wp + '%;background:var(--wb,#8b3dff)"></i><i style="width:' + (100 - wp) + '%;background:var(--oz,#005bff)"></i></div>' +
            (hasO ? '<div class="nrfc-lb"><span>WB ' + wp + '% · ' + nf(pw) + '</span><span>Ozon ' + (100 - wp) + '% · ' + nf(po) + '</span></div>' : '') + '</div>';
    }
    function closeModal() { var o = doc.getElementById('nrf-ov'); if (o) o.remove(); }
    function openModal() {
        if (!S.data || doc.getElementById('nrf-ov')) return;
        var o = doc.createElement('div'); o.id = 'nrf-ov'; o.className = 'nrx-ov'; o.setAttribute('data-nr-blur', '');
        o.innerHTML = '<div class="nrx-sh" role="dialog" aria-modal="true"><button type="button" class="nrx-x" data-nrf="close" aria-label="Закрыть">×</button><div class="nrf nrf-modal" id="nrf-modal">' + html(S.data) + '</div></div>';
        o.addEventListener('click', function (e) {
            if (e.target === o || (e.target.closest && e.target.closest('[data-nrf="close"]'))) { closeModal(); return; }
            var b = e.target.closest ? e.target.closest('[data-fm]') : null;
            if (b) { S.mode = b.getAttribute('data-fm'); var m = doc.getElementById('nrf-modal'); if (m && S.data) m.innerHTML = html(S.data); }
        });
        doc.body.appendChild(o);
    }
    function paint() {
        var host = $('nr-fin'); if (!host) return;
        if (!S.data) { host.classList.add('nrf-loading'); return; }
        host.classList.remove('nrf-loading');
        host.classList.toggle('nrf-stale', !!S.stale);
        var rg = range(), data = withExp(S.data, S.cab, rg[0], rg[1]), h = compact(data);
        if (host.__h !== h) { host.innerHTML = h; host.__h = h; }
        var m = doc.getElementById('nrf-modal'); if (m) m.innerHTML = html(data);
    }

    // ===== Данные =====
    function db() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } } // eslint-disable-line no-undef
    function dm(iso) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '.' + m[2] : ''; }
    function viewer() { return !!(root.NrViewer && root.NrViewer.on); }
    function cacheKey(c, f, t) { return 'nr_fin_v1_' + c + '_' + f + '_' + t; }
    function readCache(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function writeCache(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    // Страницы по 1000 строк: первая с общим числом, остальные параллельно (раньше шли по очереди, на телефоне это секунды). Порядок задан, чтобы страницы не пересекались.
    async function pullRows(sb, table, cols, c, from, to) {
        var q = function (p) { return sb.from(table).select(cols, p === 0 ? { count: 'exact' } : undefined).eq('cabinet_id', c).gte('date', from).lte('date', to).order('date', { ascending: true }).order('nm_id', { ascending: true }).range(p * 1000, p * 1000 + 999); };
        var r0 = await q(0); if (r0.error) throw r0.error;
        var out = r0.data || [], total = Number(r0.count) || 0;
        if (out.length < 1000) return out;
        var pages = total > 1000 ? Math.min(40, Math.ceil(total / 1000)) : 40, rest = [];
        for (var p = 1; p < pages; p++) rest.push(q(p));
        var rs = await Promise.all(rest);
        rs.forEach(function (r) { if (r.error) throw r.error; out = out.concat(r.data || []); });
        return out;
    }
    /** Сырые данные периода: WB (итоги по дням, удержания, артикулы, продажи) и Ozon (строки по дням и артикулы). */
    /** Ответ нужен для итога: сбой это сбой, а не ноль (иначе прибыль без Ozon, себестоимости или налога выходит завышенной и запоминается).
     *  Нет прав или нет такой функции или таблицы: этой части у человека просто нет. */
    function noPart(e) { return /^(42501|42883|42P01|PGRST20[25])$/.test(String(e && e.code || '')); }
    function need(r) { if (r && r.error && !noPart(r.error)) throw r.error; return r; }
    async function fetchRaw(c, from, to) {
        var sb = db(); if (!sb) throw new Error('нет базы');
        var avail = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true };
        var optP = sb.from('rnp_settings').select('options').eq('cabinet_id', c).maybeSingle();
        var wbP = avail.wb === false ? Promise.resolve(null) : Promise.all([
            sb.rpc('rnp_cabinet_totals', { p_cabinet: c, p_from: from, p_to: to, p_nm_ids: null }),
            sb.rpc('rnp_cabinet_fin_split', { p_cabinet: c, p_from: from, p_to: to, p_nm_ids: null }),
            sb.from('rnp_articles').select('nm_id,cost_price,other_costs,other_costs_unit').eq('cabinet_id', c),
            pullRows(sb, 'rnp_daily_data', 'nm_id,date,sales_count,returns_count', c, from, to).catch(function (e) { if (noPart(e)) return []; throw e; }),
        ]);
        var ozP = avail.ozon === false ? Promise.resolve(null) : Promise.all([
            sb.rpc('ozon_finance_daily', { p_cabinet: c, p_from: from, p_to: to }),
            sb.rpc('ozon_rnp_articles', { p_cabinet: c }),
        ]);
        var res = await Promise.all([optP, wbP, ozP]);
        need(res[0]); [res[1], res[2]].forEach(function (g) { (g || []).forEach(need); });
        var opt = res[0] && res[0].data && res[0].data.options || {};
        return { res: res, taxPct: opt.taxOn === true ? Math.min(60, Math.max(0, num(opt.taxPct))) : 0 };
    }
    function okR(r) { return r && !r.error ? (r.data || []) : []; }
    /** Период из готовых цифр по дням (таблица dash_fin_daily): один маленький запрос и сложение строк. null, если какого-то дня нет (тогда считаем по-старому). */
    function fromDaily(rows, from, to, taxPct, avail) {
        var days = Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5) + 1, by = {};
        (rows || []).forEach(function (r) { by[String(r.d).slice(0, 10)] = r; });
        if (days < 1 || (rows || []).length < days) return null;
        for (var t = Date.parse(from + 'T00:00:00Z'), i = 0; i < days; i++, t += 864e5) if (!by[new Date(t).toISOString().slice(0, 10)]) return null;
        var list = Object.keys(by).filter(function (k) { return k >= from && k <= to; }).map(function (k) { return by[k]; });
        var wbR = list.filter(function (r) { return r.wb; }), ozR = list.filter(function (r) { return r.oz && Object.keys(r.oz).length; });
        var w = { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0, tax: 0, net: 0, cost: 0, profit: 0 }, o = Object.assign({}, w), hasOz = false;
        if (avail.wb !== false && wbR.length) w = calcWb(wbR.map(function (r) { return r.wb.tot || {}; }), wbR.map(function (r) { return { ded_adv: r.wb.adv }; }), sum(wbR, 'cost_wb'), taxPct);
        if (avail.ozon !== false && ozR.length) { hasOz = true; o = calcOz(ozR.map(function (r) { return r.oz; }), sum(ozR, 'cost_oz'), taxPct); }
        return { wb: w, oz: o, hasOz: hasOz, label: dm(from) + ' – ' + dm(to), at: Date.now() };
    }
    async function loadDailyTable(c, from, to) {
        var sb = db(); if (!sb) return null;
        var avail = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true };
        var r = await Promise.all([
            sb.from('dash_fin_daily').select('d,wb,oz,cost_wb,cost_oz').eq('cabinet_id', c).gte('d', from).lte('d', to).order('d', { ascending: true }),
            sb.from('rnp_settings').select('options').eq('cabinet_id', c).maybeSingle()
        ]);
        r.forEach(need);
        if (!r[0] || r[0].error || !r[0].data) return null;
        var opt = r[1] && r[1].data && r[1].data.options || {};
        return fromDaily(r[0].data, from, to, opt.taxOn === true ? Math.min(60, Math.max(0, num(opt.taxPct))) : 0, avail);
    }
    /** Операционные расходы («Логистика → Расходы», «Финансовый отчёт», РНП) вычитаем из прибыли WB, как в РНП. Расходы внесли или убрали:
     *  меняется только показ, цифры площадок в памяти устройства остаются без них. Видит только команда (nr-fr). */
    function withExp(data, c, from, to) {
        var F = root.NrFinRep; if (!data || !data.wb || !F || !doc || !doc.documentElement.classList.contains('nr-fr')) return data;
        F.load(c).catch(function () { /* останутся расходы из памяти устройства */ });
        return addExp(data, F.sum(from, to, null));
    }
    function addExp(data, x) { return x ? Object.assign({}, data, { wb: Object.assign({}, data.wb, { opx: x, profit: num(data.wb.profit) - x }) }) : data; }
    async function load(c, from, to) {
        // Таблицы нет или нет доступа, не хватает дней: считаем по-старому. Сбой базы тяжёлым расчётом не добиваем, его повторит блок.
        var fast = await loadDailyTable(c, from, to); if (fast) return fast;
        var raw = await fetchRaw(c, from, to), res = raw.res, taxPct = raw.taxPct;
        var w = { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0, tax: 0, net: 0, cost: 0, profit: 0 }, o = Object.assign({}, w), hasOz = false;
        if (res[1]) {
            if (res[1][0] && res[1][0].error) throw res[1][0].error;
            w = calcWb(okR(res[1][0]), okR(res[1][1]), calcCost(res[1][3], okR({ data: res[1][2].data })), taxPct);
        }
        if (res[2]) {
            var fr = okR(res[2][0]);
            if (fr.length) { hasOz = true; o = calcOz(fr, calcCost(fr, okR(res[2][1])), taxPct); }
        }
        return { wb: w, oz: o, hasOz: hasOz, label: dm(from) + ' – ' + dm(to), at: Date.now() };
    }
    /** По дням: «К выводу» и чистая прибыль WB и Ozon за каждый день периода (сом), по тем же формулам, что и «Финансы». */
    async function loadDaily(c, from, to) {
        var raw = await fetchRaw(c, from, to), res = raw.res, tp = raw.taxPct, out = [];
        var tot = res[1] ? okR(res[1][0]) : [], spl = res[1] ? okR(res[1][1]) : [], arts = res[1] ? okR({ data: res[1][2].data }) : [], sales = res[1] ? (res[1][3] || []) : [];
        var oz = res[2] ? okR(res[2][0]) : [], oza = res[2] ? okR(res[2][1]) : [];
        var key = function (r) { return String(r.d || r.date || '').slice(0, 10); };
        var d0 = new Date(from + 'T00:00:00Z'), d1 = new Date(to + 'T00:00:00Z');
        for (var t = d0.getTime(); t <= d1.getTime(); t += 864e5) {
            var d = new Date(t).toISOString().slice(0, 10);
            var w = res[1] ? calcWb(tot.filter(function (r) { return key(r) === d; }), spl.filter(function (r) { return key(r) === d; }), calcCost(sales.filter(function (r) { return key(r) === d; }), arts), tp) : null;
            var fr = oz.filter(function (r) { return key(r) === d; });
            var o = fr.length ? calcOz(fr, calcCost(fr, oza), tp) : null;
            out.push({ d: d, wb: w ? { net: w.net, profit: w.profit } : null, oz: o ? { net: o.net, profit: o.profit } : null });
        }
        return out;
    }
    /** Прогрев: три месяца (кнопки «Этот месяц / Прошлый / Позапрошлый») из dash_fin_daily тихо и по очереди кладём в память устройства. */
    var warmed = {};
    async function warmMonths(c, yesterday) {
        if (warmed[c]) return; warmed[c] = 1;
        var y = +yesterday.slice(0, 4), m = +yesterday.slice(5, 7) - 1, iso = function (t) { return new Date(t).toISOString().slice(0, 10); };
        for (var i = 0; i < 3; i++) try {
            var from = iso(Date.UTC(y, m - i, 1)), to = i ? iso(Date.UTC(y, m - i + 1, 0)) : yesterday, k = cacheKey(c, from, to);
            if (readCache(k)) continue;
            var d = await loadDailyTable(c, from, to); if (d && cab() === c) writeCache(k, d);
        } catch (e) { /* без прогрева */ }
    }
    async function refresh() {
        var c = cab(), r = range(); if (!c || !r[0] || !r[1] || viewer()) return;
        if (!root.matchMedia || !root.matchMedia('(max-width: 768px)').matches) return;
        var key = cacheKey(c, r[0], r[1]), seq = ++S.seq;
        if (S.key !== key) {
            var sameCab = S.cab === c, cached = readCache(key);
            S.key = key; S.cab = c;
            // Другой период: прежние цифры остаются приглушёнными, без размытия; другой кабинет: старое не показываем.
            var last = !cached && !(sameCab && S.data) ? readCache('nr_fin_last_' + c) : null;
            if (cached) { S.data = cached; S.stale = false; } else if (sameCab && S.data) S.stale = true; else if (last) { S.data = last; S.stale = true; } else { S.data = null; S.stale = false; }
            paint();
        }
        try {
            var data = await load(c, r[0], r[1]);
            if (seq !== S.seq) return;
            if (root.NrUi && root.NrUi.failOff) root.NrUi.failOff($('nr-fin'), 'fin');
            writeCache(key, data); writeCache('nr_fin_last_' + c, data); S.data = data; S.stale = false; paint();
            setTimeout(function () { warmMonths(c, typeof root.nrYesterday === 'function' && root.nrYesterday() || new Date(Date.now() - 864e5).toISOString().slice(0, 10)); }, 1500);
        } catch (e) { if (root.console) console.warn('[nr-fin]', e && e.message); if (seq === S.seq && !S.data && root.NrUi && root.NrUi.failOver) root.NrUi.failOver($('nr-fin'), 'fin', refresh); }
    }
    function init() {
        var host = $('nr-fin'); if (!host || host.__init) return; host.__init = true;
        host.addEventListener('click', function () { openModal(); });
        ['nr-period', 'cabinet-changed'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(refresh, 0); }); });
        doc.addEventListener('nr-expenses', paint);
        root.addEventListener('resize', function () { setTimeout(refresh, 0); });
        setTimeout(refresh, 0); setTimeout(refresh, 1500);
    }
    var api = { need: need, fromDaily: fromDaily, load: load, withExp: withExp, _addExp: addExp, loadDaily: loadDaily, calcWb: calcWb, calcOz: calcOz, calcCost: calcCost, rows: rows, html: html, nf: nf, pc: pc, _S: S };
    root.NrFin = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
