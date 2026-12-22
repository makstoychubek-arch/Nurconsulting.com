/* «Логистика → Задачи»: доска как в Trello (владелец, 18 декабря 2026, ТЗ «раздел Задачи как в Trello», «делай»).
   Колонки и карточки в базе (task_columns / task_cards / task_comments), авто-задачи по утечкам (leak_tasks) приходят карточками
   в «Новые» (rpc task_board_sync). Экран из кэша сразу, свежее подставляется тихо, правки оптимистичные с откатом. */
(function (root) {
    'use strict';
    var doc = root.document;
    var LABELS = [{ id: 1, n: 'Срочно', c: '#e5484d' }, { id: 2, n: 'Закупка', c: '#8b3dff' }, { id: 3, n: 'Реклама', c: '#005bff' },
        { id: 4, n: 'Склад', c: '#9a6b00' }, { id: 5, n: 'Контент', c: '#6b7280' }, { id: 6, n: 'Готово к проверке', c: '#16a34a' }];
    var KIND = { buyout: 'Выкуп', drr: 'ДРР', stock: 'Остаток', penalty: 'Штраф' };
    var S = { host: null, sb: null, cab: '', cols: null, cards: [], comments: {}, members: [], f: { q: '', m: '', l: '', d: '', t: '' }, open: null, owner: false, me: '', drag: null, pend: 0, timer: 0, hidden: false };
    var STEP = 1024;

    function num(v) { var n = +v; return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    function uid() { return (root.crypto && root.crypto.randomUUID) ? root.crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
    function today() { return new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10); }
    function addDays(ymd, n) { var d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function ddmm(s) { return String(s || '').slice(5, 10).split('-').reverse().join('.'); }
    function toast(type, title) { try { if (root.NrUi && root.NrUi.toast) root.NrUi.toast(type, title); } catch (e) { /* без тоста */ } }

    /** Позиция между соседями: середина, на краях шаг 1024. */
    function posBetween(prev, next) {
        if (prev == null && next == null) return STEP;
        if (prev == null) return next - STEP;
        if (next == null) return prev + STEP;
        return (prev + next) / 2;
    }
    /** Позиции сошлись слишком близко: пересчитать подряд. */
    function needsRenorm(list) { for (var i = 1; i < list.length; i++) if (list[i].pos - list[i - 1].pos < 1e-6) return true; return false; }
    /** Бейдж срока: late / today / soon / '' */
    function dueState(due, t) { if (!due) return ''; if (due < t) return 'late'; if (due === t) return 'today'; return 'soon'; }
    function cardsOf(cards, colId) { return cards.filter(function (c) { return c.column_id === colId; }).sort(function (a, b) { return a.pos - b.pos; }); }
    function checkCount(c) { var a = 0, d = 0; (c.checklists || []).forEach(function (l) { (l.items || []).forEach(function (i) { a++; if (i.d) d++; }); }); return [d, a]; }
    /** Подходит ли карточка под фильтры и площадку. */
    function match(c, f, mp, t) {
        if (mp === 'ozon' && c.platform === 'wb') return false;
        if (mp === 'wb' && c.platform === 'ozon') return false;
        if (f.q) { var h = (c.title + ' ' + (c.art || '') + ' ' + (c.description || '') + ' ' + (c.detail || '')).toLowerCase(); if (h.indexOf(f.q.toLowerCase()) < 0) return false; }
        if (f.m && (c.member_ids || []).indexOf(f.m) < 0) return false;
        if (f.l && (c.label_ids || []).indexOf(+f.l) < 0) return false;
        if (f.t) { if (f.t === 'manual' ? c.source === 'auto' : c.auto_type !== f.t) return false; }
        if (f.d) {
            var st = dueState(c.due, t);
            if (f.d === 'none' ? !!c.due : f.d === 'late' ? st !== 'late' : f.d === 'today' ? st !== 'today' : f.d === 'week' ? !(c.due && c.due >= t && c.due <= addDays(t, 7)) : false) return false;
        }
        return true;
    }
    /** Сумма потерь авто-карточек в колонке (для «Новые»). */
    function colLoss(cards, colId) { return cards.filter(function (c) { return c.column_id === colId && c.source === 'auto' && !c.resolved_at; }).reduce(function (s, c) { return s + num(c.loss_amount); }, 0); }
    function initials(m) { var n = (m && m.name) || (m && m.email) || '?'; return n.trim().charAt(0).toUpperCase(); }
    function memberOf(email) { return S.members.filter(function (m) { return m.email === email; })[0] || { email: email, name: email.split('@')[0] }; }
    function mp() { return (root.NrMp && root.NrMp.get && root.NrMp.get()) || 'all'; }
    function key() { return 'nr_tkb_v1_' + S.cab; }
    function save() { wr(key(), { cols: S.cols, cards: S.cards }); }
    function cardById(id) { return S.cards.filter(function (c) { return c.id === id; })[0]; }
    function colById(id) { return (S.cols || []).filter(function (c) { return c.id === id; })[0]; }

    /* ───────── разметка ───────── */
    function cardHtml(c, t) {
        var lb = (c.label_ids || []).map(function (id) { var l = LABELS.filter(function (x) { return x.id === id; })[0]; return l ? '<i class="tkb-lb" style="background:' + l.c + '" title="' + esc(l.n) + '"></i>' : ''; }).join('');
        var ds = dueState(c.due, t), cc = checkCount(c), nc = (S.comments[c.id] || []).length || num(c.comments_n);
        var meta = '';
        if (c.due) meta += '<span class="tkb-m tkb-due ' + ds + '">' + esc(ddmm(c.due)) + '</span>';
        if (c.description) meta += '<span class="tkb-m" title="Есть описание">≡</span>';
        if (cc[1]) meta += '<span class="tkb-m' + (cc[0] === cc[1] ? ' ok' : '') + '">☑ ' + cc[0] + '/' + cc[1] + '</span>';
        if (nc) meta += '<span class="tkb-m">✉ ' + nc + '</span>';
        var av = (c.member_ids || []).slice(0, 3).map(function (e) { return '<span class="tkb-av" title="' + esc(memberOf(e).name) + '">' + esc(initials(memberOf(e))) + '</span>'; }).join('');
        var auto = c.source === 'auto' ? '<div class="tkb-auto"><span class="tkb-ty">' + esc(KIND[c.auto_type] || 'Авто') + '</span>' + (c.resolved_at ? '<span class="tkb-ok">Проблема устранена</span>' : '<span class="tkb-ls">Потери: ' + nf(c.loss_amount) + ' сом</span>') + '</div>' : '';
        return '<div class="tkb-card' + (c.resolved_at ? ' res' : '') + '" data-id="' + esc(c.id) + '" tabindex="0">' + (lb ? '<div class="tkb-lbs">' + lb + '</div>' : '') + auto + '<div class="tkb-ct">' + esc(c.title) + '</div>' + ((meta || av) ? '<div class="tkb-cm">' + meta + '<span class="tkb-avs">' + av + '</span></div>' : '') + '</div>';
    }
    function colHtml(col, t, m) {
        var all = cardsOf(S.cards, col.id), vis = all.filter(function (c) { return match(c, S.f, m, t); });
        var loss = colLoss(S.cards, col.id), first = S.cols[0] && S.cols[0].id === col.id;
        return '<section class="tkb-col" data-col="' + esc(col.id) + '"><header class="tkb-ch"><b class="tkb-cn" data-ren="' + esc(col.id) + '">' + esc(col.title) + '</b><span class="tkb-cnt">' + vis.length + (vis.length !== all.length ? '/' + all.length : '') + '</span>' + (first && loss ? '<span class="tkb-sum">' + nf(loss) + ' сом</span>' : '') + '<button type="button" class="tkb-cx" data-cmenu="' + esc(col.id) + '" aria-label="Действия колонки">⋯</button></header>' +
            '<div class="tkb-list">' + vis.map(function (c) { return cardHtml(c, t); }).join('') + '</div>' +
            '<div class="tkb-add"><button type="button" class="tkb-addb" data-add="' + esc(col.id) + '">+ Добавить карточку</button></div></section>';
    }
    function skel() {
        var sk = root.NrSk && root.NrSk.Skeleton ? function (w, h, r) { return root.NrSk.Skeleton(w, h, r); } : function () { return ''; };
        var col = function () { return '<section class="tkb-col"><header class="tkb-ch">' + sk('90px', '14px', '6px') + '</header><div class="tkb-list">' + sk('100%', '78px', '14px') + sk('100%', '64px', '14px') + sk('100%', '78px', '14px') + '</div></section>'; };
        return '<div class="tkb-board">' + col() + col() + col() + col() + '</div>';
    }
    function barHtml() {
        var f = S.f;
        var opt = function (v, t, cur) { return '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(t) + '</option>'; };
        return '<div class="tkb-bar"><div class="fz-t">Задачи</div><input class="tkb-q" type="search" placeholder="Поиск" value="' + esc(f.q) + '" aria-label="Поиск"><select class="tkb-fs" data-f="m" aria-label="Участник">' + opt('', 'Все участники', f.m) + S.members.map(function (m) { return opt(m.email, m.name, f.m); }).join('') + '</select>' +
            '<select class="tkb-fs" data-f="l" aria-label="Метка">' + opt('', 'Все метки', f.l) + LABELS.map(function (l) { return opt(l.id, l.n, f.l); }).join('') + '</select>' +
            '<select class="tkb-fs" data-f="d" aria-label="Срок">' + opt('', 'Любой срок', f.d) + opt('late', 'Просрочено', f.d) + opt('today', 'Сегодня', f.d) + opt('week', 'На неделе', f.d) + opt('none', 'Без срока', f.d) + '</select>' +
            '<select class="tkb-fs" data-f="t" aria-label="Тип">' + opt('', 'Все типы', f.t) + opt('manual', 'Ручные', f.t) + Object.keys(KIND).map(function (k) { return opt(k, KIND[k], f.t); }).join('') + '</select>' +
            '<span class="tk-act"><button type="button" class="tk-scan">Проверить сейчас</button><button type="button" class="fz-q" aria-label="Как это работает">?</button></span></div>';
    }
    function paint(full) {
        var h = S.host; if (!h) return;
        var stBar = S.host.querySelector('.tkb-bar.st'); // каркас из разметки: пока данных нет, остаётся как есть, с данными заменяется настоящим
        if (!S.host.querySelector('.tkb-bar') || (full && !(stBar && !S.cols)) || (stBar && S.cols)) {
            h.innerHTML = '<div class="tkb">' + barHtml() + '<div class="tkb-wrap">' + (S.cols ? '' : skel()) + '</div></div>';
        }
        var wrap = h.querySelector('.tkb-wrap'); if (!wrap) return;
        if (!S.cols) { if (!wrap.querySelector('.nrs-wrap, .tkb-board')) wrap.innerHTML = skel(); return; }
        var t = today(), m = mp();
        var keep = {}; wrap.querySelectorAll('.tkb-list').forEach(function (l) { keep[l.parentNode.getAttribute('data-col')] = l.scrollTop; });
        var sx = (wrap.querySelector('.tkb-board') || {}).scrollLeft || 0;
        var html = '<div class="tkb-board">' + S.cols.map(function (c) { return colHtml(c, t, m); }).join('') + '<section class="tkb-col tkb-newc"><button type="button" class="tkb-addc">+ Добавить колонку</button></section></div>';
        wrap.innerHTML = html;
        var b = wrap.querySelector('.tkb-board'); b.scrollLeft = sx;
        wrap.querySelectorAll('.tkb-list').forEach(function (l) { var k = l.parentNode.getAttribute('data-col'); if (keep[k]) l.scrollTop = keep[k]; });
        if (root.NrSk && root.NrSk.reveal && !S.revealed) { S.revealed = true; try { root.NrSk.reveal(wrap); } catch (e) { /* ок */ } }
    }
    function busyEditing() { var a = doc.activeElement; return !!(S.host && a && S.host.contains(a) && /INPUT|TEXTAREA/.test(a.tagName) && !a.classList.contains('tkb-q')); }

    /* ───────── данные ───────── */
    async function load(initial) {
        if (!S.sb || !S.cab) return;
        var cab = S.cab, rev = S.rev || 0;
        if (initial && !S.cols) { var c0 = rd(key()); if (c0 && c0.cols) { S.cols = c0.cols; S.cards = c0.cards || []; } paint(true); }
        try {
            // Доска читается сразу; task_board_sync только создаёт стартовые колонки, поэтому нужен лишь пустой доске.
            var read = function () { return Promise.all([S.sb.from('task_columns').select('*').eq('cabinet_id', cab).order('pos'), S.sb.from('task_cards').select('*').eq('cabinet_id', cab).order('pos').limit(1000)]); };
            var rs = await read();
            if (initial && cab === S.cab && !rs[0].error && !(rs[0].data || []).length) {
                var sy = await S.sb.rpc('task_board_sync', { p_cabinet: cab }); if (sy && sy.error && root.console) console.warn('[nr-tasks] sync', sy.error.message);
                rs = await read();
            }
            if (cab !== S.cab) return;
            if (rs[0].error) throw rs[0].error; if (rs[1].error) throw rs[1].error;
            if (S.pend > 0 || S.drag || rev !== (S.rev || 0)) return; // ответ, запрошенный до правки, уже устарел; пока пишем или тащим, чужое состояние не подставляем
            var cols = rs[0].data || [], cards = rs[1].data || [];
            var changed = JSON.stringify(cols) !== JSON.stringify(S.cols) || JSON.stringify(cards) !== JSON.stringify(S.cards);
            S.cols = cols; S.cards = cards; save();
            if (changed && !busyEditing() && !S.open) paint(!S.host.querySelector('.tkb-bar'));
            else if (changed && S.open) { var oc = cardById(S.open); if (!oc) closeCard(); }
            if (!S.cols.length) { /* sync ещё не создал колонки */ }
        } catch (e) {
            if (root.console) console.warn('[nr-tasks]', e && e.message);
            if (!S.cols && S.host) S.host.innerHTML = '<div class="fz-hd"><div class="fz-t">Задачи</div></div><div class="fz-empty">Не получилось загрузить. <button type="button" class="fz-retry">Повторить</button></div>';
        }
        if (initial && S.meCab !== cab && cab === S.cab) { S.meCab = cab; loadMembers(); loadMe(); }
    }
    async function loadMembers() {
        var cab = S.cab; try { var r = await S.sb.rpc('task_members', { p_cabinet: cab }); if (cab !== S.cab) return; if (!r.error && r.data) { S.members = (r.data || []).map(function (x) { return { email: String(x.email || '').toLowerCase(), name: x.name || String(x.email || '').split('@')[0] }; }); var sel = S.host && S.host.querySelector('.tkb-fs[data-f="m"]'); if (sel) { var cur = S.f.m; sel.innerHTML = '<option value="">Все участники</option>' + S.members.map(function (m) { return '<option value="' + esc(m.email) + '"' + (cur === m.email ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join(''); } } } catch (e) { /* без участников */ }
    }
    async function loadMe() {
        try {
            var u = await S.sb.auth.getUser(); var me = u && u.data && u.data.user; if (!me) return; S.me = String(me.email || '').toLowerCase();
            var cab = S.cab, r = await S.sb.from('cabinets').select('user_id').eq('id', cab).maybeSingle(); if (cab !== S.cab) return; S.owner = !!(r && r.data && r.data.user_id === me.id);
        } catch (e) { /* не владелец */ }
    }
    /** Запись в базу в фоне; при ошибке откат состояния и короткое сообщение. */
    async function persist(run, rollback) {
        S.pend++; S.rev = (S.rev || 0) + 1;
        try { var r = await run(); if (r && r.error) throw r.error; save(); }
        catch (e) { if (root.console) console.warn('[nr-tasks]', e && e.message); try { rollback(); } catch (e2) { /* ок */ } toast('warning', 'Не удалось сохранить'); paint(); if (S.open) fillCard(); }
        finally { S.pend--; }
    }
    function patchCard(id, fields) {
        var c = cardById(id); if (!c) return;
        var old = {}; Object.keys(fields).forEach(function (k) { old[k] = c[k]; c[k] = fields[k]; });
        paint(); if (S.open === id) fillCard();
        return persist(function () { return S.sb.from('task_cards').update(fields).eq('id', id); }, function () { Object.keys(old).forEach(function (k) { c[k] = old[k]; }); });
    }
    function renorm(list, extra) {
        list.forEach(function (c, i) { c.pos = (i + 1) * STEP; });
        return list;
    }
    /** Перенос карточки: оптимистично, позиция между соседями. */
    function moveCard(id, colId, beforeId) {
        var c = cardById(id); if (!c) return;
        var list = cardsOf(S.cards, colId).filter(function (x) { return x.id !== id; });
        var idx = beforeId ? list.findIndex(function (x) { return x.id === beforeId; }) : -1; if (idx < 0) idx = list.length;
        var prev = idx > 0 ? list[idx - 1].pos : null, next = idx < list.length ? list[idx].pos : null;
        var old = { column_id: c.column_id, pos: c.pos }, oldAll = null;
        c.column_id = colId; c.pos = posBetween(prev, next);
        var ups = [{ id: id, column_id: colId, pos: c.pos }];
        var nl = cardsOf(S.cards, colId);
        if (needsRenorm(nl)) { oldAll = nl.map(function (x) { return [x, x.pos]; }); renorm(nl); ups = nl.map(function (x) { return { id: x.id, column_id: colId, pos: x.pos }; }); }
        paint();
        return persist(function () { return Promise.all(ups.map(function (u) { return S.sb.from('task_cards').update({ column_id: u.column_id, pos: u.pos }).eq('id', u.id); })).then(function (rs) { return rs.filter(function (r) { return r && r.error; })[0] || {}; }); },
            function () { c.column_id = old.column_id; c.pos = old.pos; if (oldAll) oldAll.forEach(function (p) { p[0].pos = p[1]; }); });
    }
    function moveCol(id, beforeId) {
        var col = colById(id); if (!col) return;
        var list = S.cols.filter(function (x) { return x.id !== id; });
        var idx = beforeId ? list.findIndex(function (x) { return x.id === beforeId; }) : -1; if (idx < 0) idx = list.length;
        var old = S.cols.slice(), oldPos = S.cols.map(function (x) { return x.pos; });
        col.pos = posBetween(idx > 0 ? list[idx - 1].pos : null, idx < list.length ? list[idx].pos : null);
        S.cols.sort(function (a, b) { return a.pos - b.pos; });
        var ups = [col];
        if (needsRenorm(S.cols)) { S.cols.forEach(function (x, i) { x.pos = (i + 1) * STEP; }); ups = S.cols.slice(); }
        paint();
        return persist(function () { return Promise.all(ups.map(function (u) { return S.sb.from('task_columns').update({ pos: u.pos }).eq('id', u.id); })).then(function (rs) { return rs.filter(function (r) { return r && r.error; })[0] || {}; }); },
            function () { old.forEach(function (x, i) { x.pos = oldPos[i]; }); S.cols = old; });
    }
    function addCard(colId, title) {
        title = String(title || '').trim(); if (!title) return;
        var last = cardsOf(S.cards, colId).pop();
        var c = { id: uid(), cabinet_id: S.cab, column_id: colId, title: title.slice(0, 300), description: '', pos: last ? last.pos + STEP : STEP, due: null, label_ids: [], member_ids: [], checklists: [], platform: null, source: 'manual', auto_type: null, art: '', detail: '', loss_amount: 0, created_at: new Date().toISOString() };
        S.cards.push(c); paint();
        var row = { id: c.id, cabinet_id: c.cabinet_id, column_id: c.column_id, title: c.title, pos: c.pos, source: 'manual' };
        return persist(function () { return S.sb.from('task_cards').insert(row); }, function () { S.cards = S.cards.filter(function (x) { return x.id !== c.id; }); });
    }
    function addCol(title) {
        title = String(title || '').trim(); if (!title) return;
        var last = S.cols[S.cols.length - 1];
        var col = { id: uid(), cabinet_id: S.cab, title: title.slice(0, 60), pos: last ? last.pos + STEP : STEP, is_done: false };
        S.cols.push(col); paint();
        return persist(function () { return S.sb.from('task_columns').insert(col); }, function () { S.cols = S.cols.filter(function (x) { return x.id !== col.id; }); });
    }
    function renameCol(id, title) {
        var col = colById(id); title = String(title || '').trim(); if (!col || !title || title === col.title) { paint(); return; }
        var old = col.title; col.title = title.slice(0, 60); paint();
        return persist(function () { return S.sb.from('task_columns').update({ title: col.title }).eq('id', id); }, function () { col.title = old; });
    }
    function delCol(id) {
        if (!S.owner) { toast('warning', 'Колонки удаляет владелец кабинета'); return; }
        var col = colById(id); if (!col || S.cols.length < 2) { toast('warning', 'Нельзя удалить последнюю колонку'); return; }
        var cards = cardsOf(S.cards, id), idx = S.cols.indexOf(col), target = S.cols[idx > 0 ? idx - 1 : 1];
        var go = function () {
            var oldCols = S.cols.slice(), moved = cards.map(function (c) { return [c, c.column_id, c.pos]; });
            var base = (cardsOf(S.cards, target.id).pop() || { pos: 0 }).pos;
            cards.forEach(function (c, i) { c.column_id = target.id; c.pos = base + (i + 1) * STEP; });
            S.cols = S.cols.filter(function (x) { return x.id !== id; }); paint();
            persist(function () {
                return Promise.all(cards.map(function (c) { return S.sb.from('task_cards').update({ column_id: c.column_id, pos: c.pos }).eq('id', c.id); })).then(function (rs) {
                    var bad = rs.filter(function (r) { return r && r.error; })[0]; if (bad) return bad; return S.sb.from('task_columns').delete().eq('id', id);
                });
            }, function () { S.cols = oldCols; moved.forEach(function (m) { m[0].column_id = m[1]; m[0].pos = m[2]; }); });
        };
        if (!cards.length) return go();
        confirmBox('Удалить колонку «' + col.title + '»? Карточки (' + cards.length + ') уйдут в «' + target.title + '».', go);
    }
    function confirmBox(text, ok) {
        var ov = doc.createElement('div'); ov.className = 'tkb-ov tkb-cf'; ov.id = 'tkb-cf'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="tkb-md tkb-sm" role="dialog"><p>' + esc(text) + '</p><div class="tkb-row"><button type="button" class="tkb-btn" data-x="1">Отмена</button><button type="button" class="tkb-btn pri" data-ok="1">Удалить</button></div></div>';
        doc.body.appendChild(ov);
        ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('[data-x]')) ov.remove(); else if (e.target.closest('[data-ok]')) { ov.remove(); ok(); } });
    }

    /* ───────── модалка карточки ───────── */
    function openCard(id) {
        var c = cardById(id); if (!c) return;
        closeCard(true);
        S.open = id;
        var ov = doc.createElement('div'); ov.className = 'tkb-ov'; ov.id = 'tkb-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="tkb-md" role="dialog" aria-label="Карточка"></div>';
        doc.body.appendChild(ov);
        fillCard();
        loadComments(id);
        ov.addEventListener('mousedown', function (e) { ov.__down = e.target === ov; });
        ov.addEventListener('click', function (e) { if (e.target === ov && ov.__down) closeCard(); else cardClick(e); });
        ov.addEventListener('change', cardChange); ov.addEventListener('focusout', cardBlur);
        ov.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches('[data-ci],[data-cl],[data-cm]')) { e.preventDefault(); cardEnter(e.target); } });
    }
    function closeCard(silent) { var o = doc.getElementById('tkb-ov'); if (o) o.remove(); S.open = null; if (!silent) paint(); }
    async function loadComments(id) {
        try { var r = await S.sb.from('task_comments').select('*').eq('card_id', id).order('created_at'); if (!r.error && r.data) { S.comments[id] = r.data; if (S.open === id) fillComments(); paint(); } } catch (e) { /* без комментариев */ }
    }
    function fillComments() {
        var box = doc.querySelector('#tkb-ov .tkb-cms'); if (!box) return;
        box.innerHTML = (S.comments[S.open] || []).map(function (m) { return '<div class="tkb-cmt"><b>' + esc(m.author || '—') + '</b> <small>' + esc(String(m.created_at || '').slice(0, 16).replace('T', ' ')) + '</small><p>' + esc(m.body) + '</p></div>'; }).join('');
    }
    function fillCard() {
        var c = cardById(S.open), md = doc.querySelector('#tkb-ov .tkb-md'); if (!c || !md) return;
        var keepSc = md.scrollTop;
        var src = c.source === 'auto' ? '<div class="tkb-src"><div><span>Тип</span><b>' + esc(KIND[c.auto_type] || '—') + '</b></div><div><span>Артикул</span><b>' + esc(c.art || c.auto_nm || '—') + '</b></div><div><span>Потери</span><b>' + nf(c.loss_amount) + ' сом</b></div><p>' + esc(c.detail) + '</p>' + (c.resolved_at ? '<p class="tkb-ok">Проблема устранена</p>' : '') + '</div>' : '';
        var lbs = LABELS.map(function (l) { var on = (c.label_ids || []).indexOf(l.id) >= 0; return '<button type="button" class="tkb-lbt' + (on ? ' on' : '') + '" data-lb="' + l.id + '"><i style="background:' + l.c + '"></i>' + esc(l.n) + '</button>'; }).join('');
        var mem = S.members.map(function (m) { var on = (c.member_ids || []).indexOf(m.email) >= 0; return '<button type="button" class="tkb-mt' + (on ? ' on' : '') + '" data-mb="' + esc(m.email) + '" title="' + esc(m.name) + '"><span class="tkb-av">' + esc(initials(m)) + '</span>' + esc(m.name) + '</button>'; }).join('') || '<small>Нет участников</small>';
        var cls = (c.checklists || []).map(function (l) {
            var cc = (l.items || []); var d = cc.filter(function (i) { return i.d; }).length;
            return '<div class="tkb-cl" data-cl="' + esc(l.id) + '"><div class="tkb-clh"><b>' + esc(l.title) + '</b><span>' + d + '/' + cc.length + '</span><button type="button" class="tkb-x" data-cldel="' + esc(l.id) + '" aria-label="Удалить чек-лист">×</button></div><div class="tkb-bp"><i style="width:' + (cc.length ? Math.round(100 * d / cc.length) : 0) + '%"></i></div>' +
                cc.map(function (i) { return '<label class="tkb-it"><input type="checkbox" data-it="' + esc(i.id) + '"' + (i.d ? ' checked' : '') + '><span' + (i.d ? ' class="d"' : '') + '>' + esc(i.t) + '</span><button type="button" class="tkb-x" data-itdel="' + esc(i.id) + '" aria-label="Удалить пункт">×</button></label>'; }).join('') +
                '<input class="tkb-in" data-ci="' + esc(l.id) + '" placeholder="Новый пункт, Enter"></div>';
        }).join('');
        md.innerHTML = '<div class="tkb-mh"><input class="tkb-ti" data-title value="' + esc(c.title) + '" aria-label="Название" maxlength="300"><button type="button" class="gpl-x tkb-close" aria-label="Закрыть">×</button></div><div class="tkb-mb">' + src +
            '<div class="tkb-g"><label>Колонка<select data-colsel>' + S.cols.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === c.column_id ? ' selected' : '') + '>' + esc(x.title) + '</option>'; }).join('') + '</select></label>' +
            '<label>Срок<span class="tkb-dr"><input type="date" data-due value="' + esc(c.due || '') + '">' + (c.due ? '<button type="button" class="tkb-x" data-duedel aria-label="Убрать срок">×</button>' : '') + '</span></label></div>' +
            '<div class="tkb-s"><span>Метки</span><div class="tkb-lbrow">' + lbs + '</div></div><div class="tkb-s"><span>Участники</span><div class="tkb-lbrow">' + mem + '</div></div>' +
            '<div class="tkb-s"><span>Описание</span><textarea class="tkb-ta" data-desc rows="4" placeholder="Что нужно сделать">' + esc(c.description) + '</textarea></div>' +
            '<div class="tkb-s"><span>Чек-листы</span>' + cls + '<input class="tkb-in" data-cl-new placeholder="Новый чек-лист, Enter"></div>' +
            '<div class="tkb-s"><span>Комментарии</span><div class="tkb-cms"></div><input class="tkb-in" data-cm placeholder="Написать комментарий, Enter"></div>' +
            (c.source !== 'auto' ? '<div class="tkb-s"><button type="button" class="tkb-btn" data-delcard>Удалить карточку</button></div>' : '') + '</div>';
        md.scrollTop = keepSc; fillComments();
    }
    function cardClick(e) {
        var c = cardById(S.open); if (!c) return; var t = e.target;
        if (t.closest('.tkb-close')) return closeCard();
        var lb = t.closest('[data-lb]'); if (lb) { var id = +lb.getAttribute('data-lb'), a = (c.label_ids || []).slice(), i = a.indexOf(id); if (i < 0) a.push(id); else a.splice(i, 1); return patchCard(c.id, { label_ids: a }); }
        var mb = t.closest('[data-mb]'); if (mb) { var em = mb.getAttribute('data-mb'), b = (c.member_ids || []).slice(), j = b.indexOf(em); if (j < 0) b.push(em); else b.splice(j, 1); return patchCard(c.id, { member_ids: b }); }
        if (t.closest('[data-duedel]')) return patchCard(c.id, { due: null });
        var cd = t.closest('[data-cldel]'); if (cd) return patchCard(c.id, { checklists: (c.checklists || []).filter(function (l) { return l.id !== cd.getAttribute('data-cldel'); }) });
        var idl = t.closest('[data-itdel]'); if (idl) { var iid = idl.getAttribute('data-itdel'); return patchCard(c.id, { checklists: clone(c.checklists).map(function (l) { l.items = l.items.filter(function (x) { return x.id !== iid; }); return l; }) }); }
        if (t.closest('[data-delcard]')) { var cid = c.id; closeCard(); var oldAll = S.cards.slice(); S.cards = S.cards.filter(function (x) { return x.id !== cid; }); paint(); return persist(function () { return S.sb.from('task_cards').delete().eq('id', cid); }, function () { S.cards = oldAll; }); }
    }
    function clone(x) { return JSON.parse(JSON.stringify(x || [])); }
    function cardChange(e) {
        var c = cardById(S.open); if (!c) return; var t = e.target;
        if (t.matches('[data-colsel]')) { var oc = c.column_id; closeKeep(); return moveCard(c.id, t.value, null).then(function () { if (S.open === c.id) fillCard(); }); }
        if (t.matches('[data-due]')) return patchCard(c.id, { due: t.value || null });
        var it = t.closest('[data-it]'); if (it) { var iid = it.getAttribute('data-it'); return patchCard(c.id, { checklists: clone(c.checklists).map(function (l) { (l.items || []).forEach(function (x) { if (x.id === iid) x.d = it.checked; }); return l; }) }); }
    }
    function closeKeep() { /* модалка остаётся открытой при смене колонки */ }
    function cardBlur(e) {
        var c = cardById(S.open); if (!c) return; var t = e.target;
        if (t.matches('[data-title]')) { var v = t.value.trim(); if (!v) { t.value = c.title; return; } if (v !== c.title) patchCard(c.id, { title: v }); }
        if (t.matches('[data-desc]') && t.value !== c.description) patchCard(c.id, { description: t.value });
    }
    function cardEnter(t) {
        var c = cardById(S.open); if (!c) return; var v = t.value.trim(); if (!v) return;
        if (t.matches('[data-cl-new]')) { t.value = ''; return patchCard(c.id, { checklists: clone(c.checklists).concat([{ id: uid(), title: v.slice(0, 80), items: [] }]) }); }
        if (t.matches('[data-ci]')) { var lid = t.getAttribute('data-ci'); t.value = ''; return patchCard(c.id, { checklists: clone(c.checklists).map(function (l) { if (l.id === lid) l.items.push({ id: uid(), t: v.slice(0, 200), d: false }); return l; }) }); }
        if (t.matches('[data-cm]')) {
            t.value = '';
            var m = { id: uid(), card_id: c.id, cabinet_id: S.cab, author: memberOf(S.me || 'я').name, body: v.slice(0, 2000), created_at: new Date().toISOString() };
            (S.comments[c.id] = S.comments[c.id] || []).push(m); fillComments(); paint();
            persist(function () { return S.sb.from('task_comments').insert({ id: m.id, card_id: m.card_id, cabinet_id: m.cabinet_id, author: m.author, body: m.body }); }, function () { S.comments[c.id] = S.comments[c.id].filter(function (x) { return x.id !== m.id; }); if (S.open === c.id) fillComments(); });
        }
    }

    /* ───────── перетаскивание ───────── */
    function dragStart(kind, el, ev) {
        var r = el.getBoundingClientRect();
        var ghost = el.cloneNode(true); ghost.classList.add('tkb-ghost'); ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px'; ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px';
        var ph = doc.createElement('div'); ph.className = kind === 'card' ? 'tkb-ph' : 'tkb-ph tkb-phc'; ph.style.height = r.height + 'px'; if (kind === 'col') ph.style.width = r.width + 'px';
        el.parentNode.insertBefore(ph, el); el.style.display = 'none'; doc.body.appendChild(ghost);
        S.drag = { kind: kind, el: el, ghost: ghost, ph: ph, dx: ev.clientX - r.left, dy: ev.clientY - r.top, id: el.getAttribute(kind === 'card' ? 'data-id' : 'data-col'), x: ev.clientX, y: ev.clientY, raf: 0 };
        doc.documentElement.classList.add('tkb-dragging');
        autoscroll();
    }
    function dragMove(x, y) {
        var d = S.drag; if (!d) return; d.x = x; d.y = y;
        d.ghost.style.transform = 'translate(' + (x - d.dx - parseFloat(d.ghost.style.left)) + 'px,' + (y - d.dy - parseFloat(d.ghost.style.top)) + 'px) rotate(2.5deg)';
        var under = doc.elementFromPoint(x, y); if (!under) return;
        if (d.kind === 'card') {
            var list = under.closest('.tkb-list'); if (!list) { var col = under.closest('.tkb-col[data-col]'); list = col && col.querySelector('.tkb-list'); } if (!list) return;
            var cs = [].slice.call(list.querySelectorAll('.tkb-card')).filter(function (c) { return c !== d.el && c.style.display !== 'none'; }), before = null;
            for (var i = 0; i < cs.length; i++) { var b = cs[i].getBoundingClientRect(); if (y < b.top + b.height / 2) { before = cs[i]; break; } }
            if (before) { if (before.previousSibling !== d.ph) list.insertBefore(d.ph, before); } else if (list.lastChild !== d.ph) list.appendChild(d.ph);
        } else {
            var bd = S.host.querySelector('.tkb-board'); if (!bd) return;
            var cols = [].slice.call(bd.querySelectorAll('.tkb-col[data-col]')).filter(function (c) { return c !== d.el; }), bf = null;
            for (var k = 0; k < cols.length; k++) { var bb = cols[k].getBoundingClientRect(); if (x < bb.left + bb.width / 2) { bf = cols[k]; break; } }
            if (bf) { if (bf.previousSibling !== d.ph) bd.insertBefore(d.ph, bf); } else { var nc = bd.querySelector('.tkb-newc'); if (d.ph.nextSibling !== nc) bd.insertBefore(d.ph, nc); }
        }
    }
    function autoscroll() {
        var d = S.drag; if (!d) return;
        var bd = S.host && S.host.querySelector('.tkb-board');
        if (bd) {
            var r = bd.getBoundingClientRect();
            if (d.x > r.right - 50) bd.scrollLeft += 14; else if (d.x < r.left + 50) bd.scrollLeft -= 14;
            if (d.kind === 'card') { var l = d.ph.parentNode; if (l && l.classList && l.classList.contains('tkb-list')) { var lr = l.getBoundingClientRect(); if (d.y > lr.bottom - 40) l.scrollTop += 12; else if (d.y < lr.top + 40) l.scrollTop -= 12; } }
        }
        d.raf = root.requestAnimationFrame(autoscroll);
    }
    function dragEnd(cancel) {
        var d = S.drag; if (!d) return; S.drag = null; root.cancelAnimationFrame(d.raf);
        doc.documentElement.classList.remove('tkb-dragging');
        var ph = d.ph, res = null;
        if (!cancel && ph.parentNode) {
            if (d.kind === 'card') { var list = ph.parentNode, nx = ph.nextSibling; while (nx && !(nx.getAttribute && nx.getAttribute('data-id'))) nx = nx.nextSibling; res = { col: list.parentNode.getAttribute('data-col'), before: nx ? nx.getAttribute('data-id') : null }; }
            else { var n2 = ph.nextSibling; while (n2 && !(n2.getAttribute && n2.getAttribute('data-col'))) n2 = n2.nextSibling; res = { before: n2 ? n2.getAttribute('data-col') : null }; }
        }
        ph.remove(); d.ghost.remove(); d.el.style.display = '';
        S.noClick = Date.now();
        if (res) { if (d.kind === 'card') moveCard(d.id, res.col, res.before); else moveCol(d.id, res.before); }
    }
    function bindDrag(h) {
        var st = null;
        h.addEventListener('pointerdown', function (e) {
            if (e.button > 0 || S.drag) return;
            var hd = e.target.closest('.tkb-ch'), cd = e.target.closest('.tkb-card'), el = null, kind = '';
            if (e.target.closest('button,input,select,textarea,[data-ren].editing')) return;
            if (cd) { el = cd; kind = 'card'; } else if (hd) { el = hd.parentNode; kind = 'col'; } else return;
            st = { el: el, kind: kind, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', id: e.pointerId, started: false, timer: 0 };
            if (st.touch) st.timer = setTimeout(function () { if (st && !st.started) { st.started = true; dragStart(st.kind, st.el, { clientX: st.x, clientY: st.y }); if (root.navigator && navigator.vibrate) { try { navigator.vibrate(8); } catch (_) { /* ок */ } } } }, 280);
        });
        doc.addEventListener('pointermove', function (e) {
            if (!st || e.pointerId !== st.id) return;
            if (!st.started) {
                var mv = Math.abs(e.clientX - st.x) + Math.abs(e.clientY - st.y);
                if (st.touch) { if (mv > 8) { clearTimeout(st.timer); st = null; } return; }
                if (mv > 5) { st.started = true; dragStart(st.kind, st.el, e); } else return;
            }
            st.x = e.clientX; st.y = e.clientY; dragMove(e.clientX, e.clientY);
        });
        var up = function (e) { if (!st || (e.pointerId !== undefined && e.pointerId !== st.id)) return; clearTimeout(st.timer); var was = st.started; st = null; if (was) dragEnd(e.type === 'pointercancel'); };
        doc.addEventListener('pointerup', up); doc.addEventListener('pointercancel', up);
        doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.drag) { var x = st; st = null; dragEnd(true); } });
        doc.addEventListener('touchmove', function (e) { if (S.drag && e.cancelable) e.preventDefault(); }, { passive: false });
    }

    /* ───────── события ───────── */
    function help() {
        var ov = doc.createElement('div'); ov.className = 'gpl-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="gpl-md" style="width:min(720px,100%)"><div class="gpl-mh"><b>Как это работает</b><button type="button" class="gpl-x" aria-label="Закрыть">×</button></div><div class="gpl-mb"><div class="nlk-how">' +
            '<p><b>Доска.</b> Колонки и карточки как в Trello: тяните карточку между колонками, нажмите на карточку, чтобы открыть. Колонку переименовывает нажатие на название, порядок меняется перетаскиванием шапки.</p>' +
            '<p><b>Авто-карточки.</b> Раз в сутки база проверяет четыре правила по Wildberries и сама заводит карточку в «Новые»: выкуп упал больше чем на 5 п.п., ДРР выше 25%, остатка меньше чем на 7 дней, штрафы от 300 сом за 3 дня. Одна проблема на артикул = одна открытая карточка.</p>' +
            '<p><b>Потери.</b> Выкуп: упавшие выкупы × средняя цена. ДРР: реклама сверх лимита. Остаток: недостающие дни × заказы в день × цена. Штраф: сумма штрафов.</p>' +
            '<p><b>Закрытие.</b> Карточка в колонке «Готово» закрывает задачу. Если проблема ушла сама, на карточке будет «Проблема устранена», она остаётся на месте. Если проблема вернулась после «Готово», появится новая карточка в «Новые».</p></div></div></div>';
        doc.body.appendChild(ov);
        var close = function () { ov.remove(); };
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); }); ov.querySelector('.gpl-x').addEventListener('click', close);
    }
    async function scan() {
        if (S.busy) return; S.busy = true;
        var b = S.host.querySelector('.tk-scan'); if (b) b.textContent = 'Проверяю…';
        try { var r = await S.sb.rpc('leak_scan', { p_cabinet: S.cab }); if (r.error) throw r.error; await load(true); paint(true); }
        catch (e) { toast('warning', 'Проверка не удалась, повторите'); }
        S.busy = false; var b2 = S.host.querySelector('.tk-scan'); if (b2) b2.textContent = 'Проверить сейчас';
    }
    function startRename(nameEl) {
        var id = nameEl.getAttribute('data-ren'), col = colById(id); if (!col) return;
        var inp = doc.createElement('input'); inp.className = 'tkb-rn'; inp.value = col.title; inp.maxLength = 60; nameEl.replaceWith(inp); inp.focus(); inp.select();
        var done = false, fin = function (ok) { if (done) return; done = true; if (ok) renameCol(id, inp.value); else paint(); };
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
        inp.addEventListener('blur', function () { fin(true); });
    }
    function startAdd(btn) {
        var colId = btn.getAttribute('data-add'), box = btn.parentNode;
        box.innerHTML = '<textarea class="tkb-nt" rows="2" placeholder="Название карточки" maxlength="300"></textarea><div class="tkb-row"><button type="button" class="tkb-btn pri" data-addok>Добавить</button><button type="button" class="tkb-x" data-addx aria-label="Отмена">×</button></div>';
        var ta = box.querySelector('textarea'); ta.focus();
        var done = false, fin = function (ok, again) { if (done) return; done = true; var v = ta.value; if (ok && v.trim()) addCard(colId, v); else paint(); if (ok && again) { var nb = S.host.querySelector('.tkb-add [data-add="' + colId + '"]'); if (nb) startAdd(nb); } };
        ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fin(true, true); } else if (e.key === 'Escape') fin(false); });
        box.querySelector('[data-addok]').addEventListener('mousedown', function (e) { e.preventDefault(); fin(true, true); });
        box.querySelector('[data-addx]').addEventListener('mousedown', function (e) { e.preventDefault(); fin(false); });
        ta.addEventListener('blur', function () { setTimeout(function () { fin(!!ta.value.trim()); }, 0); });
    }
    function startAddCol(btn) {
        var box = btn.parentNode;
        box.innerHTML = '<input class="tkb-nt tkb-ncin" placeholder="Название колонки" maxlength="60"><div class="tkb-row"><button type="button" class="tkb-btn pri" data-acok>Добавить</button></div>';
        var inp = box.querySelector('input'); inp.focus();
        var done = false, fin = function (ok) { if (done) return; done = true; if (ok && inp.value.trim()) addCol(inp.value); else paint(); };
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
        box.querySelector('[data-acok]').addEventListener('mousedown', function (e) { e.preventDefault(); fin(true); });
        inp.addEventListener('blur', function () { setTimeout(function () { fin(false); }, 0); });
    }
    function colMenu(btn) {
        var id = btn.getAttribute('data-cmenu'); var old = doc.querySelector('.tkb-pop'); if (old) old.remove();
        var pop = doc.createElement('div'); pop.className = 'tkb-pop'; pop.innerHTML = '<button type="button" data-pr>Переименовать</button><button type="button" data-pd>Удалить колонку</button>';
        var r = btn.getBoundingClientRect(); pop.style.left = Math.min(r.left, root.innerWidth - 190) + 'px'; pop.style.top = (r.bottom + 4) + 'px'; doc.body.appendChild(pop);
        var off = function () { pop.remove(); doc.removeEventListener('mousedown', away, true); };
        var away = function (e) { if (!pop.contains(e.target)) off(); };
        setTimeout(function () { doc.addEventListener('mousedown', away, true); }, 0);
        pop.addEventListener('click', function (e) { off(); if (e.target.closest('[data-pr]')) { var n = S.host.querySelector('.tkb-cn[data-ren="' + id + '"]'); if (n) startRename(n); } else if (e.target.closest('[data-pd]')) delCol(id); });
    }
    function bind(h) {
        h.addEventListener('click', function (e) {
            if (S.noClick && Date.now() - S.noClick < 100) return;
            var t = e.target;
            if (t.closest('.fz-q')) return help();
            if (t.closest('.tk-scan')) return scan();
            if (t.closest('.fz-retry')) { S.cols = null; load(true); return; }
            var ad = t.closest('[data-add]'); if (ad) return startAdd(ad);
            if (t.closest('.tkb-addc')) return startAddCol(t.closest('.tkb-addc'));
            var cm = t.closest('[data-cmenu]'); if (cm) return colMenu(cm);
            var rn = t.closest('[data-ren]'); if (rn && !rn.classList.contains('editing')) return startRename(rn);
            var cd = t.closest('.tkb-card'); if (cd) return openCard(cd.getAttribute('data-id'));
        });
        h.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('tkb-card')) openCard(e.target.getAttribute('data-id')); });
        h.addEventListener('input', function (e) { if (e.target.classList.contains('tkb-q')) { S.f.q = e.target.value; paintBoard(); } });
        h.addEventListener('change', function (e) { var f = e.target.getAttribute && e.target.getAttribute('data-f'); if (f) { S.f[f] = e.target.value; paintBoard(); } });
        bindDrag(h);
    }
    function paintBoard() { var q = S.host.querySelector('.tkb-q'); var pos = q ? q.selectionStart : 0; paint(); }
    function tick() {
        if (!S.host || !doc.body.contains(S.host)) { S.timer = 0; return; }
        if (!S.host.hidden && !doc.hidden && S.host.offsetParent !== null && !S.drag && !S.open && !busyEditing() && S.pend === 0) load(false);
        S.timer = setTimeout(tick, 6000);
    }
    function show(o) {
        var same = S.host === o.host && S.cab === o.cabinetId;
        S.host = o.host; S.sb = o.supabase;
        if (S.cab !== o.cabinetId) { S.cab = o.cabinetId; S.cols = null; S.cards = []; S.comments = {}; S.members = []; S.owner = false; S.meCab = ''; S.revealed = false; closeCard(true); }
        if (!S.host.__tkb) { S.host.__tkb = true; bind(S.host); if (root.NrMp && root.NrMp.onChange) root.NrMp.onChange(function () { if (S.host && S.cols) paint(); }); }
        if (!same || !S.cols) paint(true);
        load(true);
        if (!S.timer) S.timer = setTimeout(tick, 6000);
    }
    /** Прогрев: кладём доску в память устройства, чтобы первое открытие было мгновенным. Экран не трогаем. */
    async function warm(sb, cab) {
        if (S.cab === cab && S.cols) return;
        var rs = await Promise.all([sb.from('task_columns').select('*').eq('cabinet_id', cab).order('pos'), sb.from('task_cards').select('*').eq('cabinet_id', cab).order('pos').limit(1000)]);
        if (!rs[0].error && !rs[1].error && (rs[0].data || []).length && !(S.cab === cab && S.cols)) wr('nr_tkb_v1_' + cab, { cols: rs[0].data, cards: rs[1].data || [] });
    }
    var api = { show: show, warm: warm, posBetween: posBetween, needsRenorm: needsRenorm, dueState: dueState, match: match, colLoss: colLoss, checkCount: checkCount, cardsOf: cardsOf, LABELS: LABELS, _S: S };
    root.NrTasks = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
