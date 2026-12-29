/* Товары → «Топ-50» (от владельца, 29 декабря 2026): сверху выбираешь даты, ниже 50 товаров по продажам за эти дни.
 * WB: rnp_daily_data, Ozon: доставленные отправления по дате заказа, артикул без размера (RPC top_sales).
 * «К прошлому»: такой же по длине период сразу перед выбранным. */
(function (root) {
    'use strict';
    var doc = root.document, LIM = 50, FIRST = '2025-01-01', SINCE = { wb: '2024-10-01', ozon: '2025-05-01' }; // SINCE: раньше продажи в базе неполные, с ними не сравниваем

    /* ───────── РАСЧЁТ ───────── */
    function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    /** Готовые периоды: по вчерашний день (сегодня ещё не закрыт) */
    function presets(now) {
        var y = now.getFullYear(), m = now.getMonth(), d = now.getDate(), last = new Date(y, m, d - 1), ly = last.getFullYear();
        var o = [['7', '7 дней', new Date(y, m, d - 7), last], ['28', '28 дней', new Date(y, m, d - 28), last], ['m', 'Этот месяц', new Date(ly, last.getMonth(), 1), last], ['pm', 'Прошлый месяц', new Date(ly, last.getMonth() - 1, 1), new Date(ly, last.getMonth(), 0)]];
        for (var k = ly; k >= 2025; k--) o.push(['y' + k, String(k), new Date(k, 0, 1), k === ly ? last : new Date(k, 11, 31)]);
        return o.map(function (x) { return { id: x[0], t: x[1], from: iso(x[2]), to: iso(x[3]) }; });
    }
    /** Есть ли целиком такой же период перед выбранным */
    function canCmp(from, to, mp) { var a = new Date(from + 'T00:00:00'), n = Math.round((new Date(to + 'T00:00:00') - a) / 864e5) + 1; return iso(new Date(a.getFullYear(), a.getMonth(), a.getDate() - n)) >= SINCE[mp]; }
    function top(rows, by) {
        var all = rows || [], sum = function (k) { return all.reduce(function (a, x) { return a + (Number(x[k]) || 0); }, 0); }, tn = sum('n'), ts = sum('s'), tot = by === 's' ? ts : tn;
        var L = all.slice().sort(function (a, b) { return (b[by] - a[by]) || (b.n - a.n) || String(a.name).localeCompare(String(b.name)); }).slice(0, LIM), mx = L.length ? L[0][by] : 0;
        return { n: tn, s: ts, all: all.length, share: tot ? L.reduce(function (a, x) { return a + Number(x[by]); }, 0) / tot * 100 : 0,
            list: L.map(function (x) { return { x: x, w: mx > 0 ? x[by] / mx * 100 : 0, sh: tot ? x[by] / tot * 100 : 0, d: x.p > 0 ? (x.n - x.p) / x.p * 100 : null }; }) };
    }

    /* ───────── ЭКРАН ───────── */
    var S = { cab: '', mp: 'wb', per: '28', from: '', to: '', by: 'n', rows: null, key: '', err: false, tok: 0 }, MEM = {};
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
    function pc(v) { return (v < 9.95 ? v.toFixed(1).replace('.', ',') : Math.round(v)) + '%'; }
    function lsGet(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch (e) { return null; } }
    function lsSet(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* память устройства недоступна */ } }
    function sb() { return root.supabase; }
    function cabId() { var c = root.currentCabinetId; if (c) return c; try { return root.localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function hasOz() { try { return !!root.NrMp.avail().ozon; } catch (e) { return false; } }
    function img(x) {
        var u = x.photo_url; if (!u && x.nm_id) { try { u = root.RNP.wbPhotoUrl(x.nm_id, 'c246x328'); } catch (e) { /* без фото */ } }
        return u ? '<img alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'" src="' + esc(String(u).replace('/big/', '/c246x328/')) + '">' : '<i class="tp-no"></i>';
    }
    function pane() {
        var p = doc.getElementById('rnp-top-pane'), tab = doc.getElementById('tab-rnp');
        if (!p && tab) { p = doc.createElement('div'); p.id = 'rnp-top-pane'; p.className = 'rp-pane'; tab.appendChild(p); p.addEventListener('click', onClick); p.addEventListener('change', onDate); }
        return p;
    }
    function row(r, i) {
        var x = r.x, cur = S.mp === 'ozon' ? '₽' : 'с', back = x.n > 0 && x.r ? x.r / x.n * 100 : null;
        return '<div class="tp-r"><span class="tp-i">' + (i + 1) + '</span>' + img(x) + '<span class="tp-nm"><b title="' + esc(x.name || x.card_title) + '">' + esc(x.name || x.card_title || 'WB ' + x.nm_id) + '</b>' + (x.nm_id ? '<button type="button" data-cp="' + x.nm_id + '" title="Скопировать артикул">' + x.nm_id + '</button>' : '') + '</span>' +
            '<span class="tp-bar"><i style="width:' + r.w.toFixed(1) + '%"></i></span><b class="tp-n">' + nf(x.n) + '<small> шт</small></b><span class="tp-s">' + nf(x.s) + ' ' + cur + '</span><span class="tp-sh">' + pc(r.sh) + '</span>' +
            '<span class="tp-rt">' + (back == null ? '–' : pc(back)) + '</span><span class="tp-d ' + (!S.cmp || r.d == null ? '' : r.d >= 0 ? 'up' : 'dn') + '">' + (!S.cmp ? '–' : r.d == null ? 'новый' : (r.d >= 0 ? '+' : '−') + nf(Math.abs(r.d)) + '%') + '</span></div>';
    }
    function skel() { var h = ''; for (var i = 0; i < 12; i++) h += '<div class="tp-r"><span class="tp-i">' + (i + 1) + '</span><i class="tp-no nr-skel"></i><span class="tp-nm"><b class="nr-skel">Название товара</b></span><span class="tp-bar"></span><b class="tp-n nr-skel">0000</b><span class="tp-s nr-skel">000 000</span><span class="tp-sh nr-skel">00</span><span class="tp-rt nr-skel">00</span><span class="tp-d nr-skel">00</span></div>'; return h; }
    function bodyHtml() {
        if (!S.rows) return S.err ? root.NrUi.failHtml('top50', function () { S.err = false; load(); }) : '<div class="tp-sum"><span class="nr-skel">Продано 00 000 шт на 00 000 000</span></div>' + headHtml() + skel();
        S.cmp = canCmp(S.key.split('|')[2] || S.from, S.key.split('|')[3] || S.to, S.mp);
        var t = top(S.rows, S.by), cur = S.mp === 'ozon' ? '₽' : 'с';
        if (!t.list.length) return '<div class="tp-sum"></div><p class="tp-empty">За эти дни продаж нет</p>';
        return '<div class="tp-sum"><b>' + nf(t.n) + ' шт</b><span>на ' + nf(t.s) + ' ' + cur + '</span>' + (t.all > LIM ? '<span>топ-50 из ' + t.all + ', это ' + pc(t.share) + ' продаж</span>' : '<span>товаров: ' + t.all + '</span>') + '</div>' + headHtml() + t.list.map(row).join('');
    }
    function headHtml() {
        var b = function (k, t, c) { return '<button type="button" class="' + c + '" data-by="' + k + '" aria-pressed="' + (S.by === k) + '">' + t + '</button>'; };
        return '<div class="tp-r tp-h"><span class="tp-i"></span><i></i><span class="tp-nm">Товар</span><span class="tp-bar"></span>' + b('n', 'Продано', 'tp-n') + b('s', 'Сумма', 'tp-s') + '<span class="tp-sh">Доля</span><span class="tp-rt">Возврат</span><span class="tp-d" title="К такому же по длине периоду перед выбранным">К прошлому</span></div>';
    }
    function paint() {
        var p = pane(); if (!p) return;
        var tb = '', now = new Date(), y = iso(now); try { tb = root.NrRnpPrices.tabsHtml('top'); } catch (e) { /* вкладки подставятся при следующей отрисовке */ }
        p.innerHTML = '<div class="rps-row">' + tb + '<div class="tp-ctl"><div class="tp-dates"><input type="date" class="tp-in" data-d="from" aria-label="С какого дня" min="' + FIRST + '" max="' + y + '" value="' + S.from + '"><span>–</span><input type="date" class="tp-in" data-d="to" aria-label="По какой день" min="' + FIRST + '" max="' + y + '" value="' + S.to + '"></div>' +
            '<div class="tp-ps">' + presets(now).map(function (x) { return '<button type="button" data-p="' + x.id + '" aria-pressed="' + (S.per === x.id) + '">' + x.t + '</button>'; }).join('') + '</div>' +
            (hasOz() ? '<div class="tp-mp"><button type="button" data-mp="wb" aria-pressed="' + (S.mp === 'wb') + '">WB</button><button type="button" data-mp="ozon" aria-pressed="' + (S.mp === 'ozon') + '">Ozon</button></div>' : '') + '</div></div><div class="tp-body">' + bodyHtml() + '</div>';
    }
    function body() { var b = doc.querySelector('#rnp-top-pane .tp-body'); if (b) b.innerHTML = bodyHtml(); else paint(); }
    /** Период или площадка: кнопки меняем на месте, список остаётся приглушённым, пока не придёт новый */
    function sync() {
        var p = pane(); if (!p) return;
        Array.prototype.forEach.call(p.querySelectorAll('[data-p]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-p') === S.per)); });
        Array.prototype.forEach.call(p.querySelectorAll('[data-mp]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mp') === S.mp)); });
        Array.prototype.forEach.call(p.querySelectorAll('[data-d]'), function (i) { i.value = S[i.getAttribute('data-d')]; });
    }
    function setPer(id) { var x = presets(new Date()).filter(function (q) { return q.id === id; })[0]; if (!x) return false; S.per = id; S.from = x.from; S.to = x.to; return true; }
    function keep() { lsSet('nr_top50', { per: S.per, from: S.from, to: S.to, mp: S.mp, by: S.by }); }
    function onDate(e) {
        var i = e.target.closest('[data-d]'); if (!i || !i.value) return;
        S[i.getAttribute('data-d')] = i.value; if (S.from > S.to) { if (i.getAttribute('data-d') === 'from') S.to = S.from; else S.from = S.to; }
        S.per = ''; keep(); sync(); load();
    }
    function onClick(e) {
        var b = e.target.closest('[data-vw],[data-p],[data-mp],[data-by],[data-cp]'), a; if (!b) return;
        if ((a = b.getAttribute('data-vw'))) { try { root.NrRnpPrices.setView(a); } catch (er) { /* страница цен не загружена */ } return; }
        if ((a = b.getAttribute('data-cp'))) { try { root.navigator.clipboard.writeText(a).then(function () { root.NrUi.toast('success', 'Скопировано'); }); } catch (er) { /* буфер недоступен */ } return; }
        if ((a = b.getAttribute('data-by'))) { S.by = a; keep(); body(); return; }
        if ((a = b.getAttribute('data-p'))) setPer(a); else S.mp = b.getAttribute('data-mp');
        keep(); sync(); load();
    }
    function dim(on) { var b = doc.querySelector('#rnp-top-pane .tp-body'); if (b) b.classList.toggle('wait', on); }
    function load() {
        var cab = cabId(), my = ++S.tok; if (!cab || !sb()) return;
        var key = [cab, S.mp, S.from, S.to].join('|'), same = S.key.split('|')[0] === cab && S.key.split('|')[1] === S.mp;
        if (!MEM[key]) { var c = lsGet('nr_top50_last'); if (c && c.key === key) MEM[key] = c.rows; }
        if (MEM[key]) { S.rows = MEM[key]; S.key = key; body(); dim(false); } else if (!same) { S.rows = null; body(); } else dim(true);
        Promise.resolve(sb().rpc('top_sales', { p_cabinet: cab, p_mp: S.mp, p_from: S.from, p_to: S.to })).then(function (r) {
            if (r && r.error) throw r.error; if (my !== S.tok) return;
            var rows = (r && r.data) || [], was = MEM[key] && JSON.stringify(MEM[key]) === JSON.stringify(rows);
            MEM[key] = rows; lsSet('nr_top50_last', { key: key, rows: rows }); S.rows = rows; S.key = key; S.err = false; dim(false); if (!was) body();
        }).catch(function () { if (my !== S.tok) return; dim(false); if (!MEM[key]) { S.rows = null; S.key = ''; S.err = true; body(); } });
    }
    function open() {
        var v = lsGet('nr_top50') || {}; S.by = v.by === 's' ? 's' : 'n'; S.mp = v.mp === 'ozon' && hasOz() ? 'ozon' : 'wb';
        if (!(v.per && setPer(v.per))) { if (/^\d{4}-\d\d-\d\d$/.test(v.from) && /^\d{4}-\d\d-\d\d$/.test(v.to)) { S.per = ''; S.from = v.from; S.to = v.to; } else setPer('28'); }
        if (S.cab !== cabId()) { S.cab = cabId(); S.rows = null; S.key = ''; }
        paint(); load();
    }
    if (doc) doc.addEventListener('cabinet-changed', function () { var t = doc.getElementById('tab-rnp'); if (t && t.classList.contains('tp-on')) setTimeout(open, 0); });
    root.NrTop50 = { open: open, _presets: presets, _top: top, _canCmp: canCmp };
    if (typeof module !== 'undefined') module.exports = root.NrTop50;
})(typeof window !== 'undefined' ? window : globalThis);
