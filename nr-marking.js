/* Товары → Маркировка (владелец, 23 декабря 2026, макет «Маркировка», «делай на сайте»).
 * Вид «с составом» (владелец, 23 декабря 2026): артикул продавца и артикул WB, наш артикул, состав, ТН-ВЭД в строке, копируются нажатием; размеры одной цифрой.
 * Один цвет = одна строка одной высоты, хоть 2 размера, хоть 12; по нажатию под ней открываются размеры с GTIN и баркодом.
 * Менеджер меняет только «Текшер» и «ВБаркод» (по размеру или на весь цвет), остальное с сайта не правится (база: функция marking_set). */
(function (root) {
    'use strict';
    var doc = root.document;
    var FLAGS = [['teksher', 'Текшер'], ['vbarkod', 'ВБаркод']];
    var COLS = 'id,gtin,brand,name,variant,size,wb_barcode,grp,sort,nm_id,wb_article,composition,tnved,teksher,vbarkod,note';
    /* Сезоны (владелец, 23 декабря 2026): кнопки над списком. В «Лето» четыре модели из таблицы планирования и гипюр, в обоих кабинетах */
    var SEASONS = ['Лето', 'Осень', 'Зима', 'Весна', 'Всесезонные'];
    var SEASON_OF = {
        'Костюм-рубашка': 'Лето', 'Кимоно принт': 'Лето', 'Сингапур короткий': 'Лето', 'Сингапур длинный': 'Лето', 'Костюм гипюр': 'Лето',
        'Свитер': 'Зима', 'Пиджак короткий': 'Весна', 'Пиджак овал': 'Весна', 'Пиджак прямой': 'Весна', 'Костюм с жакетом': 'Весна'
    };
    function seasonOf(it) { return SEASON_OF[it.g] || 'Всесезонные'; }
    var S = { season: '', cab: '', rows: [], items: [], load: false, err: false, q: '', open: {}, tok: 0 };
    var TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5"/></svg>';
    var CHEV = '<svg class="mk-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg>';

    /* ───── данные ───── */
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
    function lsGet(k, d) { try { var v = JSON.parse(root.localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } }
    function lsSet(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* память устройства недоступна */ } }
    /** Строки базы → цвета: порядок как в таблице, размеры внутри цвета */
    function group(rows) {
        var by = {}, out = [];
        rows.slice().sort(function (a, b) { return (a.sort || 0) - (b.sort || 0) || String(a.gtin || '').localeCompare(String(b.gtin || '')); }).forEach(function (r) {
            var k = [r.grp || '', r.name, r.variant].join('|');
            if (!by[k]) { by[k] = { k: k, g: r.grp || 'Остальное', r: r, s: [] }; out.push(by[k]); }
            by[k].s.push(r); if (r.nm_id && !by[k].r.nm_id) by[k].r = r;
        });
        // строки одной группы стоят рядом, даже если в таблице они разбросаны
        var gs = []; out.forEach(function (x) { if (gs.indexOf(x.g) < 0) gs.push(x.g); });
        return gs.reduce(function (a, g) { return a.concat(out.filter(function (x) { return x.g === g; })); }, []);
    }
    function withGtin(it) { return it.s.filter(function (r) { return r.gtin; }); }
    function count(it, f) { return withGtin(it).filter(function (r) { return r[f]; }).length; }
    /** Поиск (Cmd+F) ищет по всему списку; без него действует полоса артикулов */
    function visible(it) {
        var q = S.q.trim().toLowerCase();
        if (q) return [it.g, it.r.name, it.r.variant, first(it, 'wb_article'), it.r.nm_id, compose(first(it, 'composition')), first(it, 'tnved')].concat(it.s.map(function (r) { return r.gtin + ' ' + r.wb_barcode + ' ' + (r.note || ''); })).join(' ').toLowerCase().indexOf(q) >= 0;
        if (S.season) return seasonOf(it) === S.season;
        return !root.NrStrip || root.NrStrip.has('marking', it.r.nm_id);
    }
    /** Порядок списка: связки WB как в РНП, внутри порядок артикулов РНП; несвязанные с WB в конце по группам таблицы. → [{ name, idx }] */
    function sections(items, groups) {
        var by = {}, used = {}, out = [], rest = [];
        items.forEach(function (it, i) { var n = it.r.nm_id; if (n) (by[n] = by[n] || []).push(i); });
        groups.forEach(function (g) {
            var idx = []; g.items.forEach(function (a) { (by[a.nm_id] || []).forEach(function (i) { idx.push(i); used[i] = 1; }); });
            if (idx.length) out.push({ name: g.name, idx: idx });
        });
        items.forEach(function (it, i) {
            if (used[i]) return;
            var x = rest.filter(function (r) { return r.g === it.g; })[0];
            if (!x) { x = { g: it.g, name: it.g + (groups.length ? ' · нет в РНП' : ''), idx: [] }; rest.push(x); }
            x.idx.push(i);
        });
        return out.concat(rest.map(function (r) { return { name: r.name, idx: r.idx }; }));
    }

    /** Выбранные в полосе артикулы, для которых GTIN ещё не заводили */
    function missing() {
        var sel = root.NrStrip && root.NrStrip.selected('marking'); if (!sel || S.season || S.q.trim()) return [];
        return root.NrStrip.items('marking').filter(function (a) { var n = String(a.nm_id); return sel.indexOf(n) >= 0 && !S.items.some(function (it) { return String(it.r.nm_id) === n; }); });
    }

    /* ───── разметка ───── */
    function photo(nm) {
        var u = ''; try { u = nm && root.RNP && root.RNP.wbPhotoUrl ? root.RNP.wbPhotoUrl(nm, 'c246x328') || '' : ''; } catch (_) { u = ''; }
        return '<span class="mk-ph">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '') + '</span>';
    }
    function box(n, m, attr, label, text) {
        var st = m && n === m ? 'true' : n ? 'mixed' : 'false';
        return '<button type="button" class="mk-ck" role="checkbox" aria-checked="' + st + '" aria-label="' + esc(label) + '" ' + attr + (m ? '' : ' disabled') + '><u>' + TICK + '</u>' + (text ? '<em>' + text + '</em>' : '') + '</button>';
    }
    function code(v, cls, none) { return v ? cp(v, cls) : '<span class="mk-no ' + cls + '">' + none + '</span>'; }
    /** Копируемое значение: нажатие кладёт в буфер v, показываем text */
    function cp(v, cls, text) { return '<button type="button" class="mk-cp ' + cls + '" data-cp="' + esc(v) + '" title="Скопировать">' + esc(text || v) + '</button>'; }
    /** Первое непустое значение по размерам цвета */
    function first(it, f) { var x = it.s.filter(function (r) { return r[f]; })[0]; return x ? x[f] : ''; }
    /** «хлопок 30%полиэстер 70%» → «Хлопок 30%, полиэстер 70%» */
    function compose(v) { var s = String(v || '').replace(/\s*,\s*/g, ', ').replace(/%\s*(?=[а-яёa-z])/gi, '%, ').trim().toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
    function lb(t) { return '<i class="mk-lb">' + t + '</i>'; }
    function rowHtml(it, i) {
        var o = !!S.open[it.k], r = it.r, m = withGtin(it).length, all = it.s.length, art = first(it, 'wb_article'), comp = compose(first(it, 'composition')), tn = first(it, 'tnved');
        return '<div class="mk-row" data-o="' + i + '" role="button" tabindex="0" aria-expanded="' + o + '">' + photo(r.nm_id) +
            '<div class="mk-nm">' + (art ? cp(art, 'mk-art') : '<span class="mk-no">нет артикула продавца</span>') + (r.nm_id ? cp(r.nm_id, 'mk-wb', 'WB ' + r.nm_id) : '<small>с WB не связан</small>') + '</div>' +
            '<div class="mk-our">' + cp(r.name, 'mk-own') + '<small>' + esc([String(r.variant || '').toLowerCase(), String(r.brand || '').toUpperCase()].filter(Boolean).join(' · ')) + '</small></div>' +
            '<div class="mk-cmp">' + lb('Состав') + (comp ? cp(comp, '') : '<span class="mk-no">нет</span>') + '</div>' +
            '<div class="mk-tn">' + lb('ТН-ВЭД') + (tn ? cp(tn, '') : '<span class="mk-no">нет</span>') + '</div>' +
            '<div class="mk-sz">' + lb('Размеров') + '<b>' + all + '</b>' + (m < all ? '<small class="mk-no">' + (all - m) + ' без GTIN</small>' : '') + '</div>' +
            '<div class="mk-chs">' + FLAGS.map(function (f) { var n = count(it, f[0]); return '<div class="mk-ch"><i>' + f[1] + '</i>' + box(n, m, 'data-a="' + i + '" data-f="' + f[0] + '"', f[1] + ', все размеры', n + '/' + all) + '</div>'; }).join('') + '</div>' + CHEV + '</div>' + (o ? sizesHtml(it, i) : '');
    }
    function sizesHtml(it, i) {
        var nt = it.s.some(function (r) { return r.note; });
        return '<div class="mk-in' + (nt ? ' nt' : '') + '"><div class="mk-ln h"><span>Размер</span><span>GTIN</span><span>Баркод WB</span>' + FLAGS.map(function (f) { return '<span>' + f[1] + '</span>'; }).join('') + (nt ? '<span>Комментарий</span>' : '') + '</div>' +
            it.s.map(function (x, j) {
                return '<div class="mk-ln"><b>' + esc(x.size) + '</b>' + code(x.gtin, 'gt', 'нет GTIN') + code(x.wb_barcode, 'bc', it.r.nm_id ? 'нет на WB' : 'нет') +
                    FLAGS.map(function (f) { return box(x[f[0]] ? 1 : 0, x.gtin ? 1 : 0, 'data-s="' + i + ',' + j + '" data-f="' + f[0] + '"', f[1] + ', размер ' + x.size); }).join('') + (nt ? '<small class="mk-nt">' + esc(x.note) + '</small>' : '') + '</div>';
            }).join('') + '</div>';
    }
    function skelHtml() {
        var sk = function (w, h) { return root.NrSk ? root.NrSk.Skeleton(w, h, 6) : ''; }, o = '';
        for (var i = 0; i < 9; i++) o += '<div class="mk-it"><div class="mk-row"><span class="mk-ph"></span><div class="mk-nm">' + sk('72%', 13) + '</div><div class="mk-our">' + sk('64%', 13) + '</div><div class="mk-cmp">' + sk('70%', 13) + '</div><div class="mk-tn">' + sk(72, 13) + '</div><div class="mk-sz">' + sk(18, 16) + '</div><div class="mk-chs"><div class="mk-ch">' + sk(30, 30) + '</div><div class="mk-ch">' + sk(30, 30) + '</div></div></div></div>';
        return root.NrSk ? root.NrSk.wrap(o) : o;
    }
    function listHtml() {
        if (!S.rows.length) {
            if (S.err) return root.NrUi.failHtml('gtin', open);
            return S.load ? skelHtml() : '<div class="rp-empty"><b>GTIN пока не загружены</b></div>';
        }
        var h = '';
        sections(S.items, root.NrStrip && !S.season ? root.NrStrip.groups('marking') : []).forEach(function (g) {
            var idx = g.idx.filter(function (i) { return visible(S.items[i]); }); if (!idx.length) return;
            h += '<div class="mk-grp">' + esc(g.name) + '<i>' + idx.length + '</i></div>' + idx.map(function (i) { var it = S.items[i]; return '<div class="mk-it' + (S.open[it.k] ? ' open' : '') + '" data-i="' + i + '">' + rowHtml(it, i) + '</div>'; }).join('');
        });
        var no = missing();
        if (no.length) h += '<div class="mk-grp">GTIN не заведены<i>' + no.length + '</i></div>' + no.map(function (a) { return '<div class="mk-it mk-none"><div class="mk-row">' + photo(a.nm_id) + '<div class="mk-nm"><b>' + esc(a.name) + '</b><small>WB ' + esc(a.nm_id) + '</small></div></div></div>'; }).join('');
        return h || '<div class="rp-empty"><b>' + (S.season && !S.q.trim() ? 'В этом сезоне товаров с GTIN пока нет' : 'Ничего не нашлось') + '</b></div>';
    }

    /* ───── страница ───── */
    function pane() { return doc.getElementById('rnp-gtin-pane'); }
    function frame(p) {
        if (p.querySelector('.mk-list')) return;
        p.innerHTML = '<div class="rps-row">' + root.NrRnpPrices.tabsHtml('gtin') + '</div>' +
            '<div class="mk-wrap"><div class="mk-top"><span class="mk-ss" role="group" aria-label="Сезон">' + SEASONS.map(function (s) { return '<button type="button" data-ss="' + s + '">' + s + '</button>'; }).join('') + '</span><input class="mk-q" id="mk-q" type="search" placeholder="Товар, GTIN или баркод" aria-label="Поиск"></div>' +
            '<div class="mk-hd"><span></span><span>Артикул</span><span>Наш арт. и цвет</span><span>Состав</span><span>ТН-ВЭД</span><span>Размеры</span><span>Текшер</span><span>ВБаркод</span><span></span></div><div class="mk-list"></div></div>';
        if (p.__mk) return;
        p.__mk = true;
        p.addEventListener('click', onClick);
        p.addEventListener('input', function (e) { if (e.target.classList.contains('mk-q')) { S.q = e.target.value; list(); } });
        doc.addEventListener('keydown', onFind);
        p.addEventListener('focusout', function (e) { if (e.target.classList.contains('mk-q') && !e.target.value) p.classList.remove('mk-find'); });
        p.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('mk-row')) { e.preventDefault(); e.target.click(); } });
    }
    /** Cmd+F / Ctrl+F на этой странице открывает поиск по товару, GTIN и баркоду; второе нажатие отдаём браузеру, Esc закрывает */
    function onFind(e) {
        var p = pane(), q = p && p.offsetParent !== null && p.querySelector('.mk-q'); if (!q) return;
        if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyF' || e.key === 'f')) {
            if (doc.activeElement === q) return;
            e.preventDefault(); p.classList.add('mk-find'); q.focus(); q.select();
        } else if (e.key === 'Escape' && doc.activeElement === q) { q.value = ''; S.q = ''; list(); q.blur(); p.classList.remove('mk-find'); }
    }
    function list() {
        var p = pane(), l = p && p.querySelector('.mk-list'); if (!l) return;
        var h = listHtml(); if (l.__h !== h || !l.firstChild) { l.innerHTML = h; l.__h = h; }
    }
    /** Сезон и полоса артикулов: действует что-то одно, повторное нажатие на сезон показывает всё */
    function setSeason(s) { S.season = s; lsSet('nr_mk_season_' + S.cab, s); if (s && root.NrStrip) root.NrStrip.clear('marking'); paintSeason(); }
    function paintSeason() {
        var p = pane(); if (!p) return;
        p.classList.toggle('mk-seas', !!S.season);
        p.querySelectorAll('[data-ss]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ss') === S.season)); });
    }
    /** Выбрали связку или артикул: показываем список с начала */
    function picked(user) {
        if (user && S.season) setSeason('');
        list(); var sel = String((root.NrStrip.selected('marking') || []).join()), w = pane() && pane().querySelector('.mk-wrap');
        if (w && sel !== S.sel) w.scrollTop = 0; S.sel = sel;
    }
    /** Перерисовать только один цвет: список не прыгает и не мигает */
    function patch(i) {
        var p = pane(), n = p && p.querySelector('.mk-it[data-i="' + i + '"]'); if (!n) return;
        var a = doc.activeElement, sel = a && n.contains(a) ? ['data-o', 'data-a', 'data-s', 'data-f'].map(function (k) { return a.hasAttribute(k) ? '[' + k + '="' + a.getAttribute(k) + '"]' : ''; }).join('') : '';
        n.classList.toggle('open', !!S.open[S.items[i].k]); n.innerHTML = rowHtml(S.items[i], i); p.querySelector('.mk-list').__h = '';
        if (sel) { var b = n.querySelector(sel); if (b) b.focus({ preventScroll: true }); }
    }
    function remember() { lsSet('nr_mk_view_' + S.cab, { open: Object.keys(S.open).filter(function (k) { return S.open[k]; }) }); }
    function saveCache() { lsSet('nr_marking_' + S.cab, S.rows); }
    function setRows(rows) { S.rows = rows; S.items = group(rows); }

    function fetchAll(cab) {
        var out = [];
        function next(from) {
            return Promise.resolve(root.supabase.from('gtin_codes').select(COLS).eq('cabinet_id', cab).order('sort').order('id').range(from, from + 999)).then(function (r) {
                if (r.error) throw r.error;
                out = out.concat(r.data || []); return (r.data || []).length === 1000 ? next(from + 1000) : out;
            });
        }
        return next(0);
    }
    function open() {
        var p = pane(), cab = String(root.NrRnpPrices.cabId() || ''); if (!p) return;
        if (cab !== S.cab) {
            var v = lsGet('nr_mk_view_' + cab, {}); S.cab = cab; S.err = false; S.q = ''; S.open = {}; (v.open || []).forEach(function (k) { S.open[k] = true; });
            S.season = lsGet('nr_mk_season_' + cab, ''); if (SEASONS.indexOf(S.season) < 0) S.season = '';
            setRows(cab ? lsGet('nr_marking_' + cab, []) : []); var q = p.querySelector('.mk-q'); if (q) q.value = ''; p.classList.remove('mk-find');
        }
        S.load = true; frame(p); paintSeason();
        if (root.NrStrip && cab && root.supabase) root.NrStrip.attach('marking', { bar: p.querySelector('.rps-row'), db: root.supabase, cabinetId: cab, onChange: picked, phone: true });
        list();
        if (!cab || !root.supabase) return;
        var tok = ++S.tok;
        fetchAll(cab).then(function (rows) { if (tok !== S.tok) return; S.load = false; S.err = false; setRows(rows); saveCache(); list(); },
            function () { if (tok !== S.tok) return; S.load = false; S.err = true; list(); });
    }

    /* ───── отметки: сразу на экране, в базу в фоне ───── */
    function mark(i, rows, f, v) {
        rows = rows.filter(function (r) { return r.gtin && r[f] !== v; }); if (!rows.length) return;
        S.tok++; S.load = false; // ответ, запрошенный до отметки, её не сотрёт
        rows.forEach(function (r) { r[f] = v; }); patch(i); saveCache();
        var cab = S.cab;
        Promise.resolve(root.supabase.rpc('marking_set', { p_ids: rows.map(function (r) { return r.id; }), p_field: f, p_value: v })).then(function (r) { if (r && r.error) throw r.error; }).catch(function () {
            root.NrUi.toast('error', 'Не удалось сохранить', 'Повторите ещё раз');
            if (cab !== S.cab) { try { root.localStorage.removeItem('nr_marking_' + cab); } catch (_) { /* память устройства недоступна */ } return; }
            rows.forEach(function (r) { r[f] = !v; }); patch(i); saveCache();
        });
    }
    function onClick(e) {
        var b = e.target.closest('[data-ss],[data-vw],[data-cp],[data-a],[data-s],[data-o]'); if (!b) return;
        if (b.hasAttribute('data-ss')) { var ss = b.getAttribute('data-ss'), q = pane().querySelector('.mk-q'); S.q = q.value = ''; setSeason(ss === S.season ? '' : ss); list(); pane().querySelector('.mk-wrap').scrollTop = 0; return; }
        if (b.hasAttribute('data-vw')) { root.NrRnpPrices.setView(b.getAttribute('data-vw')); return; }
        if (b.hasAttribute('data-cp')) { try { root.navigator.clipboard.writeText(b.getAttribute('data-cp')).then(function () { root.NrUi.toast('success', 'Скопировано'); }, function () { /* буфер закрыт */ }); } catch (_) { /* буфера нет */ } return; }
        var f = b.getAttribute('data-f'), i, it;
        if (b.hasAttribute('data-a')) { i = +b.getAttribute('data-a'); it = S.items[i]; mark(i, it.s, f, count(it, f) < withGtin(it).length); return; }
        if (b.hasAttribute('data-s')) { var x = b.getAttribute('data-s').split(','); i = +x[0]; var r = S.items[i].s[+x[1]]; mark(i, [r], f, !r[f]); return; }
        i = +b.getAttribute('data-o'); it = S.items[i]; S.open[it.k] = !S.open[it.k]; remember(); patch(i);
    }
    root.NrMarking = { open: open, _group: group, _sections: sections, _seasonOf: seasonOf, _compose: compose };
    if (typeof module !== 'undefined') module.exports = root.NrMarking;
})(typeof window !== 'undefined' ? window : globalThis);
