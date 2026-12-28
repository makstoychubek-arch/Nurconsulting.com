/* «Аналитика → ABC → Обзор» (от владельца, 28 декабря 2026: «про прибыль только, расходы не надо»).
 * Один экран: классы по прибыли, накопленная прибыль, матрица «прибыль × ровность спроса», что делать и список артикулов.
 * Цифры считает nr-analytics.js (abcCalc), здесь только сводка (model) и рисование. Доли и графики серые, зелёный и красный
 * только у плюса и минуса. Устройство файла: СЧЁТ → КИРПИЧИ → БЛОКИ → СПИСОК → НАЖАТИЯ → API. */
(function (root) {
    'use strict';
    var CLS = ['A', 'B', 'C'], XYZ = ['X', 'Y', 'Z', ''], PAGE = 40;
    var XN = { X: 'Ровный', Y: 'Средний', Z: 'Скачет', '': 'Мало данных' };
    /** Что делать: порядок кнопок, какая сумма стоит рядом и как её назвать */
    var ACTS = [
        { k: 'Убыток', t: 'Продаются в минус', m: 'profit', n: 'потеряно за 28 дней', bad: 1 },
        { k: 'Пополнить', t: 'Прибыльные, остатка меньше чем на 14 дней', m: 'profit', n: 'прибыль за 28 дней' },
        { k: 'Распродать', t: 'Прибыли почти нет, остатка больше чем на 90 дней', m: 'frozen', n: 'денег в остатке' },
        { k: 'Нет себеса', t: 'Не внесена себестоимость, прибыль не посчитать', m: 'revenue', n: 'выручка за 28 дней' },
        { k: 'Проверить', t: 'Класс C: поднять цену или вывести', m: 'profit', n: 'прибыль за 28 дней' },
        { k: 'Развить', t: 'Класс B: можно растить', m: 'profit', n: 'прибыль за 28 дней' },
        { k: 'Беречь', t: 'Класс A: держать запас и цену', m: 'profit', n: 'прибыль за 28 дней' },
        { k: 'dead', name: 'Без продаж', t: 'Остаток есть, выкупов за 28 дней нет', m: 'frozen', n: 'денег в остатке' }
    ];

    /* ───────── СЧЁТ ───────── */
    function n0(v) { v = Number(v); return isFinite(v) ? v : 0; }
    function sum(list, k) { return list.reduce(function (a, x) { return a + n0(x[k]); }, 0); }
    function inAct(x, k) { return k === 'dead' ? !!x.dead : !x.dead && x.actS === k; }
    /** Сводка по списку артикулов (уже с классами). by это основа классов: прибыль, в запасном ответе сервера выручка. Доли считаем от плюсовых сумм. */
    function model(list, dead, by) {
        by = by || 'profit'; var pos = function (l) { return l.reduce(function (a, x) { return a + Math.max(0, n0(x.val)); }, 0); };
        var m = { n: list.length, by: by, sum: sum(list, 'val'), pos: pos(list), cls: {}, mat: {}, acts: [], curve: [], rank: list.filter(function (x) { return x.cls; }) }, all = list.concat(dead || []);
        CLS.forEach(function (c) { var l = list.filter(function (x) { return x.cls === c; }); m.cls[c] = { n: l.length, revenue: sum(l, 'revenue'), profit: sum(l, 'profit') }; });
        ['n', 'revenue', 'profit'].forEach(function (k) {
            var t = CLS.reduce(function (a, c) { return a + Math.max(0, m.cls[c][k]); }, 0);
            CLS.forEach(function (c) { m.cls[c]['s_' + k] = t > 0 ? Math.max(0, m.cls[c][k]) / t * 100 : 0; });
        });
        CLS.forEach(function (c) { XYZ.forEach(function (z) {
            var l = list.filter(function (x) { return x.cls === c && (x.xyz ? x.xyz.cls : '') === z; });
            m.mat[c + z] = { n: l.length, val: sum(l, 'val'), share: m.pos > 0 ? pos(l) / m.pos * 100 : 0 };
        }); });
        ACTS.forEach(function (a) { var l = all.filter(function (x) { return inAct(x, a.k); }); if (l.length) m.acts.push({ k: a.k, name: a.name || a.k, t: a.t, n: l.length, sum: sum(l, by === 'revenue' && a.m === 'profit' ? 'revenue' : a.m), sn: a.n, bad: a.bad }); });
        var acc = 0; m.curve = m.rank.map(function (x) { acc += Math.max(0, n0(x.val)); return m.pos > 0 ? acc / m.pos * 100 : 0; });
        return m;
    }
    /** Список под фильтрами st: cls, xy («A» + «X»), act, q (сортировка: sort, dir) */
    function pickList(list, dead, st) {
        var l = st.act === 'dead' ? dead.slice() : list.filter(function (x) {
            return (!st.cls || x.cls === st.cls) && (st.xy == null || x.cls + (x.xyz ? x.xyz.cls : '') === st.xy) && (!st.act || inAct(x, st.act));
        });
        var c = COLS.filter(function (x) { return x.k === st.sort; })[0], d = st.dir === 1 ? 1 : -1;
        if (!c) return l;
        return l.map(function (x, i) { return { x: x, i: i, v: c.v(x) }; }).sort(function (a, b) {
            if (a.v == null || b.v == null) return a.v == null ? (b.v == null ? a.i - b.i : 1) : -1;
            return typeof a.v === 'string' ? d * -a.v.localeCompare(b.v, 'ru') || a.i - b.i : d * (a.v - b.v) || a.i - b.i;
        }).map(function (o) { return o.x; });
    }

    /* ───────── КИРПИЧИ ───────── */
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function num(v) { return Math.round(n0(v)).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' '); }
    function dec(v) { return (Math.round(v * 10) / 10).toLocaleString('ru-RU'); }
    function pct(v) { return v == null ? '—' : dec(v) + '%'; }
    /** Крупные суммы коротко: 12,9 млн, 340 тыс */
    function short(v) { var a = Math.abs(v = n0(v)); return a >= 1e6 ? dec(v / 1e6) + ' млн' : a >= 1e4 ? num(v / 1e3) + ' тыс' : num(v); }
    function sign(v, txt) { return v == null ? '—' : '<span class="' + (v > 0 ? 'ab-up' : v < 0 ? 'ab-dn' : '') + '">' + txt + '</span>'; }
    function goods(n) { var a = n % 10, b = n % 100; return num(n) + (a === 1 && b !== 11 ? ' артикул' : a > 1 && a < 5 && (b < 12 || b > 14) ? ' артикула' : ' артикулов'); }
    function sk(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px;border-radius:6px"></i>'; }
    function rate(a, b, min) { return b >= (min || 1) ? a / b * 100 : null; }

    /* ───────── БЛОКИ ───────── */
    function card(cls, title, note, inner) { return '<section class="ab-c ' + cls + '"><header><b>' + title + '</b><span>' + note + '</span></header>' + inner + '</section>'; }
    var BARS = [['profit', 'Прибыль'], ['revenue', 'Выручка'], ['n', 'Товары']], WORD = { profit: 'прибыль', revenue: 'выручка' }, WORDS = { profit: 'прибыли', revenue: 'выручки' };
    function bars(m, st) {
        var o = BARS.map(function (b) {
            var seg = m ? CLS.map(function (c) {
                var x = m.cls[c], s = x['s_' + b[0]], v = b[0] === 'n' ? goods(x.n) : num(x[b[0]]);
                return s > 0 ? '<i class="k' + c + '" style="flex-grow:' + s + '" tabindex="0" aria-label="Класс ' + c + ', ' + b[1].toLowerCase() + ': ' + v + ', ' + pct(s) + '" data-tip="Класс ' + c + '|' + b[1] + ': ' + v + '|' + pct(s) + '">' + (s >= 11 ? dec(s) + '%' : '') + '</i>' : '';
            }).join('') : sk('100%', 26);
            return '<div class="ab-bar"><span>' + b[1] + '</span><div>' + (seg || '<em>нет данных</em>') + '</div></div>';
        }).join('');
        return card('ab-sum', 'Классы', 'A даёт 80% ' + WORDS[m ? m.by : 'profit'] + ', B ещё 15%, C остальное', '<div class="ab-tot">' + (m ? sign(m.sum, num(m.sum)) : sk('150px', 28)) + '<span>' + WORD[m ? m.by : 'profit'] + ' за 28 дней</span></div>' + o + '<div class="ab-leg">' + CLS.map(function (c) {
            return '<button type="button" data-cls="' + c + '" aria-pressed="' + (st.cls === c) + '"><i class="k' + c + '"></i><b>' + c + '</b><span>' + (m ? m.cls[c].n : '·') + '</span></button>';
        }).join('') + '</div>');
    }
    function curve(m) {
        var n = m && m.pos > 0 ? m.rank.length : 0, body = '';
        if (n) {
            var X = function (i) { return (i / n * 100).toFixed(2); }, d = 'M0 100';
            m.curve.forEach(function (v, i) { d += 'L' + X(i + 1) + ' ' + (100 - v).toFixed(2); });
            var a = m.cls.A.n, b = a + m.cls.B.n;
            body = '<div class="ab-plot" tabindex="0" role="img" aria-label="Накопленная доля ' + WORDS[m.by] + ': ' + goods(a) + ' класса A дают 80%"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
                '<path class="g" d="M0 0H100M0 50H100M0 100H100"/><path class="z" d="M' + X(a) + ' 0V100M' + X(b) + ' 0V100"/><path class="f" d="' + d + 'L100 100Z"/><path class="r" d="M0 20H100"/><path class="l" d="' + d + '"/></svg>' +
                '<u class="ab-x" hidden></u><u class="ab-dot" hidden></u><em' + (X(a) > 84 ? ' class="lf"' : '') + ' style="left:' + X(a) + '%">80%</em></div>' +
                '<div class="ab-ax">' + [['A', a], ['B', b - a], ['C', n - b]].map(function (z) { return '<span style="flex-grow:' + z[1] + '">' + (z[1] / n > 0.07 ? z[0] : '') + '</span>'; }).join('') + '</div>';
        } else body = '<div class="ab-plot">' + (m ? '' : sk('100%', 150)) + '</div><div class="ab-ax"><span></span></div>';
        return card('ab-cur', 'Накопленная ' + WORD[m ? m.by : 'profit'], n ? goods(n) + ' от самого прибыльного' : 'от самого прибыльного артикула', body);
    }
    function matrix(m, st) {
        var o = '<div class="ab-m"><span></span>' + XYZ.map(function (z) { return '<span class="h">' + (z ? '<b>' + z + '</b>' : '') + XN[z] + '</span>'; }).join('');
        CLS.forEach(function (c) {
            o += '<span class="v"><b>' + c + '</b></span>' + XYZ.map(function (z) {
                var x = m && m.mat[c + z]; if (!m) return sk('100%', 44);
                var p = Math.round(Math.min(1, x.share / 50) * 88);
                return '<button type="button" data-xy="' + c + z + '"' + (x.n ? '' : ' disabled') + ' aria-pressed="' + (st.xy === c + z) + '" class="' + (p > 46 ? 'inv' : '') + '" style="--p:' + (x.n ? Math.max(4, p) : 0) + '%" data-tip="' + c + z + ': ' + XN[z].toLowerCase() + ' спрос|' + goods(x.n) + '|' + (m.by === 'profit' ? 'Прибыль ' : 'Выручка ') + num(x.val) + ', ' + pct(x.share) + '"><b>' + (x.n || '') + '</b>' + (x.n ? '<span>' + pct(x.share) + '</span>' : '') + '</button>';
            }).join('');
        });
        return card('ab-mat', 'Прибыль и спрос', 'сколько артикулов и доля ' + WORDS[m ? m.by : 'profit'], o + '</div>');
    }
    function chips(m, st) {
        var o = m ? m.acts.map(function (a) {
            return '<button type="button" data-act="' + a.k + '" aria-pressed="' + (st.act === a.k) + '" title="' + esc(a.t) + '"><b>' + a.name + '</b><i>' + a.n + '</i><span' + (a.bad ? ' class="ab-dn"' : '') + ' title="' + a.sn + '">' + short(a.sum) + '</span></button>';
        }).join('') : [1, 2, 3, 4, 5, 6].map(function () { return '<button type="button" disabled>' + sk('96px', 12) + '</button>'; }).join('');
        return '<div class="ab-acts" role="group" aria-label="Что делать">' + o + '</div>';
    }

    /* ───────── СПИСОК ───────── */
    function noCost(x) { return x.ext && !(x.cost > 0); }
    var dash = '<span class="ab-mu">—</span>', P = function (g) { return function (x) { return x.ext && !noCost(x) && !x.dead ? g(x) : null; }; }; // P: только там, где прибыль посчитана
    var COLS = [
        { k: 'name', t: 'Артикул', c: 'nm', v: function (x) { return String(x.label); }, h: function (x) { return (x.photo ? '<img src="' + esc(x.photo) + '" alt="" loading="lazy" decoding="async">' : '<i class="ab-noph"></i>') + '<div><b>' + esc(x.label) + '</b><small>' + esc(x.nm || '') + '</small></div>'; } },
        { k: 'cls', t: 'Класс', c: 'cl', v: function (x) { return x.cls ? -(CLS.indexOf(x.cls) * 10 + (x.xyz ? XYZ.indexOf(x.xyz.cls) : 3)) : null; }, h: function (x) { return x.cls ? '<i class="ab-l k' + x.cls + '">' + x.cls + '</i><span>' + (x.xyz ? x.xyz.cls : '') + '</span>' : dash; } },
        { k: 'profit', t: 'Прибыль', c: 'pr', v: P(function (x) { return x.profit; }), h: function (x, mx) { var v = this.v(x); return v == null ? (noCost(x) ? '<span class="ab-mu">нет себеса</span>' : dash) : '<b>' + sign(v, num(v)) + '</b><i class="ab-w"><u style="width:' + (mx > 0 && v > 0 ? Math.max(1, v / mx * 100).toFixed(1) : 0) + '%"></u></i>'; } },
        { k: 'share', t: 'Доля', c: 'sh', v: function (x) { return x.cls ? x.share : null; }, h: function (x) { var v = this.v(x); return v == null ? dash : pct(v); } },
        { k: 'unit', t: 'На 1 шт', c: 'u1', v: P(function (x) { return x.sc > 0 ? x.profit / x.sc : null; }), h: function (x) { var v = this.v(x); return v == null ? dash : sign(v, num(v)); } },
        { k: 'margin', t: 'Маржа', tip: 'Прибыль ÷ «К перечислению», как в РНП', c: 'mg', v: P(function (x) { return x.tt > 0 ? x.profit / x.tt * 100 : null; }), h: function (x) { var v = this.v(x); return v == null ? dash : sign(v, pct(v)); } },
        { k: 'roi', t: 'Окупаемость', c: 'ro', v: P(function (x) { return x.costSum > 0 ? x.profit / x.costSum * 100 : null; }), h: function (x) { var v = this.v(x); return v == null ? dash : sign(v, pct(v)); } },
        { k: 'sold', t: 'Выкуплено', c: 'od', v: function (x) { return x.ext ? x.sc : null; }, h: function (x) { return x.ext ? num(x.sc) : dash; } },
        { k: 'revenue', t: 'Выручка', c: 'rv', v: function (x) { return x.revenue; }, h: function (x) { return num(x.revenue); } },
        { k: 'delta', t: 'К прошлым', c: 'dl', v: function (x) { return x.prevRev > 0 ? (x.revenue - x.prevRev) / x.prevRev * 100 : null; }, h: function (x) { var v = this.v(x); return v == null ? (x.ext && x.revenue > 0 ? '<span class="ab-mu">новый</span>' : dash) : sign(v, (v > 0 ? '+' : '') + (Math.abs(v) >= 1000 ? num(v) + '%' : pct(v))); } },
        { k: 'act', t: 'Что делать', c: 'ac', v: function (x) { return x.dead ? 'Без продаж' : x.actS; }, h: function (x) { return '<span title="' + esc(x.act || '') + '">' + (x.dead ? 'Без продаж' : x.actS) + '</span>'; } }
    ];
    function rowHtml(x, i, mx, open) {
        return '<div class="ab-r' + (open ? ' open' : '') + '" role="button" tabindex="0" aria-expanded="' + !!open + '" data-nm="' + esc(x.nm) + '">' + COLS.map(function (c) { return '<div class="' + c.c + '" data-l="' + c.t + '">' + c.h(x, mx) + '</div>'; }).join('') + '</div>';
    }
    /** Раскрытый артикул: все строки большой таблицы, разделами */
    function detHtml(x, sections) {
        return '<div class="ab-det">' + sections.map(function (s) { return '<dl><dt>' + esc(s.title) + '</dt>' + s.rows.map(function (r) { return '<dd><span>' + r.name + '</span><b>' + r.f(x) + '</b></dd>'; }).join('') + '</dl>'; }).join('') + '</div>';
    }
    function headHtml(st) { return '<div class="ab-r ab-h">' + COLS.map(function (c) { return '<button type="button" class="' + c.c + '" data-sort="' + c.k + '"' + (c.tip ? ' title="' + c.tip + '"' : '') + (st.sort === c.k ? ' aria-sort="' + (st.dir === 1 ? 'ascending' : 'descending') + '"' : '') + '>' + c.t + (st.sort === c.k ? (st.dir === 1 ? ' ↑' : ' ↓') : '') + '</button>'; }).join('') + '</div>'; }
    function skRows() { var o = ''; for (var i = 0; i < 9; i++) o += '<div class="ab-r">' + COLS.map(function (c, j) { return '<div class="' + c.c + '">' + (j ? sk('56%', 11) : '<i class="ab-noph"></i>' + sk('120px', 11)) + '</div>'; }).join('') + '</div>'; return o; }

    /* ───────── НАЖАТИЯ И РИСОВАНИЕ ───────── */
    var ST = { cls: '', xy: null, act: '', sort: 'profit', dir: -1, open: '', lim: PAGE }, CTX = null;
    try { var sv = JSON.parse(root.localStorage.getItem('nr_abc_sort2') || 'null'); if (sv && COLS.some(function (c) { return c.k === sv[0]; })) { ST.sort = sv[0]; ST.dir = sv[1] === 1 ? 1 : -1; } } catch (e) { /* обычный порядок */ }
    function filterName() { var a = ACTS.filter(function (x) { return x.k === ST.act; })[0]; return a ? (a.name || a.k) + ': ' + a.t.charAt(0).toLowerCase() + a.t.slice(1) : ST.xy != null ? 'Класс ' + ST.xy.charAt(0) + ', спрос ' + XN[ST.xy.slice(1)].toLowerCase() : ST.cls ? 'Класс ' + ST.cls : 'Все артикулы'; }
    function listHtml() {
        var l = pickList(CTX.list, CTX.dead, ST), mx = l.reduce(function (a, x) { return Math.max(a, n0(x.profit)); }, 0), on = ST.cls || ST.act || ST.xy != null;
        return '<div class="ab-lh"><b>' + filterName() + '</b><span>' + goods(l.length) + '</span>' + (on ? '<button type="button" data-clear>Показать все</button>' : '') + '</div>' + headHtml(ST) +
            l.slice(0, ST.lim).map(function (x, i) { var op = String(x.nm) === ST.open; return rowHtml(x, i, mx, op) + (op ? detHtml(x, CTX.sections) : ''); }).join('') +
            (l.length > ST.lim ? '<button type="button" class="ab-more" data-more>Показать ещё ' + Math.min(PAGE * 2, l.length - ST.lim) + '</button>' : '') + (l.length ? '' : '<p class="ab-no">Таких артикулов нет.</p>');
    }
    function html(m) { return '<div class="ab-top">' + bars(m, ST) + curve(m) + matrix(m, ST) + '</div>' + chips(m, ST) + '<div class="ab-list" aria-live="off">' + (m ? listHtml() : headHtml(ST) + skRows()) + '</div><div class="ab-tip" hidden></div>'; }
    function skeleton() { return html(null); }
    function paint(host, ctx) {
        CTX = ctx; CTX.m = model(ctx.list, ctx.dead, ctx.by);
        if (ST.act && !CTX.m.acts.some(function (a) { return a.k === ST.act; })) ST.act = '';
        if (ST.sort === 'profit' && CTX.m.by === 'revenue') ST.sort = 'revenue';
        if (ST.xy != null && !CTX.m.mat[ST.xy].n) ST.xy = null;
        host.innerHTML = html(CTX.m); bind(host);
    }
    /** Фильтр или сортировка: меняем только нажатые кнопки и список, графики стоят */
    function relist(host) {
        [].forEach.call(host.querySelectorAll('[aria-pressed]'), function (b) { b.setAttribute('aria-pressed', String(b.hasAttribute('data-cls') ? ST.cls === b.getAttribute('data-cls') : b.hasAttribute('data-xy') ? ST.xy === b.getAttribute('data-xy') : ST.act === b.getAttribute('data-act'))); });
        var l = host.querySelector('.ab-list'); if (l) l.innerHTML = listHtml();
    }
    function toggle(host, r) {
        var nm = r.getAttribute('data-nm'), d = host.querySelector('.ab-det'), was = ST.open;
        if (d) { d.previousElementSibling.classList.remove('open'); d.previousElementSibling.setAttribute('aria-expanded', 'false'); d.remove(); }
        ST.open = was === nm ? '' : nm; if (!ST.open) return;
        var x = CTX.list.concat(CTX.dead).filter(function (y) { return String(y.nm) === nm; })[0]; if (!x) return;
        r.classList.add('open'); r.setAttribute('aria-expanded', 'true'); r.insertAdjacentHTML('afterend', detHtml(x, CTX.sections));
    }
    function click(e) {
        var host = this, t = e.target.closest('[data-cls],[data-xy],[data-act],[data-sort],[data-clear],[data-more],.ab-r[data-nm]'); if (!t || !CTX) return;
        if (t.hasAttribute('data-nm')) { toggle(host, t); return; }
        if (t.hasAttribute('data-more')) ST.lim += PAGE * 2;
        else if (t.hasAttribute('data-sort')) { var k = t.getAttribute('data-sort'); if (ST.sort === k) ST.dir = -ST.dir; else { ST.sort = k; ST.dir = -1; } try { root.localStorage.setItem('nr_abc_sort2', JSON.stringify([ST.sort, ST.dir])); } catch (err) { /* без памяти */ } }
        else {
            var c = t.getAttribute('data-cls'), xy = t.getAttribute('data-xy'), a = t.getAttribute('data-act'), was = ST;
            ST = { cls: c && was.cls !== c ? c : '', xy: xy != null && was.xy !== xy ? xy : null, act: a && was.act !== a ? a : '', sort: was.sort, dir: was.dir, open: '', lim: PAGE };
        }
        relist(host);
    }
    function tip(host, html, x, y) {
        var t = host.querySelector('.ab-tip'), b = host.getBoundingClientRect(); if (!t) return;
        if (!html) { t.hidden = true; return; }
        if (t._h !== html) { t.innerHTML = html; t._h = html; } t.hidden = false;
        t.style.transform = 'translate(' + Math.round(Math.max(4, Math.min(x - b.left + 12, b.width - t.offsetWidth - 4))) + 'px,' + Math.round(Math.max(4, y - b.top - t.offsetHeight - 10)) + 'px)';
    }
    function tipOf(s) { return s.split('|').map(function (l, i) { return i ? '<span>' + l + '</span>' : '<b>' + l + '</b>'; }).join(''); }
    function point(host, plot, i, x, y) {
        var l = CTX.m.rank, r = plot.getBoundingClientRect(); i = Math.max(0, Math.min(l.length - 1, i)); if (!l[i]) return;
        var px = (i + 1) / l.length * 100, py = 100 - CTX.m.curve[i], v = plot.querySelector('.ab-x'), d = plot.querySelector('.ab-dot');
        plot._i = i; v.hidden = d.hidden = false; v.style.left = d.style.left = px + '%'; d.style.top = py + '%';
        tip(host, (l[i].photo ? '<img src="' + esc(l[i].photo) + '" alt="">' : '') + '<b>' + esc(l[i].label) + '</b><span>№ ' + (i + 1) + ', класс ' + l[i].cls + '</span><span>' + (CTX.m.by === 'profit' ? 'Прибыль ' : 'Выручка ') + num(l[i].val) + '</span><span>Накоплено ' + pct(CTX.m.curve[i]) + '</span>', x == null ? r.left + r.width * px / 100 : x, y == null ? r.top + r.height * py / 100 : y);
    }
    function move(e) {
        var host = this, p = e.target.closest('.ab-plot'), t = e.target.closest('[data-tip]');
        if (p && CTX && CTX.m.curve.length) { var r = p.getBoundingClientRect(); point(host, p, Math.ceil((e.clientX - r.left) / r.width * CTX.m.rank.length) - 1, e.clientX, e.clientY); return; }
        off(host); if (t) tip(host, tipOf(esc(t.getAttribute('data-tip'))), e.clientX, e.clientY);
    }
    function off(host) { [].forEach.call(host.querySelectorAll('.ab-x,.ab-dot'), function (u) { u.hidden = true; }); tip(host, ''); }
    function key(e) {
        var r = e.target.closest && e.target.closest('.ab-r[data-nm]'), p = e.target.closest && e.target.closest('.ab-plot');
        if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(this, r); }
        else if (p && CTX && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); point(this, p, (p._i == null ? -1 : p._i) + (e.key === 'ArrowRight' ? 1 : -1)); }
    }
    function focus(e) { var t = e.target.closest('[data-tip]'); if (t && t.matches(':focus-visible')) { var r = t.getBoundingClientRect(); tip(this, tipOf(esc(t.getAttribute('data-tip'))), r.left, r.top); } }
    function bind(host) {
        if (host._ab) return; host._ab = 1;
        host.addEventListener('click', click); host.addEventListener('pointermove', move); host.addEventListener('keydown', key); host.addEventListener('focusin', focus);
        host.addEventListener('pointerleave', function () { off(host); }); host.addEventListener('focusout', function () { off(host); });
    }

    root.NrAbc = { paint: paint, skeleton: skeleton, model: model, pickList: pickList };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.NrAbc;
})(typeof window !== 'undefined' ? window : globalThis);
