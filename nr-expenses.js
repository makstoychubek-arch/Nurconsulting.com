/* Логистика → «Расходы» (владелец, 26 декабря 2026: «точно такой же расход, как в Логистике ZEVINA»): таблица с теми же графами, ввод в окне по кнопке «+ Добавить».
 * Записи те же, что в «Финансовом отчёте» и у артикула в РНП (fin_expenses, NrFinRep), поэтому внесённое здесь сразу видно в РНП и на дашборде.
 * Устройство: РАСЧЁТ (без сети, проверяется тестом) → СТРАНИЦА → ДЕЙСТВИЯ. */
(function (root) {
    'use strict';
    var doc = root.document, S = { cab: '', per: '', cur: 'som', state: 'wait', ask: '' };
    var MF = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    var ITEMS = ['Логистика', 'Карго', 'Текшер', 'Маркировка', 'Образцы', 'Самовыкупы', 'Блогеры услуга', 'Подписки', 'Фотосессия', 'Дизайн', 'Зарплата', 'Аренда'];
    var OLD = { give: 'Раздачи', ads: 'Реклама', pay: 'Зарплата', rent: 'Аренда', misc: 'Прочие расходы' };   // записи из отчёта и РНП, где статьи словами нет

    /* ───── РАСЧЁТ ───── */
    function num(s) { return parseFloat(String(s == null ? '' : s).replace(/[\s\u00a0]/g, '').replace(',', '.')) || 0; }
    /** Статья словами → строка «Финансового отчёта». Рекламу WB удерживает сам, она уже вычтена: вручную не вносим. */
    function catOf(item) {
        var t = String(item).trim().toLowerCase();
        return /^(рк|реклама|продвижение)(\s|$)/.test(t) ? 'ads' : /самовыкуп|раздач|блогер|кэшб|кешб|бартер/.test(t) ? 'give' : /зарплат|оклад/.test(t) ? 'pay' : /аренд/.test(t) ? 'rent' : 'misc';
    }
    /** Поля формы → запись; строка вместо записи: что не так. */
    function make(f) {
        var sum = num(f.sum), rate = num(f.rate), rub = f.cur === 'rub', item = String(f.item || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.d || '') || f.d < '2025-01-01') return 'Выберите дату';
        if (!item) return 'Укажите статью';
        if (!(sum > 0)) return 'Укажите сумму';
        if (rub && !(rate > 0)) return 'Укажите курс';
        var cat = catOf(item); if (cat === 'ads') return 'Реклама уже вычтена';
        return { d: f.d, d_to: null, cat: cat, nm_id: Number(f.nm) || null, amount: Math.round(sum * (rub ? rate : 1) * 100) / 100, note: String(f.note || '').trim(), item: item, who: String(f.who || '').trim(), rub: rub ? sum : null, rate: rub ? rate : null };
    }
    function inMonth(e, m) { return m === 'all' || e.d.slice(0, 7) <= m && (e.d_to || e.d).slice(0, 7) >= m; }
    function rowsOf(list, m) { return list.filter(function (e) { return inMonth(e, m); }).sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; }); }
    function months(list, today) { var o = {}; o[today.slice(0, 7)] = 1; list.forEach(function (e) { o[e.d.slice(0, 7)] = 1; }); return Object.keys(o).sort().reverse(); }

    /* ───── СТРАНИЦА ───── */
    function F() { return root.NrFinRep; }
    function host() { return doc.getElementById('gg-view-exp'); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt() + ';'; }); }
    function nf(x) { var p = String(Math.round(x * 100) / 100).split('.'); return p[0].replace(/\B(?=(\d{3})+$)/g, '\u00a0') + (p[1] ? ',' + p[1] : ''); }
    function dmy(d) { return d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4); }
    function today() { return new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10); }   // Бишкек
    function monthName(m) { return m === 'all' ? 'Всё время' : MF[+m.slice(5) - 1] + ' ' + m.slice(0, 4); }
    function uniq(k, first) { var o = {}; return first.concat(F().list().map(function (e) { return e[k]; })).filter(function (x) { return x && !o[x] && (o[x] = 1); }); }
    function opts(l) { return l.map(function (x) { return '<option value="' + esc(x) + '">'; }).join(''); }
    function lastRate() { var l = rowsOf(F().list(), 'all').filter(function (e) { return e.rate; })[0]; return l ? String(l.rate).replace('.', ',') : ''; }
    function shell(h) {
        h.innerHTML = '<div class="xp-top"><select class="xp-per" aria-label="Месяц"></select><span class="xp-sum"></span><button type="button" class="xp-add" data-add>+ Добавить</button></div>' +
            '<div class="xp-box" tabindex="0" role="region" aria-label="Расходы"><table class="xp-t"><thead><tr><th>Дата</th><th>Статья</th><th>Контрагент</th><th class="n">Курс ₽→сом</th><th class="n">Сумма, ₽</th><th class="n">Сумма, сом</th><th class="n">Итог, сом</th><th class="c">Комментарий</th><th class="w">Куда записано</th><th></th></tr></thead><tbody></tbody></table></div>';
        h.querySelector('.xp-per').addEventListener('change', function (e) { S.per = e.target.value; draw(); });
        h.addEventListener('click', onClick);
    }
    /** Окно «Новый расход»: после записи остаётся открытым, чтобы внести несколько подряд. */
    function openForm() {
        if (form()) return;
        var o = doc.createElement('div'); o.id = 'xp-ov'; o.setAttribute('data-nr-blur', '');
        o.innerHTML = '<form class="xp-f" role="dialog" aria-modal="true" aria-label="Новый расход" autocomplete="off" novalidate><header><b>Новый расход</b><button type="button" data-close aria-label="Закрыть">×</button></header>' +
            '<label>Дата<input name="d" type="date"></label><label>Статья<input name="art" list="xp-items" maxlength="60" placeholder="Карго"></label>' +
            '<label>Сумма<input name="sum" inputmode="decimal" placeholder="0"></label><div class="xp-cur" role="group" aria-label="Валюта"><button type="button" data-cur="som">сом</button><button type="button" data-cur="rub">₽</button></div>' +
            '<label class="xp-rate">Курс<input name="rate" inputmode="decimal" placeholder="1,17"></label><label class="xp-w2">Контрагент<input name="who" list="xp-who" maxlength="60"></label><label class="xp-w2">Куда записать<select name="nm"></select></label><label class="xp-w2">Комментарий<input name="note" maxlength="200"></label><button type="submit" class="xp-go">Записать</button>' +
            '<datalist id="xp-items">' + opts(uniq('item', ITEMS)) + '</datalist><datalist id="xp-who">' + opts(uniq('who', [])) + '</datalist></form>';
        doc.body.appendChild(o); var f = form(); f.elements.d.value = today(); f.elements.rate.value = lastRate(); cur(f, S.cur); fillNm(f); F().loadArts(S.cab).then(function () { if (f === form()) fillNm(f); }).catch(function () { /* без артикулов: весь кабинет */ });
        f.addEventListener('submit', function (e) { e.preventDefault(); submit(f); });
        o.addEventListener('click', function (e) { var b = e.target.closest('button'); if (e.target === o || b && b.hasAttribute('data-close')) closeForm(); else if (b && b.hasAttribute('data-cur')) cur(f, b.getAttribute('data-cur')); });
        doc.addEventListener('keydown', onKey, true); f.elements.art.focus({ preventScroll: true });
    }
    /** «Куда записать»: весь кабинет или один артикул; артикулы по группам РНП, если они уже известны. */
    function fillNm(f) {
        var s = f.elements.nm, v = s.value, names = {}, used = {}, gr = [];
        F().arts().forEach(function (a) { names[a[0]] = a[1]; });
        try { gr = root.RNP.groupsView() || []; } catch (e) { gr = []; }
        var opt = function (n) { used[n] = 1; return '<option value="' + esc(n) + '">' + esc(names[n]) + '</option>'; };
        var h = gr.map(function (g) { var l = g.nms.filter(function (n) { return names[n] && !used[n]; }); return l.length ? '<optgroup label="' + esc(g.name) + '">' + l.map(opt).join('') + '</optgroup>' : ''; }).join('');
        var rest = F().arts().map(function (a) { return a[0]; }).filter(function (n) { return !used[n]; }).map(opt).join('');
        s.innerHTML = '<option value="">Весь кабинет</option>' + h + (h && rest ? '<optgroup label="Остальные">' + rest + '</optgroup>' : rest); s.value = v; if (s.selectedIndex < 0) s.value = '';
    }
    function form() { return doc.querySelector('#xp-ov .xp-f'); }
    function closeForm() { var o = doc.getElementById('xp-ov'); if (o) o.remove(); doc.removeEventListener('keydown', onKey, true); var b = host() && host().querySelector('.xp-add'); if (b) b.focus({ preventScroll: true }); }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeForm(); } }
    function cur(f, c) { S.cur = c; f.classList.toggle('rub', c === 'rub'); Array.prototype.forEach.call(f.querySelectorAll('[data-cur]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-cur') === c); }); }
    function rowHtml(e, arts) {
        var to = e.nm_id ? arts[e.nm_id] || String(e.nm_id) : 'Весь кабинет', note = e.note || '';
        return '<tr><td>' + dmy(e.d) + (e.d_to ? ' – ' + dmy(e.d_to) : '') + '</td><td>' + esc(e.item || (e.nm_id ? 'Расход артикула' : OLD[e.cat] || '')) + '</td><td>' + esc(e.who) + '</td><td class="n">' + (e.rate ? nf(+e.rate) : '') + '</td><td class="n">' + (e.rub ? nf(+e.rub) : '') + '</td><td class="n">' + (e.rub ? '' : nf(+e.amount)) + '</td><td class="n b">' + nf(+e.amount) + '</td><td class="c" title="' + esc(note) + '">' + esc(note) + '</td><td class="w' + (e.nm_id ? '' : ' all') + '">' + esc(to) + '</td>' +
            '<td class="x"><button type="button" data-x="' + esc(e.id) + '"' + (e.tmp ? ' disabled' : '') + (S.ask === e.id ? ' class="ask"' : '') + ' aria-label="Удалить расход ' + nf(+e.amount) + '">' + (S.ask === e.id ? 'Удалить?' : '×') + '</button></td></tr>';
    }
    function draw() {
        var h = host(); if (!h || h.hidden || !F()) return;
        if (!h.firstElementChild) shell(h);
        var list = F().list(), t = today(), ms = months(list, t); if (S.per !== 'all' && ms.indexOf(S.per) < 0) S.per = ms[0];
        var per = h.querySelector('.xp-per'), po = ms.concat('all').map(function (m) { return '<option value="' + m + '"' + (m === S.per ? ' selected' : '') + '>' + monthName(m) + '</option>'; }).join('');
        if (per.__h !== po) { per.innerHTML = po; per.__h = po; } per.value = S.per;
        var wait = S.state === 'wait' && !list.length, l = rowsOf(list, S.per), arts = {}, sk = '<i class="nr-skel xp-w"></i>', sum = S.per === 'all' ? l.reduce(function (s, e) { return s + +e.amount; }, 0) : F().sum(S.per + '-01', S.per + '-31', null);
        F().arts().forEach(function (a) { arts[a[0]] = a[1]; });
        h.querySelector('.xp-sum').innerHTML = '<span>Сегодня<b>' + (wait ? sk : nf(F().sum(t, t, null))) + '</b></span><span>Всего<b>' + (wait ? sk : nf(sum)) + '</b></span>';
        h.querySelector('.xp-t tbody').innerHTML = wait ? Array(9).join('<tr>' + Array(11).join('<td>' + sk + '</td>') + '</tr>') :
            l.length ? l.map(function (e) { return rowHtml(e, arts); }).join('') : '<tr class="z"><td colspan="10">' + (S.state === 'err' ? 'Расходы не загрузились. <button type="button" data-retry>Повторить</button>' : 'За этот месяц расходов нет') + '</td></tr>';
    }

    /* ───── ДЕЙСТВИЯ ───── */
    function toast(t, a, b) { try { root.NrUi.toast(t, a, b); } catch (e) { /* без тоста */ } }
    function submit(f) {
        var g = function (n) { return f.elements[n].value; };
        var x = make({ d: g('d'), item: g('art'), who: g('who'), sum: g('sum'), rate: g('rate'), note: g('note'), nm: g('nm'), cur: S.cur });
        if (typeof x === 'string') {
            toast('error', x, x === 'Реклама уже вычтена' ? 'Она приходит сама из отчёта WB.' : undefined);
            var bad = { 'Выберите дату': 'd', 'Укажите сумму': 'sum', 'Укажите курс': 'rate' }[x] || 'art'; f.elements[bad].focus(); return;
        }
        S.per = S.per === 'all' ? 'all' : x.d.slice(0, 7); F().save(x);
        ['art', 'who', 'sum', 'note'].forEach(function (n) { f.elements[n].value = ''; }); f.elements.art.focus(); draw();
        toast('success', nf(x.amount) + ' сом · ' + x.item);
    }
    function onClick(e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-add')) { openForm(); return; }
        if (b.hasAttribute('data-retry')) { load(); return; }
        if (!b.hasAttribute('data-x')) return;
        var id = b.getAttribute('data-x'); if (S.ask === id) { S.ask = ''; F().drop(id); } else S.ask = id;   // удаляем вторым нажатием
        draw();
    }
    function load() {
        var c = S.cab; S.state = 'wait'; var p = F().load(c, true); draw(); F().loadArts(c).then(function () { if (c === S.cab) draw(); }).catch(function () { /* имена артикулов не пришли */ });   // при каждом открытии перечитываем: расход могли внести с другого устройства
        p.then(function () { if (c === S.cab) { S.state = 'ok'; draw(); } }, function () { if (c === S.cab) { S.state = 'err'; draw(); } });
    }
    function show(cab) { if (!cab || !F() || !host()) return; if (S.cab !== cab) { S.cab = cab; S.ask = ''; S.per = ''; } load(); }

    root.NrExpenses = { show: show, _make: make, _cat: catOf, _rows: rowsOf, _months: months, _nf: nf };
    if (typeof module !== 'undefined') module.exports = root.NrExpenses;
    if (doc) doc.addEventListener('nr-expenses', draw);
})(typeof window !== 'undefined' ? window : globalThis);
