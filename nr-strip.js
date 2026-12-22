/* Полоса артикулов в одной строке со значками подраздела (владелец, 21 декабря 2026): «Общее», группа, один или несколько артикулов.
   Используют «Акции», «А/Б тесты» и «Маркировка»; РНП и «Товары» рисуют свою такую же полосу сами. */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc) return;
    var LAYERS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/></svg>';
    var ST = {};   // id -> { cab, items, sel: [nm], el, onChange }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function rd(k) { try { return JSON.parse(root.localStorage.getItem(k) || 'null'); } catch (_) { return null; } }
    function wr(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* без памяти */ } }
    function photo(a) {
        if (a.photo_url) return String(a.photo_url).replace('/images/big/', '/images/c246x328/');
        try { return (root.RNP && root.RNP.wbPhotoUrl && a.nm_id) ? (root.RNP.wbPhotoUrl(a.nm_id, 'c246x328') || '') : ''; } catch (_) { return ''; }
    }
    function groups(items) {
        var by = {}, order = [];
        items.forEach(function (a) { var k = a.subject_name || 'Прочее'; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(a); });
        return order.map(function (k) { return { name: k, items: by[k] }; });
    }
    function paint(s) {
        if (!s.el) return;
        var sel = s.sel, on = function (nm) { return sel.indexOf(String(nm)) >= 0; };
        var old = s.el.firstChild, sx = old ? old.scrollLeft : 0;
        var h = '<div class="rnp-sheet-tabs rps-tabs"><div class="rnp-pin"><button type="button" class="rnp-all-btn' + (sel.length ? '' : ' active') + '" data-sk="all" title="Общее по всем артикулам" aria-label="Общее">' + LAYERS + '<span>' + s.items.length + '</span></button></div>';
        groups(s.items).forEach(function (g) {
            var full = g.items.every(function (a) { return on(a.nm_id); });
            h += '<div class="rnp-cat-group"><div class="rnp-cat-header"><span class="rnp-cat-name">' + esc(g.name) + '</span><span class="rnp-cat-count">' + g.items.length + '</span><button type="button" class="rnp-cat-sigma' + (full ? ' active' : '') + '" data-sk="g" data-v="' + esc(g.name) + '" title="Выбрать всю группу" aria-label="Выбрать всю группу">' + LAYERS + '</button></div><div class="rnp-cat-tabs">' +
                g.items.map(function (a) { var u = photo(a); return '<div class="rnp-sheet-tab rnp-tab-photoonly' + (on(a.nm_id) ? ' active' : '') + '" role="button" tabindex="0" data-sk="nm" data-v="' + a.nm_id + '" title="' + esc((a.name || '') + ' · WB ' + a.nm_id) + '">' + (u ? '<img class="rnp-tab-img" src="' + esc(u) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '') + '</div>'; }).join('') + '</div></div>';
        });
        s.el.innerHTML = h + '</div>';
        if (sx) s.el.firstChild.scrollLeft = sx;
    }
    function click(s, e) {
        var b = e.target.closest ? e.target.closest('[data-sk]') : null; if (!b) return;
        var type = b.getAttribute('data-sk'), v = b.getAttribute('data-v') || '';
        if (type === 'all') s.sel = [];
        else {
            var add = type === 'g' ? s.items.filter(function (a) { return (a.subject_name || 'Прочее') === v; }).map(function (a) { return String(a.nm_id); }) : [v];
            var full = add.every(function (n) { return s.sel.indexOf(n) >= 0; }), rest = s.sel.filter(function (n) { return add.indexOf(n) < 0; });
            s.sel = full ? rest : rest.concat(add);
        }
        wr('nr_strip_' + s.id + '_' + s.cab, s.sel); paint(s); s.onChange();
    }
    /** o: { bar, host, db, cabinetId, onChange }. Полоса видна, пока виден host. */
    function attach(id, o) {
        if (!o.bar || !o.cabinetId || !o.db || root.innerWidth <= 768) return;
        var s = ST[id] || (ST[id] = { id: id, cab: '', items: [], sel: [] });
        s.onChange = o.onChange || function () {};
        if (!s.el || !s.el.isConnected) {
            s.el = doc.createElement('div'); s.el.className = 'nr-bar-strip'; s.el.setAttribute('data-strip', id);
            o.bar.appendChild(s.el);
            s.el.addEventListener('click', function (e) { click(s, e); });
            if (o.host && root.ResizeObserver) new root.ResizeObserver(function () { s.el.hidden = !o.host.offsetParent; }).observe(o.host);
        }
        if (s.cab === o.cabinetId) return;
        s.cab = o.cabinetId; s.items = rd('nr_strip_arts_' + s.cab) || []; s.sel = rd('nr_strip_' + id + '_' + s.cab) || []; paint(s);
        var cab = s.cab;
        Promise.resolve(o.db.from('rnp_articles').select('nm_id,name,photo_url,subject_name').eq('cabinet_id', cab).eq('is_active', true).order('nm_id')).then(function (r) {
            if (s.cab !== cab || !r || r.error || !r.data) return;
            s.items = r.data; wr('nr_strip_arts_' + cab, r.data);
            var have = {}; r.data.forEach(function (a) { have[a.nm_id] = 1; });
            var n = s.sel.length; s.sel = s.sel.filter(function (x) { return have[x]; });
            paint(s); if (n !== s.sel.length) s.onChange();
        }, function () { /* остаётся прошлый список */ });
    }
    /** Выбранные артикулы или null, если показывать всё (в том числе на телефоне, где полосы нет). */
    function selected(id) { var s = ST[id]; return s && s.sel.length && s.el && root.innerWidth > 768 ? s.sel : null; }
    function has(id, nm) { var s = selected(id); return !s || s.indexOf(String(nm)) >= 0; }
    /** Все артикулы полосы (для страниц, где у выбранного артикула может не быть своих данных) */
    function items(id) { return ST[id] ? ST[id].items : []; }
    root.NrStrip = { attach: attach, selected: selected, has: has, items: items };
})(typeof window !== 'undefined' ? window : globalThis);
