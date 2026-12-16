/* «Аналитика → WB vs Ozon» (ТЗ владельца, 16 декабря 2026, функция 5 из 6): один товар на двух площадках за 7 дней.
   Связь по штрихкоду (mp_article_map) и ручная (wbvsoz_link). Цена Ozon пересчитывается в сомы по курсу RUB_KGS.
   Красная строка: на площадке цена выше другой больше чем на 5% и там идёт реклама. Реклама Ozon в базе по кампаниям, не по артикулам:
   «идёт реклама на Ozon» = кабинетная реклама Ozon за 7 дней > 0, сумма по Ozon-строкам не считается. */
(function (root) {
    'use strict';
    var doc = root.document;
    var S = { host: null, sb: null, cab: '', rows: null, thr: 5, sort: 'diff' };

    function num(v) { var n = +v; return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }

    /** Строка сравнения: цены в сомах, разница, прибыль на штуку (цена × (1 − комиссия) − логистика − себестоимость), флаг. */
    function calc(r, thr) {
        var rate = num(r.rate) || 1, wo = num(r.wb_orders), oo = num(r.oz_orders);
        var wbP = wo ? num(r.wb_sum) / wo : 0;
        var ozP = oo ? num(r.oz_sum) / oo * rate : num(r.oz_list) * rate;
        var cost = num(r.cost);
        var wbProfit = wbP ? wbP * (1 - num(r.wb_comm) / 100) - num(r.wb_log) - cost : null;
        var ozProfit = ozP ? ozP * (1 - num(r.oz_comm) / 100) - num(r.oz_deliv) * rate - cost : null;
        var diff = wbP && ozP ? (wbP - ozP) / Math.min(wbP, ozP) * 100 : null;   // + : на WB дороже
        var side = diff == null || Math.abs(diff) <= thr ? '' : diff > 0 ? 'wb' : 'oz';
        var adsRun = side === 'wb' ? num(r.wb_ad) > 0 : side === 'oz' ? num(r.oz_ad_total) > 0 : false;
        return { nm_id: r.nm_id, name: r.name, wbP: wbP, ozP: ozP, diff: diff, wo: wo, oo: oo, wbAd: num(r.wb_ad), wbDrr: num(r.wb_sum) ? num(r.wb_ad) / num(r.wb_sum) * 100 : 0,
                 wbProfit: wbProfit, ozProfit: ozProfit, side: side, flag: !!side && adsRun, offers: num(r.oz_offers), noCost: !cost };
    }
    function build(rows, thr) {
        var list = (rows || []).map(function (r) { return calc(r, thr); });
        var flagged = list.filter(function (x) { return x.flag; });
        return { list: list, flagged: flagged, flaggedAd: flagged.reduce(function (s, x) { return s + (x.side === 'wb' ? x.wbAd : 0); }, 0), ozAd: rows && rows[0] ? num(rows[0].oz_ad_total) : 0 };
    }
    function sorted(list, key) {
        var k = key === 'orders' ? function (x) { return x.wo + x.oo; } : function (x) { return x.diff == null ? -1 : Math.abs(x.diff); };
        return list.slice().sort(function (a, b) { return k(b) - k(a); });
    }

    function paint() {
        var h = S.host; if (!h) return;
        var hd = '<div class="fz-hd"><div class="fz-t">WB vs Ozon · 7 дней</div><span class="tk-act"><button type="button" class="wo-link-b">Связать вручную</button><button type="button" class="fz-q" aria-label="Как это работает">?</button></span></div>';
        if (!S.rows) { h.innerHTML = hd + (root.NrSk && root.NrSk.list ? root.NrSk.list(7) : ''); return; }
        var b = build(S.rows, S.thr), list = sorted(b.list, S.sort);
        var cards = '<div class="fz-cards"><div class="fz-c tk-sum"><span>Связано товаров</span><b>' + b.list.length + '</b><em>по штрихкоду и вручную</em></div>' +
            '<div class="fz-c tk-sum"><span>Дороже где идёт реклама</span><b>' + b.flagged.length + '</b><em>разница больше ' + S.thr + '%</em></div>' +
            '<div class="fz-c tk-sum"><span>Реклама WB на таких</span><b>' + nf(b.flaggedAd) + '</b><em>сом за 7 дней</em></div>' +
            '<div class="fz-c tk-sum"><span>Реклама Ozon, всего</span><b>' + nf(b.ozAd) + '</b><em>₽ за 7 дней, по кампаниям</em></div></div>';
        var body = list.length ? list.map(function (x) {
            var pr = function (v) { return v == null ? '—' : nf(v); };
            return '<tr' + (x.flag ? ' class="wo-flag"' : '') + '><td class="fz-n"><b>' + esc(x.name) + '</b><small>' + esc(x.nm_id) + ' · ' + x.offers + ' разм. Ozon</small></td><td>' + (x.wbP ? nf(x.wbP) : '—') + '</td><td>' + (x.ozP ? nf(x.ozP) : '—') + '</td>' +
                '<td><b>' + (x.diff == null ? '—' : (x.diff > 0 ? '+' : '') + x.diff.toFixed(1) + '%') + '</b></td><td>' + nf(x.wo) + ' / ' + nf(x.oo) + '</td><td>' + nf(x.wbAd) + (x.wbAd ? ' · ' + x.wbDrr.toFixed(0) + '%' : '') + '</td>' +
                '<td>' + (x.noCost ? '<i class="fz-miss">нет себест.</i>' : pr(x.wbProfit) + ' / ' + pr(x.ozProfit)) + '</td><td class="fz-r">' + (x.flag ? (x.side === 'wb' ? 'Дороже на WB: проверить цену или рекламу' : 'Дороже на Ozon: проверить цену или рекламу') : '') + '</td></tr>';
        }).join('') : '<tr><td colspan="8" class="fz-empty">Нет связанных товаров. Свяжите вручную.</td></tr>';
        h.innerHTML = hd + '<div class="wo-form" hidden><input class="tk-in wo-nm" placeholder="Артикул WB (nm)" inputmode="numeric"><input class="tk-in wo-of" placeholder="Артикул Ozon (offer_id)" style="width:220px"><button type="button" class="tk-scan wo-save">Связать</button></div>' + cards +
            '<div class="fz-tw"><table class="fz-tb"><thead><tr><th>Товар</th><th>Цена WB, сом</th><th>Цена Ozon, сом</th><th data-s="diff" class="' + (S.sort === 'diff' ? 'on' : '') + '">Разница</th><th data-s="orders" class="' + (S.sort === 'orders' ? 'on' : '') + '">Заказы WB / Ozon</th><th>Реклама WB · ДРР</th><th>Прибыль на шт, WB / Ozon</th><th>Флаг</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
            '<div class="fz-note">Цена = средняя цена заказа за 7 дней, Ozon в сомах по курсу. Прибыль на штуку без налога. Реклама Ozon в базе по кампаниям, по товарам не делится.</div>';
    }
    function help() {
        var ov = doc.createElement('div'); ov.className = 'gpl-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="gpl-md" style="width:min(720px,100%)"><div class="gpl-mh"><b>Как это работает</b><button type="button" class="gpl-x" aria-label="Закрыть">×</button></div><div class="gpl-mb"><div class="nlk-how">' +
            '<p><b>Что показывает.</b> Один товар на двух площадках: цена, заказы, реклама и прибыль на штуку за 7 дней. Связь WB и Ozon по штрихкоду, лишнее можно связать вручную.</p>' +
            '<p><b>Формулы.</b> Цена = сумма заказов / число заказов за 7 дней (Ozon × курс RUB/KGS). Разница = (цена WB − цена Ozon) / меньшая цена. Прибыль на штуку = цена × (1 − комиссия) − логистика − себестоимость.</p>' +
            '<p><b>Красная строка.</b> Цена на площадке выше другой больше чем на 5% и на этой площадке идёт реклама: вы платите за трафик туда, где дороже. У Ozon реклама считается по кабинету, не по товару.</p>' +
            '<p><b>Пример.</b> WB 4 684 сом, Ozon 5 707 сом: на Ozon дороже на 21,8%.</p>' +
            '<p><b>Что делать.</b> Выровнять цену или остановить рекламу там, где дороже.</p></div></div></div>';
        doc.body.appendChild(ov);
        var close = function () { ov.remove(); };
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); }); ov.querySelector('.gpl-x').addEventListener('click', close);
    }
    async function load() {
        if (!S.sb || !S.cab) return;
        var key = 'nr_wo_v1_' + S.cab, cab = S.cab;
        if (!S.rows) { S.rows = rd(key); paint(); }
        try {
            var r = await S.sb.rpc('wb_vs_ozon', { p_cabinet: cab });
            if (cab !== S.cab) return;
            if (r.error) throw r.error;
            S.rows = r.data || []; wr(key, S.rows); paint();
        } catch (e) { if (root.console) console.warn('[nr-wbvsoz]', e && e.message); if (!S.rows) S.host.innerHTML = '<div class="fz-hd"><div class="fz-t">WB vs Ozon</div></div><div class="fz-empty">Не получилось загрузить. <button type="button" class="fz-retry">Повторить</button></div>'; }
    }
    async function link() {
        var nm = parseInt((S.host.querySelector('.wo-nm') || {}).value, 10), of = ((S.host.querySelector('.wo-of') || {}).value || '').trim();
        if (!nm || !of) return;
        try { var r = await S.sb.rpc('wbvsoz_link', { p_cabinet: S.cab, p_nm: nm, p_offer: of }); if (r.error) throw r.error; S.rows = null; paint(); load(); }
        catch (e) { if (root.NrUi && root.NrUi.toast) root.NrUi.toast({ title: 'Не нашли такой артикул Ozon', type: 'warning' }); }
    }
    function show(o) {
        var same = S.host === o.host && S.cab === o.cabinetId;
        S.host = o.host; S.sb = o.supabase; if (S.cab !== o.cabinetId) { S.cab = o.cabinetId; S.rows = null; }
        if (!S.host.__wo) {
            S.host.__wo = true;
            S.host.addEventListener('click', function (e) {
                if (e.target.closest('.fz-q')) return help();
                if (e.target.closest('.wo-link-b')) { var f = S.host.querySelector('.wo-form'); if (f) f.hidden = !f.hidden; return; }
                if (e.target.closest('.wo-save')) return link();
                if (e.target.closest('.fz-retry')) { S.rows = null; paint(); return load(); }
                var th = e.target.closest('th[data-s]'); if (th) { S.sort = th.getAttribute('data-s'); paint(); }
            });
        }
        if (!same || !S.rows) paint();
        load();
    }
    var api = { show: show, calc: calc, build: build, sorted: sorted, _S: S };
    root.NrWbVsOz = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
