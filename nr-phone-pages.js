/* Телефон: быстрые кнопки «Штрафы», «А/Б», «Отзывы», «Цены» (владелец, 5 декабря 2026, макет «Телефон: быстрые кнопки», «делай»).
   «Штрафы»: страница по дням, вкладки «Штрафы» и «Прочие удержания», выбор площадки WB / Ozon / Вместе общим переключателем NrMp.
   Новое = штраф, которого человек ещё не видел (ключи показанных хранятся на устройстве, nr_seen_fines_<кабинет>); красная точка на кнопке.
   «Отзывы»: страницы «Отзывы» и «Вопросы» с последними ответами Акылай (WB; у Ozon отзывов в базе пока нет).
   Данные: WB штрафы и удержания из raw_finance_report, Ozon из ozon_operations_daily, отзывы review_reply_log, вопросы wb_restock_questions.
   Кэш на устройстве показываем сразу, свежее подставляем тихо. */
(function (root) {
    'use strict';
    var doc = root.document;
    var DAYS = 14;

    // ===== Чистые функции (тесты в nr-phone-pages_test.js) =====
    var OZ_FINE = /fine|penalt|штраф|defect/i;
    var OZ_OTHER_SKIP = /^POSTING:|^ITEM:1$/;
    var OZ_NAMES = {
        DefectFineErrors: 'Штраф за брак и ошибки', Promotion: 'Продвижение', PayPerClick: 'Оплата за клик', CrossDock: 'Кросс-докинг', PremiumMembership: 'Premium: подписка',
        PremiumSubscription: 'Premium: подписка', PremiumMailingCommission: 'Premium: рассылка', AnalyticsPro: 'Аналитика Pro', SupplyInbound: 'Приёмка поставки', Placements: 'Размещение',
        AcceleratedReviewCollection: 'Ускоренный сбор отзывов', InternetSiteAdvertising: 'Реклама на сайтах', DisplayAdvertisingPlacement: 'Медийная реклама', Disposal: 'Утилизация',
        SellerReturns: 'Возвраты продавца', SellerReturnDelivery: 'Доставка возврата', CourierDeliveryReinvoiceReturn: 'Курьерский возврат'
    };
    function num(v) { var x = Number(v); return isFinite(x) ? x : 0; }
    function fmt(v) { return Math.round(num(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function dshort(iso) { var m = String(iso || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? m[2] + '.' + m[1] : ''; }
    function today() { var d = new Date(Date.now() + 6 * 36e5); return d.toISOString().slice(0, 10); } // Бишкек
    function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

    // Строка WB → запись {mp, day, kind: 'fine'|'other', title, sub, amt, key}
    function wbItem(r) {
        var op = String(r.supplier_oper_name || '');
        var sub = r.sa_name ? 'арт. ' + r.sa_name : (r.nm_id ? 'арт. ' + r.nm_id : '');
        var base = { mp: 'wb', day: String(r.rr_dt || '').slice(0, 10), sub: sub };
        if (op === 'Штраф') return Object.assign(base, { kind: 'fine', title: r.bonus_type_name || 'Штраф', amt: num(r.penalty), key: 'wb:' + r.rrd_id });
        if (op === 'Удержание') return Object.assign(base, { kind: 'other', title: r.bonus_type_name || 'Удержание', amt: num(r.deduction), key: 'wb:' + r.rrd_id });
        if (op === 'Хранение') return Object.assign(base, { kind: 'other', title: 'Платное хранение', sub: '', amt: num(r.storage_fee), key: 'wb:st' });
        if (op === 'Услуга по обработке Товара') return Object.assign(base, { kind: 'other', title: 'Приёмка товара', sub: '', amt: num(r.acceptance), key: 'wb:acc' });
        return null;
    }
    function ozItem(r) {
        var t = String(r.op_type || ''), n = String(r.op_name || '');
        var amt = Math.abs(num(r.amount));
        var title = OZ_NAMES[n] || n;
        var sub = num(r.cnt) > 1 ? num(r.cnt) + ' операций' : '';
        var base = { mp: 'oz', day: String(r.d || '').slice(0, 10), title: title, sub: sub, amt: amt, key: 'oz:' + r.d + ':' + n + ':' + Math.round(amt * 100) };
        if (OZ_FINE.test(n)) { base.kind = 'fine'; return base; }
        if (OZ_OTHER_SKIP.test(t)) return null;
        base.kind = 'other'; return base;
    }
    // Одинаковые «агрегатные» строки (хранение, приёмка) за день складываем в одну
    function build(wbRows, ozRows) {
        var items = [], agg = {};
        (wbRows || []).forEach(function (r) {
            var it = wbItem(r); if (!it || !it.amt) return;
            if (it.key === 'wb:st' || it.key === 'wb:acc') { var k = it.key + it.day; if (agg[k]) { agg[k].amt += it.amt; return; } it.key = it.key + ':' + it.day; agg[k] = it; }
            items.push(it);
        });
        (ozRows || []).forEach(function (r) { var it = ozItem(r); if (it && it.amt) items.push(it); });
        return items;
    }
    function pick(items, mp, kind) { return items.filter(function (i) { return (mp === 'all' || i.mp === (mp === 'ozon' ? 'oz' : mp)) && i.kind === kind; }); }
    function byDay(list, from, to) {
        var map = {};
        for (var d = to; d >= from; d = addDays(d, -1)) map[d] = [];
        list.forEach(function (i) { if (map[i.day]) map[i.day].push(i); });
        return Object.keys(map).sort().reverse().map(function (d) {
            var arr = map[d].sort(function (a, b) { return b.amt - a.amt; });
            return { day: d, items: arr, total: arr.reduce(function (s, i) { return s + i.amt; }, 0) };
        });
    }
    function newKeys(items, seen) { var s = {}; (seen || []).forEach(function (k) { s[k] = 1; }); return items.filter(function (i) { return !s[i.key]; }); }
    // Первый заход: показанным считаем всё, что старше 3 дней, чтобы красная точка не вспыхнула из-за истории
    function initialSeen(items, now) { var lim = addDays(now, -3); return items.filter(function (i) { return i.day < lim; }).map(function (i) { return i.key; }); }

    // ===== Отрисовка =====
    var S = { cab: '', mp: 'wb', rtab: 'rev', ftab: 'fine', items: null, rev: null, que: null, newSet: {}, loaded: { f: false, r: false } };
    var MPN = { wb: 'Wildberries', ozon: 'Ozon', all: 'Вместе' };
    function mpNow() { try { return (root.NrMp && root.NrMp.get()) || 'wb'; } catch (e) { return 'wb'; } }
    function cur(mp) { return mp === 'oz' ? '₽' : 'с'; }
    function skeleton(n) { var h = ''; for (var i = 0; i < n; i++) h += '<div class="pp-it pp-sk"><i></i><i></i></div>'; return h; }

    function finesHtml() {
        var mp = S.mp, items = S.items;
        var tabs = '<div class="pp-seg"><span data-pp="ftab:fine" class="' + (S.ftab === 'fine' ? 'on' : '') + '">Штрафы' + (S.ftab !== 'fine' && hasNewFines() ? '<i class="pp-dt"></i>' : '') + '</span><span data-pp="ftab:other" class="' + (S.ftab === 'other' ? 'on' : '') + '">Прочие удержания</span></div>';
        if (!items) return tabs + '<div class="pp-sum"><div class="pp-card"><div class="pp-lbl">За ' + DAYS + ' дней</div><div class="pp-big">—</div></div><div class="pp-card"><div class="pp-lbl">Новых</div><div class="pp-big">—</div></div></div>' + (S.errF ? root.NrUi.failHtml('fines', loadFines) : skeleton(4));
        var to = today(), from = addDays(to, -(DAYS - 1));
        var list = pick(items, mp, S.ftab), days = byDay(list, from, to);
        var nNew = S.ftab === 'fine' ? list.filter(function (i) { return S.newSet[i.key]; }).length : 0;
        var h = tabs + '<div class="pp-sum"><div class="pp-card"><div class="pp-lbl">За ' + DAYS + ' дней</div><div class="pp-big' + (mp === 'all' && money(list, mp) ? ' pp-two' : '') + '">' + (money(list, mp) || '0') + '</div></div>' +
            '<div class="pp-card"><div class="pp-lbl">' + (S.ftab === 'fine' ? 'Новых с прошлого захода' : 'Операций') + '</div><div class="pp-big' + (nNew ? ' pp-r' : '') + '">' + (S.ftab === 'fine' ? nNew : list.length) + '</div></div></div>';
        if (S.ftab === 'other') h += '<div class="pp-note">Хранение, приёмка, реклама из баланса и всё, что площадка списала помимо штрафов.</div>';
        var gap = [];
        function flush() { if (!gap.length) return; var a = gap[0], b = gap[gap.length - 1]; h += '<div class="pp-day"><div class="pp-dh"><span>' + (a === b ? dshort(a) : dshort(b) + ' – ' + dshort(a)) + '</span><b>' + (S.ftab === 'fine' ? 'без штрафов' : '—') + '</b></div></div>'; gap = []; }
        days.forEach(function (d) {
            if (!d.items.length && d.day !== to) { gap.push(d.day); return; }
            flush();
            var t = d.day === to ? dshort(d.day) + ' · сегодня' : dshort(d.day);
            h += '<div class="pp-day"><div class="pp-dh"><span>' + t + '</span><b>' + (d.items.length ? money(d.items, mp) : (S.ftab === 'fine' ? 'без штрафов' : '—')) + '</b></div>';
            d.items.forEach(function (i) {
                var nw = S.ftab === 'fine' && S.newSet[i.key];
                h += '<div class="pp-it' + (nw ? ' pp-new' : '') + '"><div class="pp-t">' + esc(i.title) + (nw ? '<span class="pp-tag">новое</span>' : '') + '</div><div class="pp-a">−' + fmt(i.amt) + (mp === 'all' ? ' ' + cur(i.mp) : '') + '</div>' + (i.sub ? '<div class="pp-s">' + esc(i.sub) + '</div>' : '') + '</div>';
            });
            h += '</div>';
        });
        flush();
        return h;
    }
    function money(list, mp) {
        var w = 0, o = 0; list.forEach(function (i) { if (i.mp === 'oz') o += i.amt; else w += i.amt; });
        if (mp === 'ozon') return o ? '−' + fmt(o) + ' ₽' : '';
        if (mp === 'wb') return w ? '−' + fmt(w) + ' с' : '';
        return [w ? '−' + fmt(w) + ' с' : '', o ? '−' + fmt(o) + ' ₽' : ''].filter(Boolean).join(' · ');
    }
    function stars(n) { n = Math.max(0, Math.min(5, Math.round(num(n)))); return '<span class="pp-st">' + '★'.repeat(n) + '<span style="opacity:.3">' + '★'.repeat(5 - n) + '</span></span>'; }
    function replyBlock(txt, status) {
        if (status === 'none') return '<div class="pp-rep pp-no"><small>Без ответа</small>Акылай ответит после проверки.</div>';
        return '<div class="pp-rep' + (status === 'wait' ? ' pp-wait' : '') + '"><small>Ответ Акылай · ' + (status === 'sent' ? 'отправлен' : 'на согласовании') + '</small>' + esc(txt) + '</div>';
    }
    function reviewsHtml() {
        var mp = S.mp, wb = mp !== 'ozon', rev = S.rev, que = S.que;
        var nR = rev ? rev.length : 0, nQ = que ? que.length : 0;
        var h = '<div class="pp-seg"><span data-pp="rtab:rev" class="' + (S.rtab === 'rev' ? 'on' : '') + '">Отзывы' + (rev && wb ? ' · ' + nR : '') + '</span><span data-pp="rtab:que" class="' + (S.rtab === 'que' ? 'on' : '') + '">Вопросы' + (que && wb ? ' · ' + nQ : '') + '</span></div>';
        if (mp === 'ozon') return h + '<div class="pp-note">Отзывы и вопросы Ozon пока не подключены. Здесь покажем, когда появятся данные.</div>';
        var list = S.rtab === 'rev' ? rev : que;
        if (!list) return h + (S.errR ? root.NrUi.failHtml('reviews', loadReviews) : skeleton(3));
        if (!list.length) return h + '<div class="pp-note">Пока ничего нет.</div>';
        h += '<div class="pp-note">' + (S.rtab === 'rev' ? 'Последние отзывы и ответы Акылай.' : 'Последние вопросы покупателей и ответы.') + '</div>';
        list.forEach(function (r) {
            if (S.rtab === 'rev') {
                var st = r.sent_to_wb || r.status === 'published' ? 'sent' : r.reply_text ? 'wait' : 'none';
                h += '<div class="pp-rv"><div class="pp-top">' + stars(r.rating) + '<span class="pp-who">' + esc((r.buyer_name || 'Покупатель') + (r.product_name ? ' · ' + r.product_name : '')) + ' · ' + dshort(String(r.review_created_at || r.created_at || '').slice(0, 10)) + '</span></div>' +
                    '<div class="pp-txt">' + esc(r.review_text || 'Без текста') + '</div>' + replyBlock(r.reply_text, st) + '</div>';
            } else {
                var qs = r.status === 'answered' ? 'sent' : 'none';
                h += '<div class="pp-rv"><div class="pp-top"><span class="pp-who">' + esc(r.product || r.article || '') + ' · ' + dshort(String(r.created_at || '').slice(0, 10)) + '</span><span class="pp-pill' + (qs === 'sent' ? ' pp-g' : '') + '">' + (qs === 'sent' ? 'отвечен' : 'без ответа') + '</span></div>' +
                    '<div class="pp-txt"><b>' + esc(r.question_text || '') + '</b></div>' + (qs === 'sent' ? replyBlock(r.wb_answer, 'sent') : replyBlock('', 'none')) + '</div>';
            }
        });
        return h;
    }
    function hasNewFines() { return Object.keys(S.newSet).length > 0; }

    function paint() {
        var f = doc.getElementById('pp-fines'), r = doc.getElementById('pp-reviews');
        if (f) { var hf = finesHtml(); if (f.__h !== hf) { f.innerHTML = hf; f.__h = hf; } }
        if (r) { var hr = reviewsHtml(); if (r.__h !== hr) { r.innerHTML = hr; r.__h = hr; } }
        dots();
    }

    // ===== Красные точки на кнопках =====
    function dots() {
        var nf = S.badgeFines || 0, nr = S.badgeRev || 0;
        var a = doc.querySelector('#nr-tiles [data-nmd="go:phone-fines"]'), b = doc.querySelector('#nr-tiles [data-nmd="go:phone-reviews"]');
        var qa = doc.querySelector('#nr-qb [data-go="phone-fines"]'), qb = doc.querySelector('#nr-qb [data-go="phone-reviews"]');
        function set(tile, n) { if (!tile) return; var e = tile.querySelector('em.pp-badge'); if (!n) { if (e) e.remove(); return; } if (!e) { e = doc.createElement('em'); e.className = 'pp-badge'; tile.appendChild(e); } e.textContent = n > 9 ? '9+' : String(n); }
        set(a, nf); set(b, nr); set(qa, nf); set(qb, nr);
    }

    // ===== Данные =====
    function db() { try { var c = typeof supabase !== 'undefined' ? supabase : null; return c && typeof c.from === 'function' ? c : null; } catch (e) { return null; } }
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    function seenKey(c) { return 'nr_seen_fines_' + c; }
    var inflight = {};

    function loadFines() {
        var sb = db(), c = cab(); if (!sb || !c) return Promise.resolve();
        var key = 'f' + c; if (inflight[key]) return inflight[key];
        var to = today(), from = addDays(to, -(DAYS - 1));
        var wbQ = root.NrSnap.all(function () { return sb.from('raw_finance_report').select('rrd_id,rr_dt,supplier_oper_name,bonus_type_name,penalty,deduction,storage_fee,acceptance,nm_id,sa_name').eq('cabinet_id', c).gte('rr_dt', from).lte('rr_dt', to).in('supplier_oper_name', ['Штраф', 'Удержание', 'Хранение', 'Услуга по обработке Товара']); }, ['rrd_id']).then(function (r) { return r.error ? null : (r.data || []); }).catch(function () { return null; });
        var ozQ = Promise.resolve(sb.from('ozon_operations_daily').select('d,op_type,op_name,amount,cnt').eq('cabinet_id', c).gte('d', from).lte('d', to).limit(2000)).then(function (r) { return r.error ? null : (r.data || []); }).catch(function () { return null; });
        inflight[key] = Promise.all([wbQ, ozQ]).then(function (a) {
            inflight[key] = null;
            if (cab() !== c) return;
            // Оба запроса не дошли (сеть, база): оставляем то, что уже на экране, а не рисуем «штрафов нет» и не затираем кэш
            if (a[0] === null && a[1] === null && !S.items) { S.errF = true; return paint(); }
            S.errF = false;
            if ((a[0] === null && a[1] === null) || ((a[0] === null || a[1] === null) && S.items)) return;
            var items = build(a[0] || [], a[1] || []);
            S.items = items; S.loaded.f = true;
            wr('nr_pp_f_' + c, { items: items, t: Date.now() });
            markNew(c, items); paint();
        }, function () { inflight[key] = null; });
        return inflight[key];
    }
    function markNew(c, items) {
        var fines = items.filter(function (i) { return i.kind === 'fine'; });
        var seen = rd(seenKey(c));
        if (!seen) { seen = initialSeen(fines, today()); wr(seenKey(c), seen); }
        var fresh = newKeys(fines, seen), set = {};
        fresh.forEach(function (i) { set[i.key] = 1; });
        S.badgeFines = fresh.length;
        if (!S.open) S.newSet = set; // пока страница открыта, подсветку не снимаем
        dots();
    }
    function markSeen() {
        var c = cab(); if (!c || !S.items) return;
        var fines = S.items.filter(function (i) { return i.kind === 'fine'; });
        var seen = (rd(seenKey(c)) || []).concat(fines.map(function (i) { return i.key; }));
        var u = {}; seen = seen.filter(function (k) { if (u[k]) return false; u[k] = 1; return true; }).slice(-600);
        wr(seenKey(c), seen); S.badgeFines = 0; dots();
    }
    function loadReviews() {
        var sb = db(), c = cab(); if (!sb || !c) return Promise.resolve();
        var key = 'r' + c; if (inflight[key]) return inflight[key];
        var rq = Promise.resolve(sb.from('review_reply_log').select('feedback_id,rating,review_text,reply_text,status,sent_to_wb,buyer_name,product_name,review_created_at,created_at').eq('cabinet_id', c).order('created_at', { ascending: false }).limit(30)).then(function (r) { return r.error ? null : (r.data || []); }).catch(function () { return null; });
        var qq = Promise.resolve(sb.from('wb_restock_questions').select('question_id,question_text,wb_answer,status,product,article,created_at').eq('cabinet_id', c).order('created_at', { ascending: false }).limit(30)).then(function (r) { return r.error ? null : (r.data || []); }).catch(function () { return null; });
        inflight[key] = Promise.all([rq, qq]).then(function (a) {
            inflight[key] = null;
            if (cab() !== c) return;
            if (a[0]) S.rev = a[0]; if (a[1]) S.que = a[1]; S.loaded.r = true; S.errR = !a[0] || !a[1];
            if (S.rev || S.que) wr('nr_pp_r_' + c, { rev: S.rev, que: S.que, t: Date.now() });
            badgeRev(); paint();
        }, function () { inflight[key] = null; });
        return inflight[key];
    }
    function badgeRev() {
        var cut = addDays(today(), -DAYS);
        var nr = (S.rev || []).filter(function (r) { return !(r.sent_to_wb || r.status === 'published') && String(r.created_at || '').slice(0, 10) >= cut; }).length;
        var nq = (S.que || []).filter(function (r) { return r.status !== 'answered' && String(r.created_at || '').slice(0, 10) >= cut; }).length;
        S.badgeRev = nr + nq;
    }
    function fromCache() {
        var c = cab(); S.items = null; S.rev = null; S.que = null; S.newSet = {}; S.badgeFines = 0; S.badgeRev = 0;
        if (!c) return;
        var f = rd('nr_pp_f_' + c); if (f && f.items) { S.items = f.items; markNew(c, f.items); }
        var r = rd('nr_pp_r_' + c); if (r) { S.rev = r.rev; S.que = r.que; badgeRev(); }
    }
    function refresh() { S.mp = mpNow(); fromCache(); paint(); loadFines(); loadReviews(); }

    // ===== События =====
    function activeTab() { var a = doc.querySelector('.tab-content.active'); return a ? a.id : ''; }
    function onShow() {
        var id = activeTab();
        S.open = id === 'tab-phone-fines' || id === 'tab-phone-reviews';
        if (id === 'tab-phone-fines') { S.mp = mpNow(); paint(); loadFines().then(function () { if (activeTab() === 'tab-phone-fines') markSeenSoon(); }); if (S.items) markSeenSoon(); }
        if (id === 'tab-phone-reviews') { S.mp = mpNow(); paint(); loadReviews(); }
        if (!S.open) { S.newSet = {}; }
    }
    var seenT = 0;
    function markSeenSoon() { clearTimeout(seenT); seenT = setTimeout(function () { if (activeTab() === 'tab-phone-fines') markSeen(); }, 1500); }
    function init() {
        if (!doc.getElementById('pp-fines') && !doc.getElementById('nr-tiles')) return;
        doc.addEventListener('click', function (e) {
            var a = e.target.closest && e.target.closest('[data-pp]'); if (!a) return;
            var p = a.getAttribute('data-pp').split(':');
            if (p[0] === 'ftab') { S.ftab = p[1]; paint(); } else if (p[0] === 'rtab') { S.rtab = p[1]; paint(); }
        });
        doc.addEventListener('nr-mp-change', function () { S.mp = mpNow(); paint(); });
        doc.addEventListener('cabinet-changed', function () { setTimeout(refresh, 0); });
        // Какая вкладка открыта, узнаём по классу active: следим за ним
        try { new MutationObserver(function () { var o = S.open; var id = activeTab(); var now = id === 'tab-phone-fines' || id === 'tab-phone-reviews'; if (now !== o || (now && S.__id !== id)) { S.__id = id; onShow(); } }).observe(doc.querySelector('.main-content') || doc.body, { attributes: true, attributeFilter: ['class'], subtree: true }); } catch (e) { /* без слежения */ }
        var go = function () { if (cab()) refresh(); else setTimeout(go, 800); };
        go();
        setInterval(function () { if (!doc.hidden && cab()) { loadFines(); loadReviews(); } }, 5 * 60 * 1000);
    }
    var api = { build: build, pick: pick, byDay: byDay, newKeys: newKeys, initialSeen: initialSeen, wbItem: wbItem, ozItem: ozItem, fmt: fmt, addDays: addDays };
    root.NrPhonePages = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
