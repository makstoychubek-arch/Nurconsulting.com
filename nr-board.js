/* «Задачи» (доска как в Trello, 17 декабря 2026, владелец: «задачи… слева в меню, для меня и для команды… перетащить в выполнено», «делай»).
 * Страница только для команды. Колонки: по одной на кабинет и последняя «Выполнено». Карточка: заголовок, метка площадки (WB / Ozon),
 * артикул, ответственный, чек-лист со счётчиком, «создана <дата>». Карточку можно перетащить в другой кабинет, готовую в «Выполнено»
 * (и обратно), порядок внутри колонки запоминается. Нажатие на карточку открывает окно с чек-листом.
 * Всё оптимистично: экран меняется сразу, база пишется в фоне, при ошибке откат и короткое сообщение. Данные из памяти устройства показываются сразу.
 * Таблица board_tasks (миграция 20261217500000), права только у сотрудников. */
(function (root) {
    'use strict';
    var doc = root.document;
    var TEAM = ['Марлен', 'Ольга', 'Инсия', 'Муха'];
    var MP = { wb: 'WB', oz: 'Ozon' };
    var KEY = 'nr_board_v1';
    var S = { host: null, sb: null, cabs: null, tasks: null, mp: 'wb', arts: {}, openId: null, addIn: null, drag: null, fresh: false };

    function num(v) { var n = +v; return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти устройства */ } }
    function uid() { try { if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID(); } catch (e) { /* старый браузер */ } return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
    function fd(iso) { var d = new Date(iso); if (isNaN(d)) return ''; return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Asia/Bishkek' }).replace('.', ''); }

    /** Чек-лист: сколько пунктов выполнено из скольких. */
    function progress(items) {
        var a = Array.isArray(items) ? items : [];
        return { d: a.filter(function (x) { return x && x.d; }).length, n: a.length };
    }
    function byPos(x, y) { return (num(x.pos) - num(y.pos)) || String(x.created_at || '').localeCompare(String(y.created_at || '')); }
    /** Какие задачи показываем при выбранной площадке («all» = обе). */
    function visible(tasks, mp) { return (tasks || []).filter(function (t) { return mp === 'all' || t.mp === mp; }); }
    /** Колонки: кабинеты по порядку (только невыполненные задачи) и «Выполнено» (свежие сверху). */
    function columns(cabs, tasks, mp) {
        var v = visible(tasks, mp);
        var cols = (cabs || []).map(function (c) {
            return { id: c.id, name: c.name, done: false, list: v.filter(function (t) { return !t.done && t.cabinet_id === c.id; }).sort(byPos) };
        });
        cols.push({ id: 'done', name: 'Выполнено', done: true, list: v.filter(function (t) { return t.done; }).sort(function (x, y) { return String(y.done_at || '').localeCompare(String(x.done_at || '')); }) });
        return cols;
    }
    /** Что поменять у задачи при перетаскивании: target = id кабинета или «done»; before = id карточки, перед которой встаёт (или пусто = в конец). */
    function dropPatch(tasks, task, target, before, nowIso) {
        if (target === 'done') return { done: true, done_at: nowIso || new Date().toISOString() };
        var list = (tasks || []).filter(function (t) { return !t.done && t.cabinet_id === target && t.id !== task.id; }).sort(byPos);
        var pos, i = before ? list.map(function (t) { return t.id; }).indexOf(before) : -1;
        if (i < 0) pos = list.length ? num(list[list.length - 1].pos) + 1 : 1;
        else pos = i === 0 ? num(list[0].pos) - 1 : (num(list[i - 1].pos) + num(list[i].pos)) / 2;
        return { cabinet_id: target, done: false, done_at: null, pos: pos };
    }
    function nextPos(tasks, cab) {
        var m = 0; (tasks || []).forEach(function (t) { if (t.cabinet_id === cab && !t.done) m = Math.max(m, num(t.pos)); });
        return m + 1;
    }

    function ico(p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; }
    function card(t, showCab, cabs) {
        var p = progress(t.items), cab = '';
        if (showCab) { var c = (cabs || []).filter(function (x) { return x.id === t.cabinet_id; })[0]; cab = c ? c.name : ''; }
        return '<div class="bd-c' + (t.done ? ' is-done' : '') + '" draggable="true" data-id="' + esc(t.id) + '">' +
            '<div class="bd-lb"><i class="' + esc(t.mp) + '" title="' + esc(MP[t.mp] || '') + '"></i></div>' +
            '<div class="bd-r"><button type="button" class="bd-ck" data-a="tg" aria-label="' + (t.done ? 'Вернуть в работу' : 'Отметить выполненной') + '"></button><div class="bd-tt">' + esc(t.title) + '</div></div>' +
            ((t.article || cab) ? '<div class="bd-ar">' + esc([t.article, cab].filter(Boolean).join(' · ')) + '</div>' : '') +
            '<div class="bd-bd">' + (p.n ? '<span class="bd-pg' + (p.d === p.n ? ' full' : '') + '">' + ico('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>') + p.d + '/' + p.n + '</span>' : '') +
            '<span>создана ' + esc(fd(t.created_at)) + '</span>' + (t.assignee ? '<span class="bd-av" title="' + esc(t.assignee) + '">' + esc(t.assignee.slice(0, 2)) + '</span>' : '') + '</div></div>';
    }
    function addForm(c) {
        return '<div class="bd-add" data-cab="' + esc(c.id) + '"><textarea id="bd-atx" rows="2" placeholder="Заголовок карточки…" maxlength="300"></textarea>' +
            '<div class="bd-row"><input id="bd-aar" list="bd-dl-art" placeholder="Артикул" maxlength="120" autocomplete="off"><input id="bd-awh" list="bd-dl-who" placeholder="Кто" maxlength="40" autocomplete="off"></div>' +
            '<div class="bd-row"><select id="bd-amp"><option value="wb"' + (S.mp !== 'oz' ? ' selected' : '') + '>WB</option><option value="oz"' + (S.mp === 'oz' ? ' selected' : '') + '>Ozon</option></select>' +
            '<button type="button" class="bd-ok" data-a="addok">Добавить</button><button type="button" class="bd-no" data-a="addno" aria-label="Отмена">×</button></div></div>';
    }
    function colHtml(c, cabs) {
        var h = '<section class="bd-col' + (c.done ? ' is-done' : '') + '" data-col="' + esc(c.id) + '"><div class="bd-ch"><b>' + esc(c.name) + '</b><span>' + c.list.length + '</span></div><div class="bd-ls">' +
            (c.list.length ? c.list.map(function (t) { return card(t, c.done, cabs); }).join('') : '<div class="bd-em">' + (c.done ? 'Перетащи сюда готовую карточку' : 'Нет карточек') + '</div>') + '</div>';
        if (!c.done) h += S.addIn === c.id ? addForm(c) : '<button type="button" class="bd-ab" data-a="add" data-cab="' + esc(c.id) + '"><span>+</span> Добавить карточку</button>';
        return h + '</section>';
    }
    function head(cols) {
        var open = 0, dn = 0; cols.forEach(function (c) { if (c.done) dn = c.list.length; else open += c.list.length; });
        return '<div class="bd-hd"><span class="bd-sub">' + (cols.length ? 'к выполнению ' + open + ' · выполнено ' + dn : '') + '</span>' +
            '<div class="bd-pill" id="bd-mp" role="tablist"><button type="button" data-m="wb" class="' + (S.mp === 'wb' ? 'on' : '') + '">WB</button><button type="button" data-m="oz" class="' + (S.mp === 'oz' ? 'on' : '') + '">Ozon</button><button type="button" data-m="all" class="' + (S.mp === 'all' ? 'on' : '') + '">Вместе</button></div></div>';
    }
    function dls() {
        var arts = []; Object.keys(S.arts).forEach(function (k) { (S.arts[k] || []).forEach(function (a) { if (arts.indexOf(a) < 0) arts.push(a); }); });
        var who = TEAM.slice(); (S.tasks || []).forEach(function (t) { if (t.assignee && who.indexOf(t.assignee) < 0) who.push(t.assignee); });
        return '<datalist id="bd-dl-art">' + arts.map(function (a) { return '<option value="' + esc(a) + '">'; }).join('') + '</datalist><datalist id="bd-dl-who">' + who.map(function (a) { return '<option value="' + esc(a) + '">'; }).join('') + '</datalist>';
    }
    function paint() {
        var h = S.host; if (!h) return;
        var kept = h.querySelector('.bd-bw'); var sl = kept ? kept.scrollLeft : 0;
        var keep = null; if (S.addIn) { var tx = h.querySelector('#bd-atx'); if (tx) keep = { t: tx.value, a: (h.querySelector('#bd-aar') || {}).value, w: (h.querySelector('#bd-awh') || {}).value, m: (h.querySelector('#bd-amp') || {}).value, f: doc.activeElement && doc.activeElement.id }; }
        if (!S.cabs || !S.tasks) {
            var sk = root.NrSk && root.NrSk.list ? root.NrSk.list(3) : '';
            var cols = ''; for (var i = 0; i < 4; i++) cols += '<section class="bd-col"><div class="bd-ch"><i class="nrs" style="width:46%;height:14px;border-radius:6px"></i></div><div class="bd-ls">' + sk + '</div></section>';
            h.innerHTML = '<div class="bd">' + head([]) + '<div class="bd-bw"><div class="bd-bo">' + cols + '</div></div></div>'; return;
        }
        var cs = columns(S.cabs, S.tasks, S.mp);
        h.innerHTML = '<div class="bd">' + head(cs) + '<div class="bd-bw"><div class="bd-bo">' + cs.map(function (c) { return colHtml(c, S.cabs); }).join('') + '</div></div>' +
            '<div class="bd-note">Карточку тяни мышкой в другой кабинет, готовую в «Выполнено». Нажми на карточку: чек-лист, артикул, ответственный. На телефоне готовую отмечай кружком слева.</div>' + dls() + '</div>';
        var bw = h.querySelector('.bd-bw'); if (bw) bw.scrollLeft = sl;
        if (S.addIn) {
            var t2 = h.querySelector('#bd-atx');
            if (t2) { if (keep) { t2.value = keep.t || ''; h.querySelector('#bd-aar').value = keep.a || ''; h.querySelector('#bd-awh').value = keep.w || ''; if (keep.m) h.querySelector('#bd-amp').value = keep.m; } if (!keep || keep.f === 'bd-atx' || !keep.f) t2.focus(); }
        }
        if (!S.fresh && root.NrSk && root.NrSk.reveal) { S.fresh = true; try { root.NrSk.reveal(h); } catch (e) { /* без анимации */ } }
        S.fresh = true;
        if (S.openId) mdPaint();
    }
    function save() { wr(KEY, { cabs: S.cabs, tasks: S.tasks }); }
    function toast(t) { if (root.NrUi && root.NrUi.toast) root.NrUi.toast({ title: t, type: 'warning' }); }
    function get(id) { return (S.tasks || []).filter(function (t) { return t.id === id; })[0]; }

    async function load() {
        if (!S.sb) return;
        try {
            var rs = await Promise.all([
                S.sb.from('cabinets').select('id,name').order('name', { ascending: true }),
                S.sb.from('board_tasks').select('*').order('created_at', { ascending: false }).limit(1000)
            ]);
            if (rs[0].error) throw rs[0].error; if (rs[1].error) throw rs[1].error;
            S.cabs = (rs[0].data || []).map(function (c) { return { id: c.id, name: c.name || 'Кабинет' }; });
            S.tasks = rs[1].data || [];
            save(); paint();
        } catch (e) {
            if (root.console) console.warn('[nr-board]', e && e.message);
            if (!S.cabs || !S.tasks) { if (S.host) S.host.innerHTML = '<div class="bd"><div class="bd-em">Не получилось загрузить. <button type="button" class="bd-retry" data-a="retry">Повторить</button></div></div>'; }
        }
    }
    /** Оптимистично: меняем сразу, база в фоне, при ошибке откат. */
    async function patch(id, fields) {
        var t = get(id); if (!t) return;
        var old = {}; Object.keys(fields).forEach(function (k) { old[k] = t[k]; t[k] = fields[k]; });
        save(); paint();
        try { var r = await S.sb.from('board_tasks').update(fields).eq('id', id); if (r.error) throw r.error; }
        catch (e) { Object.keys(old).forEach(function (k) { t[k] = old[k]; }); save(); paint(); toast('Не сохранилось, повторите'); }
    }
    async function add(cab, title, article, who, mp) {
        var t = { id: uid(), cabinet_id: cab, mp: mp === 'oz' ? 'oz' : 'wb', title: title, article: article, assignee: who, items: [], done: false, pos: nextPos(S.tasks, cab), created_at: new Date().toISOString(), done_at: null };
        S.tasks.push(t); S.addIn = null; save(); paint();
        try {
            var row = { id: t.id, cabinet_id: t.cabinet_id, mp: t.mp, title: t.title, article: t.article, assignee: t.assignee, items: [], done: false, pos: t.pos, created_at: t.created_at };
            var r = await S.sb.from('board_tasks').insert(row); if (r.error) throw r.error;
        } catch (e) { S.tasks = S.tasks.filter(function (x) { return x !== t; }); save(); paint(); toast('Карточка не сохранилась, повторите'); }
    }
    async function remove(id) {
        var t = get(id); if (!t) return;
        S.tasks = S.tasks.filter(function (x) { return x !== t; }); closeMd(); save(); paint();
        try { var r = await S.sb.from('board_tasks').delete().eq('id', id); if (r.error) throw r.error; }
        catch (e) { S.tasks.push(t); save(); paint(); toast('Не удалилось, повторите'); }
    }
    async function loadArts(cab) {
        if (S.arts[cab] || !S.sb) return;
        S.arts[cab] = [];
        try {
            var r = await S.sb.from('rnp_articles').select('name').eq('cabinet_id', String(cab)).limit(500);
            if (r.error) throw r.error;
            var seen = {}; S.arts[cab] = (r.data || []).map(function (x) { return String(x.name || '').trim(); }).filter(function (n) { if (!n || seen[n]) return false; seen[n] = 1; return true; }).sort();
            var d = S.host && S.host.querySelector('#bd-dl-art'); if (d) { var all = []; Object.keys(S.arts).forEach(function (k) { S.arts[k].forEach(function (a) { if (all.indexOf(a) < 0) all.push(a); }); }); d.innerHTML = all.map(function (a) { return '<option value="' + esc(a) + '">'; }).join(''); }
        } catch (e) { /* без подсказок артикулов: можно вписать руками */ }
    }

    /* ===== окно карточки ===== */
    var OV = null;
    function mdHtml(t) {
        var p = progress(t.items), cab = (S.cabs || []).filter(function (c) { return c.id === t.cabinet_id; })[0];
        return '<div class="gpl-md bd-md" style="width:min(540px,100%)"><div class="gpl-mh"><b>' + esc(cab ? cab.name : 'Задача') + '</b><button type="button" class="gpl-x" data-q="cl" aria-label="Закрыть">×</button></div><div class="gpl-mb">' +
            '<input id="bd-mt" class="bd-mt" value="' + esc(t.title) + '" maxlength="300" aria-label="Заголовок">' +
            '<div class="bd-mm"><span>создана ' + esc(fd(t.created_at)) + '</span><span>' + (t.done ? 'Выполнено' : 'К выполнению') + '</span></div>' +
            '<div class="bd-mr"><select id="bd-mmp"><option value="wb"' + (t.mp === 'wb' ? ' selected' : '') + '>WB</option><option value="oz"' + (t.mp === 'oz' ? ' selected' : '') + '>Ozon</option></select>' +
            '<input id="bd-mar" list="bd-dl-art" value="' + esc(t.article) + '" placeholder="Артикул" maxlength="120" autocomplete="off"><input id="bd-mwh" list="bd-dl-who" value="' + esc(t.assignee) + '" placeholder="Кто" maxlength="40" autocomplete="off"></div>' +
            '<h4>Чек-лист' + (p.n ? ' ' + p.d + '/' + p.n : '') + '</h4>' + (p.n ? '<div class="bd-pr"><b style="width:' + Math.round(p.d / p.n * 100) + '%"></b></div>' : '') +
            (t.items || []).map(function (x, k) { return '<div class="bd-ci' + (x.d ? ' on' : '') + '"><button type="button" class="bd-cb" data-q="ct" data-k="' + k + '" aria-label="Отметить пункт"></button><span>' + esc(x.t) + '</span><button type="button" class="bd-cx" data-q="cr" data-k="' + k + '" aria-label="Убрать пункт">×</button></div>'; }).join('') +
            '<div class="bd-ca"><input id="bd-ni" placeholder="Добавить пункт…" maxlength="200" autocomplete="off"><button type="button" class="bd-ok" data-q="ca">+</button></div>' +
            '<div class="bd-mf"><button type="button" class="bd-ok" data-q="dn">' + (t.done ? 'Вернуть в работу' : 'Выполнено') + '</button><button type="button" class="bd-dg" data-q="dl">Удалить</button></div></div></div>';
    }
    function mdPaint() {
        var t = get(S.openId); if (!t) return closeMd();
        if (!OV) { OV = doc.createElement('div'); OV.className = 'gpl-ov bd-ov'; OV.setAttribute('data-nr-blur', ''); doc.body.appendChild(OV); bindMd(); }
        var keepIn = OV.querySelector('#bd-ni'), v = keepIn ? keepIn.value : '', had = keepIn && doc.activeElement === keepIn;
        OV.innerHTML = mdHtml(t);
        var ni = OV.querySelector('#bd-ni'); if (ni) { ni.value = v; if (had) ni.focus(); }
    }
    function openMd(id) { S.openId = id; if (S.cabs) { var t = get(id); if (t) loadArts(t.cabinet_id); } mdPaint(); }
    function closeMd() { S.openId = null; if (OV) { OV.remove(); OV = null; } }
    function bindMd() {
        OV.addEventListener('click', function (e) {
            if (e.target === OV) return closeMd();
            var b = e.target.closest('[data-q]'); if (!b) return; var q = b.getAttribute('data-q'), t = get(S.openId); if (!t) return;
            if (q === 'cl') return closeMd();
            if (q === 'ct' || q === 'cr') { var k = +b.getAttribute('data-k'), items = (t.items || []).map(function (x) { return { t: x.t, d: !!x.d }; }); if (q === 'ct') items[k].d = !items[k].d; else items.splice(k, 1); return patch(t.id, { items: items }); }
            if (q === 'ca') { var i = OV.querySelector('#bd-ni'), v = i.value.trim(); if (!v) { i.focus(); return; } var it = (t.items || []).concat([{ t: v, d: false }]); i.value = ''; patch(t.id, { items: it }); setTimeout(function () { var n = OV && OV.querySelector('#bd-ni'); if (n) n.focus(); }, 0); return; }
            if (q === 'dn') { var d = !t.done; closeMd(); return patch(t.id, d ? { done: true, done_at: new Date().toISOString() } : { done: false, done_at: null, pos: nextPos(S.tasks, t.cabinet_id) }); }
            if (q === 'dl') { if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Точно удалить?'; return; } return remove(t.id); }
        });
        OV.addEventListener('change', function (e) {
            var t = get(S.openId); if (!t) return; var id = e.target.id;
            if (id === 'bd-mt') { var v = e.target.value.trim(); if (v) patch(t.id, { title: v }); else e.target.value = t.title; }
            else if (id === 'bd-mmp') patch(t.id, { mp: e.target.value === 'oz' ? 'oz' : 'wb' });
            else if (id === 'bd-mar') patch(t.id, { article: e.target.value.trim() });
            else if (id === 'bd-mwh') patch(t.id, { assignee: e.target.value.trim() });
        });
        OV.addEventListener('keydown', function (e) { if (e.target.id === 'bd-ni' && e.key === 'Enter') { e.preventDefault(); var b = OV.querySelector('[data-q=ca]'); if (b) b.click(); } });
    }

    /* ===== события доски ===== */
    function bind(h) {
        h.addEventListener('click', function (e) {
            var m = e.target.closest('#bd-mp button'); if (m) { S.mp = m.getAttribute('data-m'); wr('nr_board_mp', S.mp); return paint(); }
            var a = e.target.closest('[data-a]');
            if (a) {
                var k = a.getAttribute('data-a');
                if (k === 'retry') { S.cabs = null; S.tasks = null; paint(); return load(); }
                if (k === 'add') { S.addIn = a.getAttribute('data-cab'); paint(); return loadArts(S.addIn); }
                if (k === 'addno') { S.addIn = null; return paint(); }
                if (k === 'addok') {
                    var f = a.closest('.bd-add'), tx = h.querySelector('#bd-atx'), v = tx.value.trim(); if (!v) { tx.focus(); return; }
                    return add(f.getAttribute('data-cab'), v, h.querySelector('#bd-aar').value.trim(), h.querySelector('#bd-awh').value.trim(), h.querySelector('#bd-amp').value);
                }
                if (k === 'tg') { e.stopPropagation(); var tk = get(a.closest('.bd-c').getAttribute('data-id')); if (!tk) return; return patch(tk.id, tk.done ? { done: false, done_at: null, pos: nextPos(S.tasks, tk.cabinet_id) } : { done: true, done_at: new Date().toISOString() }); }
            }
            var c = e.target.closest('.bd-c'); if (c) openMd(c.getAttribute('data-id'));
        });
        h.addEventListener('keydown', function (e) {
            if (e.target.id === 'bd-atx' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); var b = h.querySelector('[data-a=addok]'); if (b) b.click(); }
            if ((e.target.id === 'bd-atx' || e.target.id === 'bd-aar' || e.target.id === 'bd-awh') && e.key === 'Escape') { S.addIn = null; paint(); }
        });
        h.addEventListener('dragstart', function (e) { var c = e.target.closest && e.target.closest('.bd-c'); if (!c) return; S.drag = c.getAttribute('data-id'); c.classList.add('is-drag'); try { e.dataTransfer.setData('text/plain', S.drag); e.dataTransfer.effectAllowed = 'move'; } catch (x) { /* без dataTransfer */ } });
        h.addEventListener('dragend', function () { S.drag = null; [].forEach.call(h.querySelectorAll('.is-drag,.is-over'), function (n) { n.classList.remove('is-drag', 'is-over'); }); });
        h.addEventListener('dragover', function (e) { var c = e.target.closest('.bd-col'); if (!c) return; e.preventDefault(); [].forEach.call(h.querySelectorAll('.bd-col'), function (n) { n.classList.toggle('is-over', n === c); }); });
        h.addEventListener('drop', function (e) {
            var c = e.target.closest('.bd-col'); if (!c || !S.drag) return; e.preventDefault();
            var t = get(S.drag); S.drag = null; if (!t) return paint();
            var over = e.target.closest('.bd-c'), before = null;
            if (over && over.getAttribute('data-id') !== t.id) { var r = over.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) before = over.getAttribute('data-id'); else { var nx = over.nextElementSibling; before = nx && nx.classList.contains('bd-c') ? nx.getAttribute('data-id') : null; } }
            var target = c.getAttribute('data-col');
            if (target === 'done' && t.done) return paint();
            patch(t.id, dropPatch(S.tasks, t, target, before));
        });
    }

    function show(o) {
        var h = doc.getElementById('tab-board'); if (!h) return;
        var first = S.host !== h;
        S.host = h; S.sb = o.supabase;
        var mp = rd('nr_board_mp'); if (mp === 'wb' || mp === 'oz' || mp === 'all') S.mp = mp;
        if (first || !h.__bd) { h.__bd = true; bind(h); }
        if (!S.cabs || !S.tasks) { var c = rd(KEY); if (c && Array.isArray(c.cabs) && Array.isArray(c.tasks)) { S.cabs = c.cabs; S.tasks = c.tasks; } }
        paint(); load();
    }
    var api = { show: show, progress: progress, visible: visible, columns: columns, dropPatch: dropPatch, nextPos: nextPos, _S: S };
    root.NrBoard = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
