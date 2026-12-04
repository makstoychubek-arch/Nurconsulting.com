/* Дашборд: блок «Долг ФФ» (владелец, 4 декабря 2026, макет «Баланс ФФ»).
   Долг Новому ФФ: стартовая запись (расчёт Амана на 26.11.2026), дальше каждый день +50 сом за каждую FBS-отправку (rnp_fbs_split),
   плюс записи вручную: «Оплата» уменьшает долг, «Услуги» увеличивают. Записи хранятся в ff_ledger (видит только владелец кабинета).
   Блок появляется, только если у кабинета есть записи. Данные из кэша устройства показываются сразу, свежие подставляются без перерисовки. */
(function (root) {
    'use strict';
    var doc = root.document;
    var RATE = 50, SHOW = 6;
    var MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var S = { cab: '', rows: [], fbs: {}, all: false, seq: 0, del: '' };

    function $(id) { return doc.getElementById(id); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.abs(Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function db() { try { return typeof supabase !== 'undefined' ? supabase : null; } catch (e) { return null; } }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function yesterday() { return new Date(Date.now() + 6 * 3600e3 - 864e5).toISOString().slice(0, 10); }
    function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function readC(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function writeC(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }

    // ===== Чистый расчёт (проверяется тестом) =====
    /** rows — записи ff_ledger {id,d,kind,amount,comment}; fbs — карта день → число FBS-отправок.
     *  Возвращает {balance, list (свежее сверху), yest}; FBS считается только за дни строго после старта. */
    function calc(rows, fbs, yIso) {
        var start = null;
        (rows || []).forEach(function (r) { if (r.kind === 'start' && (!start || r.d > start.d)) start = r; });
        if (!start) return null;
        var ev = [{ id: start.id, d: start.d, kind: 'start', amt: Number(start.amount) || 0, c: start.comment || 'Остаток', o: 0 }];
        (rows || []).forEach(function (r) {
            if (r.kind === 'start' || r.d < start.d) return;
            var a = Number(r.amount) || 0;
            ev.push({ id: r.id, d: r.d, kind: r.kind, amt: r.kind === 'payment' ? -a : a, c: r.comment || (r.kind === 'payment' ? 'Оплата' : 'Услуга'), o: 1, manual: true });
        });
        Object.keys(fbs || {}).forEach(function (d) {
            var n = Number(fbs[d]) || 0;
            if (d > start.d && d <= yIso && n > 0) ev.push({ id: 'fbs-' + d, d: d, kind: 'fbs', amt: n * RATE, c: 'FBS · ' + n, o: 0 });
        });
        ev.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o; });
        var bal = 0;
        ev.forEach(function (e) { bal = e.kind === 'start' ? e.amt : bal + e.amt; });
        var yv = (fbs && Number(fbs[yIso]) || 0) * RATE;
        return { balance: bal, list: ev.slice().reverse(), yest: yv, start: start.d };
    }

    // ===== Рисование =====
    function dayHtml(d) { return '<div class="nrfd-d"><b>' + Number(d.slice(8, 10)) + '</b><span>' + MON[Number(d.slice(5, 7)) - 1] + '</span></div>'; }
    function rowHtml(e) {
        var sum = e.kind === 'start' ? nf(e.amt) : (e.amt < 0 ? '−' : '+') + nf(e.amt), cls = e.kind === 'start' ? '' : (e.amt < 0 ? ' up' : ' dn');
        var del = e.manual ? '<button type="button" class="nrfd-x' + (S.del === e.id ? ' on' : '') + '" data-del="' + esc(e.id) + '" aria-label="Удалить запись">' + (S.del === e.id ? 'Удалить?' : '×') + '</button>' : '';
        return '<div class="nrfd-r">' + dayHtml(e.d) + '<div class="nrfd-t">' + esc(e.c) + '</div><div class="nrfd-v' + cls + '">' + sum + '</div>' + del + '</div>';
    }
    function paint() {
        var host = $('nr-ffd'); if (!host) return;
        var m = calc(S.rows, S.fbs, yesterday());
        if (!m) { host.hidden = true; return; }
        host.hidden = false;
        var sh = S.all ? m.list : m.list.slice(0, SHOW);
        var more = m.list.length > SHOW ? '<button type="button" class="nrfd-more" data-more="1">' + (S.all ? 'Свернуть' : 'Все записи · ' + m.list.length) + '</button>' : '';
        var viewer = !!(root.NrViewer && root.NrViewer.on);
        var h = '<div class="nrfd-top"><div class="nrfd-l">Долг ФФ</div><div class="nrfd-n">' + (m.balance < 0 ? '−' : '') + nf(m.balance) + '<small>сом</small></div><div class="nrfd-s">Вчера ' + (m.yest ? '+' + nf(m.yest) : '0') + '</div>' +
            (viewer ? '' : '<div class="nrfd-a"><button type="button" data-ff="payment">Оплата</button><button type="button" class="p" data-ff="service">Услуги</button></div>') + '</div>' +
            '<div class="nrfd-h">' + sh.map(rowHtml).join('') + more + '</div>';
        if (host.__h !== h) { host.innerHTML = h; host.__h = h; }
    }

    // ===== Данные =====
    async function load(c) {
        var sb = db(); if (!sb) throw new Error('нет базы');
        var r = await sb.from('ff_ledger').select('id,d,kind,amount,comment,created_at').eq('cabinet_id', c).order('d', { ascending: true }).order('created_at', { ascending: true });
        if (r.error) throw r.error;
        var rows = r.data || [], fbs = {}, st = null;
        rows.forEach(function (x) { if (x.kind === 'start' && (!st || x.d > st)) st = x.d; });
        if (st && st < yesterday()) {
            var f = await sb.rpc('rnp_fbs_split', { p_cabinet: c, p_from: addDays(st, 1), p_to: yesterday() });
            if (!f.error) (f.data || []).forEach(function (x) { var d = String(x.d || '').slice(0, 10); if (d) fbs[d] = (fbs[d] || 0) + (Number(x.orders_fbs) || 0); });
            else throw f.error;
        }
        return { rows: rows, fbs: fbs };
    }
    async function refresh() {
        var c = cab(); if (!c) return;
        var seq = ++S.seq, k = 'nr_ffd_v1_' + c;
        if (S.cab !== c) { var ca = readC(k); S.cab = c; S.rows = ca ? ca.rows : []; S.fbs = ca ? ca.fbs : {}; S.del = ''; paint(); }
        try {
            var d = await load(c);
            if (seq !== S.seq || S.cab !== c) return;
            S.rows = d.rows; S.fbs = d.fbs; writeC(k, d); paint();
        } catch (e) { if (root.console) console.warn('[nr-ffd]', e && e.message); }
    }
    function toast(t, text) { try { if (root.NrUi && root.NrUi.toast) root.NrUi.toast('error', t, text); } catch (e) { /* без окна */ } }

    // ===== Окно «Оплата / Услуги» =====
    function sheet(kind) {
        close();
        var el = doc.createElement('div'); el.id = 'nrfd-sh'; el.setAttribute('data-nr-blur', '');
        el.innerHTML = '<div class="nrfd-sheet" role="dialog" aria-label="' + (kind === 'payment' ? 'Оплата ФФ' : 'Услуги ФФ') + '"><h3>' + (kind === 'payment' ? 'Оплата ФФ' : 'Услуги ФФ') + '</h3>' +
            '<input id="nrfd-a" inputmode="numeric" placeholder="Сумма, сом" autocomplete="off"><input id="nrfd-c" placeholder="Комментарий (коротко)" maxlength="80" autocomplete="off">' +
            '<div class="nrfd-b"><button type="button" data-x="1">Отмена</button><button type="button" class="p" data-ok="' + kind + '">Добавить</button></div></div>';
        doc.body.appendChild(el);
        setTimeout(function () { var a = $('nrfd-a'); if (a) a.focus(); }, 30);
    }
    function close() { var e = $('nrfd-sh'); if (e) e.remove(); }
    async function add(kind) {
        var a = parseInt((($('nrfd-a') || {}).value || '').replace(/\D/g, ''), 10), c = (($('nrfd-c') || {}).value || '').trim();
        if (!a) { var i = $('nrfd-a'); if (i) i.focus(); return; }
        var cb = cab(), tmp = 'tmp-' + Date.now(), row = { id: tmp, d: new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10), kind: kind, amount: a, comment: c || null };
        close();
        S.rows = S.rows.concat([row]); paint(); // мгновенно, запись уходит в фоне
        var sb = db(), res = sb ? await sb.from('ff_ledger').insert({ cabinet_id: cb, d: row.d, kind: kind, amount: a, comment: row.comment }).select('id').single() : { error: { message: 'нет базы' } };
        if (res.error) { S.rows = S.rows.filter(function (r) { return r.id !== tmp; }); paint(); toast('Не записали', 'Запись не сохранилась, нажмите ещё раз'); return; }
        S.rows = S.rows.map(function (r) { return r.id === tmp ? Object.assign({}, r, { id: res.data.id }) : r; });
        writeC('nr_ffd_v1_' + cb, { rows: S.rows, fbs: S.fbs }); paint();
    }
    async function del(id) {
        var keep = S.rows.slice(), cb = cab();
        S.rows = S.rows.filter(function (r) { return r.id !== id; }); S.del = ''; paint();
        var sb = db(), res = sb ? await sb.from('ff_ledger').delete().eq('id', id) : { error: { message: 'нет базы' } };
        if (res.error) { S.rows = keep; paint(); toast('Не удалили', 'Запись осталась, попробуйте ещё раз'); return; }
        writeC('nr_ffd_v1_' + cb, { rows: S.rows, fbs: S.fbs });
    }

    function init() {
        var host = $('nr-ffd'); if (!host || host.__init) return; host.__init = true;
        host.addEventListener('click', function (e) {
            var t = e.target.closest ? e.target.closest('button') : null; if (!t) return;
            if (t.hasAttribute('data-ff')) { sheet(t.getAttribute('data-ff')); return; }
            if (t.hasAttribute('data-more')) { S.all = !S.all; paint(); return; }
            if (t.hasAttribute('data-del')) { var id = t.getAttribute('data-del'); if (S.del === id) del(id); else { S.del = id; paint(); setTimeout(function () { if (S.del === id) { S.del = ''; paint(); } }, 3000); } }
        });
        doc.addEventListener('click', function (e) {
            var sh = $('nrfd-sh'); if (!sh) return;
            if (e.target === sh) { close(); return; }
            var b = e.target.closest ? e.target.closest('button') : null; if (!b || !sh.contains(b)) return;
            if (b.hasAttribute('data-x')) close(); else if (b.hasAttribute('data-ok')) add(b.getAttribute('data-ok'));
        });
        doc.addEventListener('keydown', function (e) { if ($('nrfd-sh')) { if (e.key === 'Escape') close(); else if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') { var ok = $('nrfd-sh').querySelector('[data-ok]'); if (ok) add(ok.getAttribute('data-ok')); } } });
        doc.addEventListener('cabinet-changed', function () { setTimeout(refresh, 0); });
        setTimeout(refresh, 0); setTimeout(refresh, 1500);
    }
    var api = { calc: calc, RATE: RATE, refresh: refresh, init: init };
    root.NrFFD = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
