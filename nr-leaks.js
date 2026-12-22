/* Дашборд (ПК): «Где теряешь деньги» (ТЗ владельца, 16 декабря 2026, функция 1 из 6).
   По каждой статье удержаний: сумма, % выручки, изменение доли к прошлому такому же периоду в п.п.; красным, если доля выросла больше порога
   (2 п.п., меняется в окне «?» по кабинету). Клик по статье: топ-10 артикулов WB, давших рост (логистика, штрафы, прочие/приёмка).
   Цифры те же, что в «Финансы» (NrFin.load). Каркас стоит в dashboard.html (#nr-leaks), высота фиксирована. */
(function (root) {
    'use strict';
    var doc = root.document;
    var ROWS = [['comm', 'Комиссия'], ['logi', 'Логистика и хранение'], ['pen', 'Штрафы'], ['other', 'Прочие удержания и приёмка'], ['ad', 'Реклама']];
    var DETAIL = { logi: 'Логистика', pen: 'Штрафы', other: 'Приёмка' };
    var S = { key: '', seq: 0, data: null };

    function num(v) { var n = +v; return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return root.NrFin && root.NrFin.nf ? root.NrFin.nf(n) : String(Math.round(num(n))); }
    function $(s) { return doc.querySelector(s); }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function range() { try { return [activeDateFrom, activeDateTo]; } catch (e) { return ['', '']; } } // eslint-disable-line no-undef
    function mode() { return root.NrMp && root.NrMp.get ? root.NrMp.get() : 'wb'; }
    function bothOn() { var a = root.NrMp && root.NrMp.avail ? root.NrMp.avail() : { wb: true, ozon: true }; return a.wb !== false && a.ozon !== false; }
    function viewer() { return !!(root.NrViewer && root.NrViewer.on); }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    function thr(c) { var v = rd('nr_leaks_thr_' + c); return v != null && isFinite(+v) && +v >= 0 ? +v : 2; }
    function isoAdd(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function days(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5) + 1; }
    /** Прошлый такой же период: столько же дней, сразу перед текущим. */
    function prevRange(from, to) { var n = days(from, to); return [isoAdd(from, -n), isoAdd(from, -1)]; }

    /** Сводит площадки в одну строку статей (как «Куда уходит выручка»). */
    function pick(d, m) {
        var a = m === 'wb' ? [d.wb] : m === 'ozon' ? [d.oz] : [d.wb, d.oz], x = { real: 0, comm: 0, logi: 0, pen: 0, other: 0, ad: 0 };
        a.forEach(function (s) { if (s) Object.keys(x).forEach(function (k) { x[k] += num(s[k]); }); });
        return x;
    }
    /** Строки блока: сумма, доля выручки, доля прошлого периода, сдвиг в п.п. и уровень ('r' хуже, 'g' лучше, '' в норме). */
    function calc(cur, prev, th) {
        var pc = function (v, r) { return r > 0 ? v / r * 100 : 0; };
        return ROWS.map(function (q) {
            var k = q[0], p = pc(cur[k], cur.real), pp = pc(prev[k], prev.real), d = p - pp;
            return { k: k, n: q[1], v: cur[k], pct: p, prevPct: pp, dpp: d, hasPrev: prev.real > 0, lvl: prev.real > 0 && d > th ? 'r' : (prev.real > 0 && d < -th ? 'g' : '') };
        });
    }
    /** Топ артикулов по росту суммы к прошлому периоду: cur и prev — { nm: сумма }. */
    function topGrowth(cur, prev, limit) {
        var ids = {}; Object.keys(cur).concat(Object.keys(prev)).forEach(function (k) { ids[k] = 1; });
        return Object.keys(ids).map(function (k) { return { nm: k, cur: num(cur[k]), prev: num(prev[k]), grow: num(cur[k]) - num(prev[k]) }; })
            .filter(function (r) { return r.grow > 0; }).sort(function (a, b) { return b.grow - a.grow; }).slice(0, limit || 10);
    }

    function fmtPct(v) { return v.toFixed(1).replace('.', ',') + '%'; }
    function fmtDpp(d) { var s = (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d).toFixed(1).replace('.', ','); return s + ' п.п.'; }
    function paint() {
        var host = $('#nr-leaks'); if (!host) return;
        var d = S.data, c = cab(), th = thr(c);
        var rows = d ? calc(d.cur, d.prev, th) : null, mx = rows ? Math.max.apply(null, rows.map(function (r) { return Math.abs(r.v); }).concat([1])) : 1;
        var hd = '<div class="nlk-hd"><div class="nlk-t">Где теряешь деньги</div><button type="button" class="nlk-q" aria-label="Как это работает">?</button></div>';
        var sub = '<div class="nlk-sub">' + (d ? 'К периоду ' + esc(d.prevLabel) + '. Красным: доля выросла больше чем на ' + String(th).replace('.', ',') + ' п.п.' : '&nbsp;') + '</div>';
        var body = ROWS.map(function (q, i) {
            var r = rows && rows[i];
            if (!r) return '<div class="nlk-r"><span class="nlk-n">' + q[1] + '</span><i class="nrs nlk-sk"></i></div>';
            var clickable = !!DETAIL[r.k] && d.canDetail;
            return '<div class="nlk-r ' + r.lvl + (clickable ? ' go' : '') + '"' + (clickable ? ' data-k="' + r.k + '" role="button" tabindex="0"' : '') + '>' +
                '<span class="nlk-n">' + q[1] + '</span><span class="nlk-bar"><i style="width:' + Math.max(2, Math.round(Math.abs(r.v) / mx * 100)) + '%"></i></span>' +
                '<b class="nlk-v">' + nf(r.v) + '</b><span class="nlk-p">' + fmtPct(r.pct) + '</span>' +
                '<span class="nlk-d">' + (r.hasPrev ? fmtDpp(r.dpp) : '—') + '</span></div>';
        }).join('');
        host.classList.toggle('nlk-ld', !d);
        host.innerHTML = hd + sub + '<div class="nlk-list">' + body + '</div>';
    }

    function modal(title, html) {
        var ov = doc.createElement('div'); ov.className = 'gpl-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="gpl-md" style="width:min(720px,100%)"><div class="gpl-mh"><b>' + title + '</b><button type="button" class="gpl-x" aria-label="Закрыть">×</button></div><div class="gpl-mb">' + html + '</div></div>';
        doc.body.appendChild(ov);
        var close = function () { ov.remove(); };
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
        ov.querySelector('.gpl-x').addEventListener('click', close);
        return ov;
    }
    function help() {
        var c = cab(), ov = modal('Как это работает',
            '<div class="nlk-how"><p><b>Что показывает.</b> Каждая статья расходов за выбранный период: сумма, доля от выручки (реализации) и сдвиг доли к прошлому такому же периоду (столько же дней сразу перед выбранным).</p>' +
            '<p><b>Формула.</b> Доля = сумма статьи / реализация. Сдвиг = доля сейчас − доля тогда, в процентных пунктах. Красным, если сдвиг больше порога.</p>' +
            '<p><b>Пример.</b> Логистика была 9% выручки, стала 12%: сдвиг +3 п.п., строка красная. Выручка при этом могла вырасти, но расход вырос быстрее.</p>' +
            '<p><b>Что делать.</b> Нажмите на красную строку: покажем топ-10 артикулов WB, которые дали рост. Дальше смотрите склад, габариты, возвраты.</p>' +
            '<p><b>Источник.</b> Те же цифры, что в блоке «Финансы» (отчёт WB, Ozon по начислениям). Возвраты отдельной статьёй не показываем: они уже внутри реализации.</p>' +
            '<label class="nlk-th">Порог, п.п. <input type="number" min="0" step="0.5" value="' + thr(c) + '"></label></div>');
        ov.querySelector('.nlk-th input').addEventListener('change', function (e) { var v = Math.max(0, num(e.target.value)); wr('nr_leaks_thr_' + c, v); paint(); });
    }

    async function sums(sb, c, from, to, k) {
        var out = {};
        if (k === 'logi') {
            var r = await sb.rpc('rnp_logistics_by_art', { p_cabinet: c, p_from: from, p_to: to, p_nm_ids: null });
            (r.data || []).forEach(function (x) { out[x.nm_id] = (out[x.nm_id] || 0) + num(x.d_sale) + num(x.d_cancel) + num(x.d_back); });
        } else {
            var f = await root.NrSnap.byDays(function (a, b) { return sb.rpc('rnp_fin_by_nm', { p_cabinet: c, p_from: a, p_to: b, p_nm_ids: null }); }, from, to, ['d', 'nm_id']);
            (f.data || []).forEach(function (x) {
                var v = k === 'pen' ? num(x.pen_dims) + num(x.pen_accept) + num(x.pen_sub) + num(x.pen_cancel) + num(x.pen_pvz) + num(x.pen_supply) + num(x.pen_other) : num(x.acceptance);
                out[x.nm_id] = (out[x.nm_id] || 0) + v;
            });
        }
        return out;
    }
    async function detail(k) {
        var c = cab(), r = range(), pr = prevRange(r[0], r[1]), sb = typeof supabase !== 'undefined' ? supabase : null; // eslint-disable-line no-undef
        var ov = modal(DETAIL[k] + ': что выросло', '<div class="nlk-wait"><i class="nrs"></i><i class="nrs"></i><i class="nrs"></i><i class="nrs"></i></div>');
        var box = ov.querySelector('.gpl-mb');
        try {
            if (!sb) throw new Error('нет базы');
            var res = await Promise.all([sums(sb, c, r[0], r[1], k), sums(sb, c, pr[0], pr[1], k),
                Promise.resolve(sb.from('rnp_articles').select('nm_id,name').eq('cabinet_id', c)).then(function (x) { return x.data || []; }).catch(function () { return []; })]);
            var top = topGrowth(res[0], res[1], 10), nm = {};
            res[2].forEach(function (a) { nm[String(a.nm_id)] = a.name || ''; });
            box.innerHTML = !top.length ? '<div class="nlk-how">Рост по артикулам не найден: ни у одного артикула сумма не выросла к прошлому периоду. Данные по артикулам только Wildberries.</div>' :
                '<div class="gpl-tw"><table class="gpl-tb"><tr><th>Артикул</th><th>Было</th><th>Стало</th><th>Рост</th></tr>' + top.map(function (t) {
                    return '<tr><td>' + esc(nm[t.nm] || t.nm) + '<br><small style="font-weight:600;opacity:.6">' + esc(t.nm) + '</small></td><td>' + nf(t.prev) + '</td><td>' + nf(t.cur) + '</td><td style="color:#e5484d"><b>+' + nf(t.grow) + '</b></td></tr>';
                }).join('') + '</table></div><div class="gpl-ok">Период ' + r[0] + ' – ' + r[1] + ' к ' + pr[0] + ' – ' + pr[1] + '. Только Wildberries.</div>';
        } catch (e) { box.innerHTML = '<div class="nlk-how">Не получилось загрузить, нажмите на статью ещё раз.</div>'; }
    }

    async function refresh() {
        var host = $('#nr-leaks'), c = cab(), r = range();
        if (!host || !c || !r[0] || !r[1] || viewer() || !root.NrFin || !root.NrFin.load || root.getComputedStyle(host).display === 'none') return; // блок скрыт: лишних запросов не делаем
        var m = mode(); if (m === 'all' && !bothOn()) m = 'wb';
        var pr = prevRange(r[0], r[1]), key = 'nr_leaks_v1_' + c + '_' + r[0] + '_' + r[1] + '_' + m, seq = ++S.seq;
        if (S.key !== key) { S.key = key; S.data = rd(key); paint(); }
        try {
            var both = await Promise.all([root.NrFin.load(c, r[0], r[1]), root.NrFin.load(c, pr[0], pr[1])]);
            if (seq !== S.seq) return;
            S.data = { cur: pick(both[0], m), prev: pick(both[1], m), prevLabel: pr[0].slice(8) + '.' + pr[0].slice(5, 7) + ' – ' + pr[1].slice(8) + '.' + pr[1].slice(5, 7), canDetail: m !== 'ozon' };
            wr(key, S.data); if (root.NrUi && root.NrUi.failOff) root.NrUi.failOff(host, 'leaks'); paint();
        } catch (e) { if (root.console) console.warn('[nr-leaks]', e && e.message); if (seq === S.seq && !S.data && root.NrUi && root.NrUi.failOver) root.NrUi.failOver(host, 'leaks', refresh); }
    }
    function init() {
        var host = $('#nr-leaks'); if (!host || host.__init) return; host.__init = true;
        host.addEventListener('click', function (e) {
            if (e.target.closest('.nlk-q')) return help();
            var r = e.target.closest('.nlk-r.go'); if (r) detail(r.getAttribute('data-k'));
        });
        ['nr-period', 'cabinet-changed', 'nr-mp-change'].forEach(function (ev) { doc.addEventListener(ev, function () { setTimeout(refresh, 0); }); });
        setTimeout(refresh, 0); setTimeout(refresh, 1800); paint();
    }
    var api = { calc: calc, topGrowth: topGrowth, prevRange: prevRange, pick: pick, fmtDpp: fmtDpp, ROWS: ROWS };
    root.NrLeaks = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
