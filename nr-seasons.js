/* Товары → «Сезоны» (от владельца, 19 декабря 2026, макет «Сезоны товаров», вариант А, «делай»).
 * Сайт сам раскладывает модели из карточек по сезонам: кнопки сезонов справа, плитки моделей слева.
 * Плитка: главное фото, название одной строкой (шрифт сам уменьшается), «Остаток группы», ряд мини-фото расцветок.
 * Нажатие открывает РНП на модели, кнопка «← Сезоны» возвращает на тот же сезон. Ручной перенос «⇄» помнится на устройстве. */
(function (root) {
    'use strict';
    var doc = root.document;
    var SEASONS = ['Лето', 'Осень', 'Зима', 'Весна', 'Всесезонные'];
    var FAM_SEASON = {
        'Кимоно принт, короткое': 'Лето', 'Кимоно однотон, короткое': 'Лето', 'Кимоно длинное': 'Лето', 'Костюм рубашечный': 'Лето', 'Костюм гипюр': 'Лето',
        'Пиджак короткий': 'Весна', 'Пиджак овал': 'Весна', 'Платье-пиджак': 'Весна', 'Костюм с жакетом': 'Весна',
        'Бомбер': 'Осень', 'Куртка-фуфайка': 'Осень',
        'Полупальто': 'Зима', 'Свитер': 'Зима', 'Спорт костюм': 'Зима', 'Велюровый костюм': 'Зима', 'Двойка велюр': 'Зима',
        'Костюм оверсайз': 'Всесезонные', 'Костюм укороченный': 'Всесезонные', 'Двойка с юбкой': 'Всесезонные'
    };
    // Семейство (модель) по названию артикула и заголовку карточки; нет правила → своё семейство по заголовку, сезон «Всесезонные»
    function famOf(a) {
        var n = String(a.name || '').toLowerCase(), t = String(a.card_title || '').toLowerCase();
        // артикулы бывают без слова «кимоно»: «Сингапур-ИП-длинный-…», «Принт-ИП-…»
        var kim = n.indexOf('кимоно') >= 0 || n.indexOf('сингапур') === 0 || (n.indexOf('принт') === 0 && t.indexOf('кимоно') >= 0);
        if (kim && n.indexOf('принт') >= 0) return 'Кимоно принт, короткое';
        if (kim && n.indexOf('длинн') >= 0) return 'Кимоно длинное';
        if (kim) return 'Кимоно однотон, короткое';
        if (t.indexOf('бомбер') >= 0 || n.indexOf('бомбер') >= 0) return 'Бомбер';
        if (t.indexOf('фуфайка') >= 0) return 'Куртка-фуфайка';
        if (t.indexOf('полупальто') >= 0) return 'Полупальто';
        if (t.indexOf('свитер') >= 0) return 'Свитер';
        if (t.indexOf('платье') >= 0) return 'Платье-пиджак';
        if (t.indexOf('коротким жакетом') >= 0) return 'Костюм укороченный';
        if (n.indexOf('жакет') >= 0 || t.indexOf('жакетом') >= 0) return 'Костюм с жакетом';
        if (t.indexOf('юбк') >= 0 || n.indexOf('юбк') >= 0) return 'Двойка с юбкой';
        if (n.indexOf('гипюр') >= 0 || t.indexOf('кружев') >= 0) return 'Костюм гипюр';
        if (t.indexOf('рубаш') >= 0 || n.indexOf('рубаш') >= 0 || (t.indexOf('летний') >= 0 && t.indexOf('двойка') >= 0)) return 'Костюм рубашечный';
        if (t.indexOf('велюр') >= 0 && t.indexOf('двойка') >= 0) return 'Двойка велюр';
        if (t.indexOf('велюр') >= 0) return 'Велюровый костюм';
        if (t.indexOf('спорт') >= 0) return 'Спорт костюм';
        if (t.indexOf('пиджак') >= 0) return t.indexOf('укороченный') >= 0 ? 'Пиджак короткий' : 'Пиджак овал';
        if (n.indexOf('оверсайз') >= 0 || t.indexOf('костюм брючный классический оверсайз') >= 0) return 'Костюм оверсайз';
        return String(a.card_title || a.name || 'Без названия').trim() || 'Без названия';
    }
    function seasonOfFam(f, ov) { return (ov && ov[f]) || FAM_SEASON[f] || 'Всесезонные'; }
    function plural(n, one, few, many) { var a = n % 10, b = n % 100; return n + ' ' + (b > 10 && b < 15 ? many : a === 1 ? one : a > 1 && a < 5 ? few : many); }
    // Группы моделей: [{t, s, arts:[{nm,img}], o, st}]; ov — ручные переносы {семейство: сезон}
    function build(arts, stock, ord, ov) {
        var g = {}, order = [];
        (arts || []).forEach(function (a) {
            var f = famOf(a); if (!g[f]) { g[f] = { t: f, s: seasonOfFam(f, ov), arts: [], o: 0, st: 0 }; order.push(f); }
            var x = g[f]; x.arts.push({ nm: a.nm_id, img: a.photo_url || '' });
            x.o += Number((ord || {})[a.nm_id]) || 0; x.st += Number((stock || {})[a.nm_id]) || 0;
        });
        return order.map(function (k) { return g[k]; }).sort(function (a, b) { return b.o - a.o || b.st - a.st; });
    }
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
    function th(u) { return String(u || '').replace('/big/', '/c246x328/'); }

    /** Время года сейчас: с него открывается страница */
    function now() { return ['Зима', 'Весна', 'Лето', 'Осень'][Math.floor((new Date().getMonth() + 1) % 12 / 3)]; }
    var S = { cab: '', groups: null, cur: now(), loading: false, token: 0, back: false, ov: {} };
    function sb() { return root.supabase; }
    function cabId() { var c = root.currentCabinetId; if (c) return c; try { return root.localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function lsGet(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch (e) { return null; } }
    function lsSet(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* память устройства недоступна */ } }
    function pageAll(make) {
        var out = [], from = 0, step = 1000;
        return (function next() {
            return Promise.resolve(make().range(from, from + step - 1)).then(function (r) {
                if (r && r.error) throw r.error; var d = (r && r.data) || []; out = out.concat(d);
                if (d.length < step) return out; from += step; return next();
            });
        })();
    }
    function pane() {
        var p = doc.getElementById('rnp-seasons-pane'), tab = doc.getElementById('tab-rnp');
        if (!p && tab) { p = doc.createElement('div'); p.id = 'rnp-seasons-pane'; p.className = 'rp-pane'; tab.appendChild(p); p.addEventListener('click', onClick); }
        return p;
    }
    function cardHtml(x) {
        var mx = 6, cs = x.arts.slice(0, mx).map(function (a) { return '<img alt="" loading="lazy" src="' + esc(th(a.img)) + '">'; }).join('');
        var more = x.arts.length > mx ? '<span class="ss-more">+' + (x.arts.length - mx) + '</span>' : '';
        var main = x.arts[0] && x.arts[0].img;
        return '<div class="ss-card" role="button" tabindex="0" data-f="' + esc(x.t) + '"><span class="ss-auto">' + (S.ov[x.t] ? 'вручную' : 'авто') + '</span><button type="button" class="ss-mv" data-mv="' + esc(x.t) + '" title="Перенести в другой сезон">⇄</button>' +
            '<div class="ss-ph">' + (main ? '<img alt="" src="' + esc(th(main)) + '">' : '') + '</div><div class="ss-cb"><div class="ss-cn" title="' + esc(x.t) + '">' + esc(x.t) + '</div><div class="ss-st">Остаток группы <b>' + nf(x.st) + ' шт</b></div><div class="ss-cols">' + cs + more + '</div></div></div>';
    }
    function skelCards() { var h = ''; for (var i = 0; i < 6; i++) h += '<div class="ss-card ss-sk"><div class="ss-ph nr-skel"></div><div class="ss-cb"><div class="ss-cn nr-skel">&nbsp;</div><div class="ss-st nr-skel">&nbsp;</div><div class="ss-cols nr-skel"></div></div></div>'; return h; }
    function paint() {
        var p = pane(); if (!p) return;
        var gs = S.groups, has = function (s) { return gs.some(function (x) { return x.s === s; }); };
        // Сезон человек в этом кабинете ещё не выбирал, а в запомненном моделей нет: открываем первый, где они есть
        if (gs && gs.length && S.tap !== S.cab && !has(S.cur)) S.cur = SEASONS.filter(has)[0] || S.cur;
        var side = SEASONS.map(function (s) {
            var n = gs ? gs.filter(function (x) { return x.s === s; }).length : '';
            return '<button type="button" class="ss-sb' + (s === S.cur ? ' on' : '') + '" data-s="' + s + '">' + s + ' <b>' + (gs ? n : '') + '</b></button>';
        }).join('');
        var list = gs ? gs.filter(function (x) { return x.s === S.cur; }) : [], orders = list.reduce(function (a, x) { return a + x.o; }, 0);
        var body = !gs ? (S.err ? root.NrUi.failHtml('seasons', function () { S.err = false; load(); }) : skelCards()) : (list.length ? list.map(cardHtml).join('') : '<div class="ss-empty">В этом сезоне пока нет моделей</div>');
        var tb = ''; try { tb = '<div class="rps-row">' + root.NrRnpPrices.tabsHtml('seasons') + '</div>'; } catch (er) { /* вкладки подставятся при следующей отрисовке */ }
        p.innerHTML = tb + '<div class="ss-wrap"><div class="ss-main"><div class="ss-sh"><h2>' + S.cur + '</h2><span>' + (gs ? plural(list.length, 'модель', 'модели', 'моделей') + ' · ' + plural(orders, 'заказ', 'заказа', 'заказов') + ' за 7 дней' : '') + '</span></div><div class="ss-grid">' + body + '</div></div>' +
            '<div class="ss-side">' + side + '<div class="ss-note"><b>Автоматически.</b> Модель попадает в сезон по названию и категории. Перенос вручную: «⇄» на плитке.</div></div></div>';
        fit();
    }
    function fit() {
        var p = doc.getElementById('rnp-seasons-pane'); if (!p) return;
        Array.prototype.forEach.call(p.querySelectorAll('.ss-cn'), function (e) { var s = 14; e.style.fontSize = s + 'px'; while (e.scrollWidth > e.clientWidth && s > 8) { s -= 0.5; e.style.fontSize = s + 'px'; } });
    }
    function menu(btn, fam) {
        var old = doc.getElementById('ss-menu'); if (old) old.remove();
        var m = doc.createElement('div'); m.id = 'ss-menu';
        m.innerHTML = SEASONS.map(function (s) { return '<button type="button" data-to="' + s + '">' + s + '</button>'; }).join('') + (S.ov[fam] ? '<button type="button" data-to="">Вернуть автоматически</button>' : '');
        var r = btn.getBoundingClientRect(); m.style.top = Math.min(r.bottom + 4, root.innerHeight - 220) + 'px'; m.style.left = Math.max(8, Math.min(r.left - 100, root.innerWidth - 180)) + 'px';
        m.addEventListener('click', function (e) {
            var b = e.target.closest('[data-to]'); if (!b) return; var to = b.getAttribute('data-to');
            if (to) S.ov[fam] = to; else delete S.ov[fam];
            lsSet('nr_season_ov_' + S.cab, S.ov); regroup(); m.remove();
        });
        doc.body.appendChild(m);
    }
    if (doc) doc.addEventListener('click', function (e) { var m = doc.getElementById('ss-menu'); if (m && !e.target.closest('#ss-menu') && !e.target.closest('.ss-mv')) m.remove(); }, true);
    var RAW = null;
    function regroup() { if (RAW) { S.groups = build(RAW.arts, RAW.stock, RAW.ord, S.ov); } paint(); }
    function onClick(e) {
        var b;
        if ((b = e.target.closest('[data-vw]'))) { try { root.NrRnpPrices.setView(b.getAttribute('data-vw')); } catch (er) { /* страница цен не загружена */ } return; }
        if ((b = e.target.closest('.ss-mv'))) { menu(b, b.getAttribute('data-mv')); return; }
        if ((b = e.target.closest('.ss-sb'))) { S.cur = b.getAttribute('data-s'); S.tap = S.cab; lsSet('nr_season_cur', { s: S.cur, at: now() }); paint(); return; }
        if ((b = e.target.closest('.ss-card[data-f]'))) {
            var f = b.getAttribute('data-f'), g = (S.groups || []).filter(function (x) { return x.t === f; })[0]; if (!g || !g.arts.length) return;
            S.back = true; var nm = g.arts[0].nm;
            try { root.NrRnpPrices.setView('rnp'); } catch (er) { /* откроется как обычно */ }
            setTimeout(function () { try { root.RNP.pick(Number(nm)); } catch (er) { /* РНП ещё грузится */ } showBack(); }, 60);
        }
    }
    function showBack() {
        var o = doc.getElementById('ss-back'); if (o) o.remove();
        if (!S.back) return;
        var b = doc.createElement('button'); b.id = 'ss-back'; b.type = 'button'; b.textContent = '← Сезоны';
        b.addEventListener('click', function () { S.back = false; b.remove(); try { root.NrRnpPrices.setView('seasons'); } catch (er) { /* нечего возвращать */ } });
        doc.body.appendChild(b);
    }
    // Вызывает setView в rnp-prices.js при любой смене страницы РНП
    function onView(v) { if (v === 'seasons') { var o = doc.getElementById('ss-back'); if (o) o.remove(); S.back = false; } else if (!S.back) { var o2 = doc.getElementById('ss-back'); if (o2) o2.remove(); } }
    function load() {
        var cab = cabId(), my = ++S.token; if (!cab || !sb()) { paint(); return; }
        if (S.cab !== cab) { S.cab = cab; S.groups = null; RAW = null; S.ov = lsGet('nr_season_ov_' + cab) || {}; var c = lsGet('nr_season_raw_' + cab); if (c && c.arts) { RAW = c; S.groups = build(c.arts, c.stock, c.ord, S.ov); } }
        paint();
        var from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
        Promise.all([
            pageAll(function () { return sb().from('rnp_articles').select('nm_id,name,photo_url,card_title,subject_name,archive:manual_data->archive').eq('cabinet_id', cab).eq('is_active', true).order('nm_id'); }),
            pageAll(function () { return sb().from('wb_stocks').select('nm_id,quantity').eq('cabinet_id', cab).order('id'); }).catch(function () { return []; }),
            pageAll(function () { return sb().from('rnp_daily_data').select('nm_id,funnel_orders,orders_count').eq('cabinet_id', cab).gte('date', from).order('date').order('nm_id'); }).catch(function () { return []; })
        ]).then(function (r) {
            if (my !== S.token) return;
            r[0] = r[0].filter(function (a) { return !a.archive; }); // старые товары нужны только в РНП
            var st = {}, o = {}; r[1].forEach(function (x) { st[x.nm_id] = (st[x.nm_id] || 0) + (Number(x.quantity) || 0); });
            r[2].forEach(function (x) { o[x.nm_id] = (o[x.nm_id] || 0) + (Number(x.funnel_orders) || Number(x.orders_count) || 0); });
            RAW = { arts: r[0], stock: st, ord: o }; lsSet('nr_season_raw_' + cab, { arts: r[0].map(function (a) { return { nm_id: a.nm_id, name: a.name, photo_url: a.photo_url, card_title: a.card_title }; }), stock: st, ord: o });
            S.err = false; S.groups = build(RAW.arts, st, o, S.ov); paint();
        }, function () { if (my === S.token && !S.groups) { S.err = true; paint(); } });
    }
    function open() { var s = lsGet('nr_season_cur'); if (s && s.at === now() && SEASONS.indexOf(s.s) >= 0) S.cur = s.s; /* наступило другое время года: выбор прошлого сезона не держим */ load(); }
    if (doc) doc.addEventListener('cabinet-changed', function () { S.cab = ''; var t = doc.getElementById('tab-rnp'); if (t && t.classList.contains('ss-on')) open(); });
    root.NrSeasons = { open: open, onView: onView, _famOf: famOf, _build: build, _seasonOfFam: seasonOfFam, SEASONS: SEASONS };
    if (typeof module !== 'undefined') module.exports = root.NrSeasons;
})(typeof window !== 'undefined' ? window : globalThis);
