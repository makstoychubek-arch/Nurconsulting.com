/* «Логистика → Замороженные» (ТЗ владельца, 16 декабря 2026, функция 2 из 6): деньги в остатках без продаж 30 / 60 / 90+ дней.
   Заморожено = остаток × себестоимость. Дней запаса = остаток / средние продажи в день за 30 дней в наличии. Данные: RPC frozen_money (WB).
   Ozon и продажи по размерам пока не считаем: размеры показываем как остаток, дни без продаж считаются по артикулу. */
(function (root) {
    'use strict';
    var doc = root.document;
    var BK = [['30', '30–59 дней'], ['60', '60–89 дней'], ['90+', '90+ дней']];
    var S = { host: null, sb: null, cab: '', rows: null, f: 'all', sort: 'frozen' };

    function num(v) { var n = +v; return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }

    /** Итоги по корзинам 30 / 60 / 90+ и общая сумма замороженного (ok не считаем). */
    function buckets(rows) {
        var out = { total: 0, qty: 0, by: { '30': { n: 0, qty: 0, sum: 0 }, '60': { n: 0, qty: 0, sum: 0 }, '90+': { n: 0, qty: 0, sum: 0 } }, nocost: 0 };
        (rows || []).forEach(function (r) {
            var b = out.by[r.bucket]; if (!b) return;
            b.n++; b.qty += num(r.qty); b.sum += num(r.frozen); out.total += num(r.frozen); out.qty += num(r.qty);
            if (!r.has_cost) out.nocost++;
        });
        return out;
    }
    /** Рекомендация по строке: что делать с остатком. */
    function reco(r) {
        if (!r.has_cost) return 'Укажите себестоимость';
        if (r.bucket === '90+') return 'Скидка или вывоз';
        if (r.bucket === '60') return 'Скидка и реклама';
        if (r.bucket === '30') return 'Реклама, проверить карточку';
        return '';
    }
    function visible(rows, f, sort) {
        var a = (rows || []).filter(function (r) { return r.bucket !== 'ok' && (f === 'all' || r.bucket === f); });
        var key = sort === 'idle' ? function (r) { return r.days_idle == null ? 9999 : num(r.days_idle); } : function (r) { return num(r.frozen); };
        return a.sort(function (x, y) { return key(y) - key(x); });
    }

    function sizesHtml(s) {
        var a = (s || []).filter(function (x) { return num(x.qty) > 0; }).sort(function (x, y) { return String(x.size).localeCompare(String(y.size), 'ru', { numeric: true }); });
        return a.map(function (x) { return '<span class="fz-sz">' + esc(x.size) + ' <b>' + nf(x.qty) + '</b></span>'; }).join('');
    }
    function paint() {
        var h = S.host; if (!h) return;
        var rows = S.rows, hd = '<div class="fz-hd"><div class="fz-t">Замороженные деньги</div><button type="button" class="fz-q" aria-label="Как это работает">?</button></div>';
        if (!rows) { h.innerHTML = hd + (root.NrSk && root.NrSk.list ? root.NrSk.list(7) : ''); return; }
        var b = buckets(rows), list = visible(rows, S.f, S.sort);
        var cards = '<div class="fz-cards"><button type="button" class="fz-c' + (S.f === 'all' ? ' on' : '') + '" data-f="all"><span>Всего заморожено</span><b>' + nf(b.total) + '</b><em>' + nf(b.qty) + ' шт</em></button>' +
            BK.map(function (k) { var x = b.by[k[0]]; return '<button type="button" class="fz-c' + (S.f === k[0] ? ' on' : '') + '" data-f="' + k[0] + '"><span>' + k[1] + '</span><b>' + nf(x.sum) + '</b><em>' + x.n + ' арт. · ' + nf(x.qty) + ' шт</em></button>'; }).join('') + '</div>';
        var body = list.length ? list.map(function (r) {
            return '<tr><td class="fz-n"><b>' + esc(r.name || r.nm_id) + '</b><small>' + esc(r.nm_id) + '</small></td><td>' + nf(r.qty) + '</td><td>' + (r.has_cost ? '<b>' + nf(r.frozen) + '</b>' : '<i class="fz-miss">укажи</i>') + '</td>' +
                '<td>' + (r.days_idle == null ? 'нет продаж' : r.days_idle + ' дн') + '</td><td>' + (r.stock_days == null ? '—' : nf(r.stock_days) + ' дн') + '</td><td class="fz-s">' + sizesHtml(r.sizes) + '</td><td class="fz-r">' + esc(reco(r)) + '</td></tr>';
        }).join('') : '<tr><td colspan="7" class="fz-empty">Нет артикулов в этой группе</td></tr>';
        h.innerHTML = hd + cards + '<div class="fz-tw"><table class="fz-tb"><thead><tr><th>Артикул</th><th>Остаток</th><th data-s="frozen" class="' + (S.sort === 'frozen' ? 'on' : '') + '">Заморожено</th><th data-s="idle" class="' + (S.sort === 'idle' ? 'on' : '') + '">Без продаж</th><th>Дней запаса</th><th>Размеры</th><th>Что делать</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
            '<div class="fz-note">Только Wildberries. Новинки младше 30 дней не показываем. ' + (b.nocost ? b.nocost + ' арт. без себестоимости (сумма 0). ' : '') + 'Дни без продаж считаются по артикулу, не по размеру.</div>';
    }
    function help() {
        var ov = doc.createElement('div'); ov.className = 'gpl-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="gpl-md" style="width:min(720px,100%)"><div class="gpl-mh"><b>Как это работает</b><button type="button" class="gpl-x" aria-label="Закрыть">×</button></div><div class="gpl-mb"><div class="nlk-how">' +
            '<p><b>Что показывает.</b> Артикулы с остатком, которые не продавались 30, 60 или 90 и более дней, и сколько денег в них лежит.</p>' +
            '<p><b>Формулы.</b> Заморожено = остаток × себестоимость. Дни без продаж = сегодня − дата последней продажи. Дней запаса = остаток / (продажи за 30 дней / дней, когда товар был в наличии).</p>' +
            '<p><b>Дни в наличии.</b> Остаток снимается раз в сутки. Пока снимков меньше 30, недостающие дни считаем «в наличии»: запас может быть занижен, через месяц цифра станет точной.</p>' +
            '<p><b>Пример.</b> 136 шт × 850 = 115 600 заморожено; последняя продажа 40 дней назад, группа «30–59».</p>' +
            '<p><b>Что делать.</b> 30: реклама и проверка карточки. 60: скидка и реклама. 90+: скидка или вывоз.</p></div></div></div>';
        doc.body.appendChild(ov);
        var close = function () { ov.remove(); };
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); }); ov.querySelector('.gpl-x').addEventListener('click', close);
    }
    async function load() {
        if (!S.sb || !S.cab) return;
        var key = 'nr_fz_v1_' + S.cab, cab = S.cab;
        if (!S.rows) { S.rows = rd(key); paint(); }
        try {
            var r = await S.sb.rpc('frozen_money', { p_cabinet: cab });
            if (cab !== S.cab) return;
            if (r.error) throw r.error;
            S.rows = r.data || []; wr(key, S.rows); paint();
        } catch (e) { if (root.console) console.warn('[nr-frozen]', e && e.message); if (!S.rows) { S.host.innerHTML = '<div class="fz-hd"><div class="fz-t">Замороженные деньги</div></div><div class="fz-empty">Не получилось загрузить. <button type="button" class="fz-retry">Повторить</button></div>'; } }
    }
    function show(o) {
        var same = S.host === o.host && S.cab === o.cabinetId;
        S.host = o.host; S.sb = o.supabase; if (S.cab !== o.cabinetId) { S.cab = o.cabinetId; S.rows = null; }
        if (!S.host.__fz) {
            S.host.__fz = true;
            S.host.addEventListener('click', function (e) {
                if (e.target.closest('.fz-q')) return help();
                if (e.target.closest('.fz-retry')) { S.rows = null; paint(); return load(); }
                var c = e.target.closest('.fz-c'); if (c) { S.f = c.getAttribute('data-f'); return paint(); }
                var th = e.target.closest('th[data-s]'); if (th) { S.sort = th.getAttribute('data-s'); paint(); }
            });
        }
        if (!same || !S.rows) paint();
        load();
    }
    var api = { show: show, buckets: buckets, reco: reco, visible: visible, _S: S };
    root.NrFrozen = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
