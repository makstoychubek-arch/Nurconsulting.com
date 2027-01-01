/* Себестоимость по каждому цвету (владелец, 1 января 2027: «внутри склейки выбрать одну, чёрный, и указать себестоимость; новый кабинет: РНП предупреждает, что её нет»).
   ОКНО: фото артикулов, под каждым своё поле, сверху «Всем сразу». ПЛАШКА: в РНП и «Товарах», если у части артикулов себестоимости нет.
   Запись: rnp_articles.cost_price; экран меняется сразу (событие nr-cost), не записалось: значения возвращаются. */
(function (root) {
    'use strict';
    var doc = root.document;
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function val(s) { s = String(s == null ? '' : s).replace(/[\s\u00a0]/g, '').replace(',', '.'); var n = Number(s); return s && isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0; }
    function art(n) { var a = n % 10, b = n % 100; return a === 1 && b !== 11 ? 'артикула' : 'артикулов'; }
    /** Что изменилось: { значение: [артикулы] }. Нетронутые поля не пишем */
    function diff(items, typed) { var by = {}; items.forEach(function (a) { if (!(a.nm_id in typed)) return; var v = val(typed[a.nm_id]); if (v !== (Number(a.cost_price) || 0)) (by[v] = by[v] || []).push(a.nm_id); }); return by; }
    /** Цифра в кружке: одна на всех, «от и до» или «нет» */
    function ring(items) { var v = items.map(function (a) { return Number(a.cost_price) || 0; }), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); return !hi ? '' : lo === hi ? String(lo) : (lo || '?') + '–' + hi; }
    var api = { diff: diff, ring: ring, val: val };
    root.NrCost = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (!doc) return;
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function sb() { return root.supabase; }
    function toast(t, a, b) { if (root.NrUi) root.NrUi.toast(t, a, b || ''); }
    function pic(a) { if (a.photo_url) return String(a.photo_url).replace('/images/big/', '/images/c246x328/'); try { return root.RNP.wbPhotoUrl(a.nm_id, 'c246x328') || ''; } catch (e) { return ''; } }
    function tell(c, map) { doc.dispatchEvent(new CustomEvent('nr-cost', { detail: { cab: c, map: map } })); }

    function save(c, items, by) {
        var now = {}, old = {}, vals = Object.keys(by), n = 0;
        items.forEach(function (a) { old[a.nm_id] = Number(a.cost_price) || 0; });
        vals.forEach(function (v) { by[v].forEach(function (nm) { now[nm] = Number(v); n++; }); });
        tell(c, now); toast('success', 'Себестоимость сохранена', n + ' арт.');
        vals.reduce(function (p, v) {
            return p.then(function () { return sb().from('rnp_articles').update({ cost_price: Number(v) }).eq('cabinet_id', c).in('nm_id', by[v]); }).then(function (r) { if (r && r.error) throw r.error; by[v].forEach(function (nm) { delete old[nm]; }); });
        }, Promise.resolve()).catch(function (e) {
            if (root.console) console.warn('[nr-cost]', e && e.message);
            var back = {}; Object.keys(now).forEach(function (nm) { if (nm in old) back[nm] = old[nm]; }); tell(c, back); toast('error', 'Себестоимость не сохранилась', 'Попробуйте ещё раз');
        }).then(function () { doc.dispatchEvent(new Event('nr-articles-changed')); });
    }
    api.open = function (items, title) {
        if (!items.length || !root.NrUi) return; var c = cab(), typed = {};
        var d = root.NrUi.dialog({ title: 'Себестоимость', size: 'm',
            body: '<div class="nc"><label class="nc-all"><span>' + esc(title || 'Артикулы') + '<small>' + items.length + ' арт., цена за 1 шт</small></span><input inputmode="decimal" autocomplete="off" placeholder="Всем сразу" aria-label="Себестоимость всем сразу"></label><div class="nc-g">' +
                items.map(function (a) { var p = pic(a), v = Number(a.cost_price) || 0; return '<label title="' + esc(a.name) + '"><span class="nc-p">' + (p ? '<img src="' + esc(p) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span><small>' + esc(a.name || a.nm_id) + '</small><input data-nm="' + a.nm_id + '" inputmode="decimal" autocomplete="off" placeholder="нет" value="' + (v || '') + '" aria-label="Себестоимость ' + esc(a.name || a.nm_id) + '"></label>'; }).join('') + '</div></div>',
            actions: [{ label: 'Отмена' }, { label: 'Сохранить', primary: true, onClick: function () { var by = diff(items, typed); if (Object.keys(by).length) save(c, items, by); } }] });
        var one = [].slice.call(d.el.querySelectorAll('[data-nm]'));
        d.el.addEventListener('input', function (e) {
            var i = e.target, nm = i.getAttribute('data-nm'); if (nm) { typed[nm] = i.value; return; }
            if (i.closest('.nc-all')) one.forEach(function (x) { x.value = i.value; typed[x.getAttribute('data-nm')] = i.value; });
        });
        d.el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); var b = d.el.querySelector('.nru-ft button:last-child'); if (b) b.click(); } });
        return d;
    };

    /* ───── ПЛАШКА «нет себестоимости» ───── */
    var M = { cab: '', at: 0, list: [] }, mine = {};   // mine: только что внесённые, ответ базы со старым нулём их не возвращает
    function hid() { try { return localStorage.getItem('nr_nocost_' + M.cab); } catch (e) { return null; } }
    function paint() {
        var tab = doc.getElementById('tab-rnp'); if (!tab) return; var b = doc.getElementById('nr-nocost'), n = M.list.length;
        if (!n || hid() === String(n)) { if (b) b.remove(); return; }
        if (!b) { b = doc.createElement('div'); b.id = 'nr-nocost'; b.className = 'nc-bar'; b.setAttribute('role', 'status'); tab.appendChild(b); }
        b.innerHTML = '<img src="/assets/guide/face.webp" alt=""><p><b>Нет себестоимости у ' + n + ' ' + art(n) + '</b><span>Прибыль в РНП по ним завышена</span></p><button type="button" class="nc-go" data-nc="go">Указать</button><button type="button" class="nc-x" data-nc="x" aria-label="Скрыть">×</button>';
    }
    function load(force) {
        var c = cab(), tab = doc.getElementById('tab-rnp'); if (!c || !sb() || !tab || !tab.classList.contains('active') || root.NrViewer && root.NrViewer.on) return;
        if (M.cab !== c) { M = { cab: c, at: 0, list: [] }; paint(); }
        if (!force && Date.now() - M.at < 300000) return; M.at = Date.now();
        Promise.resolve(sb().from('rnp_articles').select('nm_id,name,photo_url,cost_price,archive:manual_data->archive').eq('cabinet_id', c).eq('is_active', true).or('cost_price.is.null,cost_price.eq.0').gt('nm_id', 0).limit(1000)).then(function (r) {
            if (M.cab !== c || !r || r.error) return; M.list = r.data.filter(function (a) { return !a.archive && !Number(a.cost_price) && !(mine[a.nm_id] > Date.now() - 15000); }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ru'); }); paint();
        }).catch(function () { M.at = 0; });
    }
    doc.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-nc]'); if (!b) return;
        if (b.getAttribute('data-nc') === 'go') { api.open(M.list, 'Без себестоимости'); return; }
        try { localStorage.setItem('nr_nocost_' + M.cab, M.list.length); } catch (x) { /* без памяти */ } paint();
    });
    function init() { var t = doc.getElementById('tab-rnp'); if (!t) return; new MutationObserver(function () { load(); }).observe(t, { attributes: true, attributeFilter: ['class'] }); doc.addEventListener('cabinet-changed', function () { setTimeout(load, 0); }); load(); }
    doc.addEventListener('nr-cost', function (e) { if (e.detail.cab !== M.cab) return; Object.keys(e.detail.map).forEach(function (nm) { if (Number(e.detail.map[nm])) mine[nm] = Date.now(); else delete mine[nm]; }); M.list = M.list.filter(function (a) { return !Number(e.detail.map[a.nm_id]); }); paint(); });
    doc.addEventListener('nr-articles-changed', function () { load(true); });
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
