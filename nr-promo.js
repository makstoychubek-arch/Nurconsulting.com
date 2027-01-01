/* «Продвижение → Акции» (ТЗ владельца, 16 декабря 2026, функция 4 из 6): сторож обычных акций WB.
   Товары в акции с ценой до и по акции и маржой в обоих случаях; красным, если маржа по акции ниже минимума (по умолчанию 10% цены, меняется).
   Автоакции WB не отдают список товаров и выйти из акции через API нельзя: показываем только, что они идут, и ссылку «Выйти в кабинете WB».
   Данные: функция wb-promos (календарь акций WB, только чтение) + РНП (себестоимость, комиссия, логистика, хранение, реклама за 28 дней). */
(function (root) {
    'use strict';
    var TX = root.NrTax || (typeof require === 'function' ? require('./nr-tax.js') : null);
    var doc = root.document;
    var CAB_URL = 'https://seller.wildberries.ru/dp-promo-calendar';
    var S = { host: null, sb: null, cab: '', data: null, err: '', f: 'bad', busy: false };

    function num(v) { var n = +v; return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { var x = Math.round(num(n)); return (x < 0 ? '−' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    function minPct(cab) { var v = rd('nr_promo_min_' + cab); return v != null && isFinite(+v) ? +v : 10; }
    function dm(iso) { var d = String(iso || '').slice(0, 10).split('-'); return d.length === 3 ? d[2] + '.' + d[1] : ''; }

    /** Средние за период по артикулу: строки rnp_daily_data → { n, r, ss, comm% (взвешено по выручке), log, stoPen, ads } на 1 проданную штуку. */
    function aggregate(rows) {
        var by = {};
        (rows || []).forEach(function (x) {
            var a = by[x.nm_id] || (by[x.nm_id] = { n: 0, r: 0, ss: 0, cw: 0, dl: 0, st: 0, pn: 0, ad: 0 });
            a.n += num(x.sales_count); a.r += num(x.returns_count); a.ss += num(x.sales_sum); a.cw += num(x.commission_pct) * num(x.sales_sum);
            a.dl += num(x.delivery_sum); a.st += num(x.storage_sum); a.pn += num(x.penalty_sum); a.ad += num(x.ad_spend);
        });
        Object.keys(by).forEach(function (k) {
            var a = by[k], n = a.n;
            by[k] = n > 0 ? { n: n, buy: Math.max(0, n - a.r) / n, comm: a.ss > 0 ? a.cw / a.ss : 0, log: a.dl / n, stoPen: (a.st + a.pn) / n, ads: a.ad / n } : null;
        });
        return by;
    }
    /** Прибыль с единицы при цене price (сом, цена продавца после скидки): цена − комиссия − логистика − хранение/штрафы − реклама − налог от остатка (к выводу) − себестоимость (с учётом выкупа). */
    function profit(price, e, art, taxPct) {
        if (!e || !(price > 0)) return null;
        var cost = (num(art && art.cost_price) + num(art && art.other_costs_unit) + num(art && art.logistics_unit)) * e.buy;
        var p = (price * e.buy * (1 - e.comm / 100) - e.log - e.stoPen - e.ads) * (1 - num(taxPct) / 100) - cost;
        return { profit: p, margin: p / price * 100 };
    }
    /** Строка акции: цена продавца сейчас и по акции, прибыль и маржа в обоих случаях, признак «ниже минимума». */
    function row(it, art, e, taxPct, min) {
        var now = it.price > 0 ? it.price * (1 - num(it.discount) / 100) : 0;
        var promo = it.plan_price > 0 ? it.plan_price : (it.price > 0 ? it.price * (1 - num(it.plan_discount) / 100) : 0);
        var a = profit(now, e, art, taxPct), b = profit(promo, e, art, taxPct);
        var known = !!(b && art && num(art.cost_price) > 0);
        return { nm_id: it.nm_id, name: art && art.name || '', now: now, promo: promo, a: a, b: b, known: known, bad: known && (b.profit < 0 || b.margin < min) };
    }

    function paint() {
        var h = S.host; if (!h) return;
        var hd = '<div class="pm-hd"><div class="pm-t">Акции WB: сторож</div><button type="button" class="pm-q" aria-label="Как это работает">?</button></div>';
        if (S.err) { h.innerHTML = hd + '<div class="pm-empty">' + S.err + '</div>'; return; }
        if (!S.data) { h.innerHTML = hd + (root.NrSk && root.NrSk.list ? root.NrSk.list(6) : ''); return; }
        var d = S.data, min = minPct(S.cab), all = [];
        d.promos.forEach(function (p) { p.rows.forEach(function (r) { all.push({ p: p, r: r }); }); });
        if (root.NrStrip) all = all.filter(function (x) { return root.NrStrip.has('promo', x.r.nm_id); });
        var bad = all.filter(function (x) { return x.r.bad; }).sort(function (x, y) { return x.r.b.profit - y.r.b.profit; }), unk = all.filter(function (x) { return !x.r.known; });
        if (!S.fp) S.f = bad.length || !all.length ? 'bad' : 'all'; // ниже минимума никого нет: сразу показываем все товары в акциях
        var list = S.f === 'bad' ? bad : S.f === 'unk' ? unk : all.slice().sort(function (x, y) { return (x.r.known ? x.r.b.margin : 999) - (y.r.known ? y.r.b.margin : 999); });
        var cards = '<div class="pm-cards"><button type="button" class="pm-c' + (S.f === 'bad' ? ' on' : '') + '" data-f="bad"><span>Ниже минимума</span><b>' + bad.length + '</b><em>маржа по акции &lt; ' + String(min).replace('.', ',') + '%</em></button>' +
            '<button type="button" class="pm-c' + (S.f === 'all' ? ' on' : '') + '" data-f="all"><span>Товаров в акциях</span><b>' + all.length + '</b><em>' + d.promos.length + ' обычных акций</em></button>' +
            '<button type="button" class="pm-c' + (S.f === 'unk' ? ' on' : '') + '" data-f="unk"><span>Без расчёта</span><b>' + unk.length + '</b><em>нет себестоимости или продаж</em></button>' +
            '<a class="pm-c pm-auto" href="' + CAB_URL + '" target="_blank" rel="noopener"><span>Автоакции</span><b>' + d.auto.length + '</b><em>список товаров WB не отдаёт, смотрите в кабинете</em></a></div>';
        var body = list.length ? list.map(function (x) {
            var r = x.r, p = x.p;
            return '<tr class="' + (r.bad ? 'bad' : '') + '"><td class="pm-n"><b>' + esc(r.name || r.nm_id) + '</b><small>' + esc(r.nm_id) + '</small></td><td>' + esc(p.name) + '<small>' + dm(p.start) + ' – ' + dm(p.end) + '</small></td>' +
                '<td>' + nf(r.now) + '</td><td>' + nf(r.promo) + '</td>' +
                '<td>' + (r.a && r.known ? nf(r.a.profit) + '<small>' + r.a.margin.toFixed(1).replace('.', ',') + '%</small>' : '—') + '</td>' +
                '<td class="pm-m">' + (r.b && r.known ? '<b>' + nf(r.b.profit) + '</b><small>' + r.b.margin.toFixed(1).replace('.', ',') + '%</small>' : '—') + '</td>' +
                '<td>' + (r.bad ? '<a class="pm-out" href="' + CAB_URL + '" target="_blank" rel="noopener">Выйти в кабинете WB</a>' : (r.known ? '' : '<i class="pm-miss">укажи себестоимость</i>')) + '</td></tr>';
        }).join('') : '<tr><td colspan="7" class="pm-empty">' + (S.f === 'bad' ? 'Все товары в обычных акциях выше минимальной маржи' : 'Нет товаров') + '</td></tr>';
        h.innerHTML = !all.length ? hd + cards + '<div class="pm-zero"><b>В обычных акциях товаров нет</b><p>' + (d.auto.length ? 'Автоакций сейчас ' + d.auto.length + '. Какие товары в них попали, видно только в кабинете WB.' : 'Когда WB добавит товар в акцию, здесь будет цена и прибыль до и после.') + '</p><a href="' + CAB_URL + '" target="_blank" rel="noopener">Открыть акции в WB</a></div>' : hd + cards + '<div class="pm-tw"><table class="pm-tb"><thead><tr><th>Артикул</th><th>Акция</th><th>Цена сейчас</th><th>Цена в акции</th><th>Прибыль сейчас</th><th>Прибыль в акции</th><th></th></tr></thead><tbody>' + body + '</tbody></table></div>' +
            '<div class="pm-note">Только обычные акции, идущие сейчас или в ближайшие 14 дней. Цена продавца после скидки, сом. Прибыль на 1 проданную штуку по данным РНП за 28 дней.</div>';
    }
    function help() {
        var c = S.cab, ov = doc.createElement('div'); ov.className = 'gpl-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="gpl-md" style="width:min(720px,100%)"><div class="gpl-mh"><b>Как это работает</b><button type="button" class="gpl-x" aria-label="Закрыть">×</button></div><div class="gpl-mb"><div class="nlk-how">' +
            '<p><b>Что показывает.</b> Товары, которые участвуют в обычных акциях WB, с ценой сейчас и ценой в акции и прибылью с единицы в обоих случаях.</p>' +
            '<p><b>Формула.</b> К выводу = цена × выкуп × (1 − комиссия) − логистика − хранение и штрафы − реклама. Прибыль = к выводу − налог − себестоимость × выкуп. Комиссия, логистика, хранение, реклама и выкуп берутся из РНП за 28 дней на 1 проданную штуку.</p>' +
            '<p><b>Красным</b>, если прибыль по акции отрицательна или маржа ниже минимума.</p>' +
            '<p><b>Автоакции.</b> WB не отдаёт список их товаров, и выйти из акции через API нельзя, поэтому выход делается вручную в кабинете WB по ссылке в строке. Автовыхода нет.</p>' +
            '<label class="nlk-th">Минимальная маржа, % <input type="number" min="0" step="1" value="' + minPct(c) + '"></label></div></div></div>';
        doc.body.appendChild(ov);
        var close = function () { ov.remove(); };
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); }); ov.querySelector('.gpl-x').addEventListener('click', close);
        ov.querySelector('.nlk-th input').addEventListener('change', function (e) { wr('nr_promo_min_' + c, Math.max(0, num(e.target.value))); S.data && (S.data = rebuild(S.raw)); paint(); });
    }
    function iso(d) { return d.toISOString().slice(0, 10); }
    function rebuild(raw) {
        var min = minPct(S.cab), e = aggregate(raw.daily), art = {}; raw.arts.forEach(function (a) { art[a.nm_id] = a; });
        return { auto: raw.res.auto || [], promos: (raw.res.promos || []).map(function (p) { return { id: p.id, name: p.name, start: p.start, end: p.end, rows: (p.items || []).map(function (it) { return row(it, art[it.nm_id], e[it.nm_id], raw.tax, min); }) }; }) };
    }
    async function load() {
        if (!S.sb || !S.cab || S.busy === S.cab) return; var cab = S.busy = S.cab, sb = S.sb;
        var key = 'nr_promo_v1_' + cab; var cached = rd(key);
        if (!S.data && cached) { S.raw = cached; S.data = rebuild(cached); }
        paint();
        try {
            var to = new Date(Date.now() + 6 * 3600e3 - 864e5), from = new Date(to.getTime() - 27 * 864e5);
            var res = await Promise.all([
                sb.functions.invoke('wb-promos', { body: { cabinet_id: cab } }),
                sb.from('rnp_articles').select('nm_id,name,cost_price,logistics_unit,other_costs_unit').eq('cabinet_id', cab),
                root.NrSnap.all(function () { return sb.from('rnp_daily_data').select('nm_id,sales_count,sales_sum,returns_count,delivery_sum,storage_sum,penalty_sum,commission_pct,ad_spend').eq('cabinet_id', cab).gte('date', iso(from)).lte('date', iso(to)); }, ['date', 'nm_id']),
                sb.from('rnp_settings').select('options').eq('cabinet_id', cab).maybeSingle()
            ]);
            if (cab !== S.cab) return;
            // без себестоимости и продаж расчёт был бы неверным: не показываем и не запоминаем
            if (res[1].error || res[2].error || res[3].error) throw (res[1].error || res[2].error || res[3].error);
            var r0 = res[0] && res[0].data || {};
            if (res[0].error || r0.error) {
                var er = r0.error || 'wb';
                S.err = er === 'no_access' ? 'У токена кабинета нет доступа к календарю акций WB. Нужен токен с категорией «Цены и скидки» (Настройки → Токены).' : er === 'no_token' ? 'В кабинете не подключён токен WB.' : 'Не получилось загрузить акции WB. <button type="button" class="pm-retry">Повторить</button>';
                if (!S.data) paint(); return;
            }
            S.err = '';
            var opt = res[3] && res[3].data && res[3].data.options || {};
            var raw = { res: r0, arts: res[1].data || [], daily: res[2].data || [], tax: TX.at(TX.rule(opt), TX.today()) };
            S.raw = raw; S.data = rebuild(raw); wr(key, raw);
        } catch (e) { if (cab !== S.cab) return; if (root.console) console.warn('[nr-promo]', e && e.message); if (!S.data) S.err = 'Не получилось загрузить акции WB. <button type="button" class="pm-retry">Повторить</button>'; }
        finally { if (S.busy === cab) S.busy = false; }
        paint();
    }
    function show(o) {
        S.host = o.host; S.sb = o.supabase; if (S.cab !== o.cabinetId) { S.cab = o.cabinetId; S.data = null; S.raw = null; S.err = ''; }
        if (!S.host.__pm) {
            S.host.__pm = true;
            S.host.addEventListener('click', function (e) {
                if (e.target.closest('.pm-q')) return help();
                if (e.target.closest('.pm-retry')) { S.err = ''; S.data = null; paint(); return load(); }
                var c = e.target.closest('button.pm-c'); if (c) { S.fp = 1; S.f = c.getAttribute('data-f'); paint(); }
            });
        }
        if (root.NrStrip && root.document.querySelector) root.NrStrip.attach('promo', { bar: root.document.querySelector('.nrp-bar[data-nrp-bar="advertising"]'), host: S.host, db: S.sb, cabinetId: S.cab, onChange: paint });
        load();
    }
    var api = { show: show, aggregate: aggregate, profit: profit, row: row, _S: S };
    root.NrPromo = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
