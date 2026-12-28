/* Страницы «Логистика – Штрафы» и «Инструменты – Отзывы», ПК и телефон (вид от 24 декабря 2026), и красные значки на кнопках дашборда.
   «Штрафы»: слева сумма с графиком по дням, причины и артикулы, справа дни; вкладки «Штрафы» и «Прочие удержания», период 14 / 30 / 90 дней, площадка общим переключателем NrMp.
   Новое = штраф, которого человек ещё не видел (ключи показанных хранятся на устройстве, nr_seen_fines_<кабинет>); красная точка на кнопке.
   «Отзывы»: слева оценка и фильтры, справа отзывы с ответом автоответчика; вопросы покупателей; команда отвечает прямо отсюда (WB; у Ozon отзывов в базе пока нет).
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
        var base = { mp: 'wb', day: String(r.rr_dt || '').slice(0, 10), sub: sub, nm: r.nm_id || 0 };
        if (op === 'Штраф') return Object.assign(base, { kind: 'fine', title: r.bonus_type_name || 'Штраф', amt: num(r.penalty), key: 'wb:' + r.rrd_id });
        if (op === 'Удержание') return Object.assign(base, { kind: 'other', title: r.bonus_type_name || 'Удержание', amt: num(r.deduction), key: 'wb:' + r.rrd_id });
        if (op === 'Хранение') return Object.assign(base, { kind: 'other', title: 'Платное хранение', sub: '', nm: 0, amt: num(r.storage_fee), key: 'wb:st' });
        if (op === 'Услуга по обработке Товара') return Object.assign(base, { kind: 'other', title: 'Приёмка товара', sub: '', nm: 0, amt: num(r.acceptance), key: 'wb:acc' });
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

    // Причины и артикулы: на что уходит больше всего (площадки не складываем, валюты разные)
    function topBy(list, f) {
        var m = {};
        list.forEach(function (i) { var t = f(i); if (!t) return; var k = i.mp + '|' + t; (m[k] = m[k] || { mp: i.mp, t: t, amt: 0, n: 0 }); m[k].amt += i.amt; m[k].n++; });
        return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.amt - a.amt; });
    }
    // Отзывы: средняя оценка, сколько каждой звезды и сколько ответов в каждом состоянии
    function revState(r) { return r.sent_to_wb || r.status === 'published' ? 'sent' : r.reply_text ? 'wait' : 'none'; }
    function revStats(list) {
        var s = { n: 0, sum: 0, star: [0, 0, 0, 0, 0, 0], sent: 0, wait: 0, none: 0 };
        (list || []).forEach(function (r) { var v = Math.max(0, Math.min(5, Math.round(num(r.rating)))); if (v) { s.n++; s.sum += v; s.star[v]++; } s[revState(r)]++; });
        s.avg = s.n ? s.sum / s.n : 0;
        return s;
    }

    // ===== Состояние =====
    var S = { cab: '', mp: 'wb', rtab: 'rev', ftab: 'fine', days: DAYS, st: '', star: 0, more: 30, edit: '', items: null, rev: null, que: null, art: {}, live: {}, done: {}, newSet: {} };
    var MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    function mpNow() { try { return (root.NrMp && root.NrMp.get()) || 'wb'; } catch (e) { return 'wb'; } }
    function staff() { try { return typeof isStaff !== 'undefined' && !!isStaff; } catch (e) { return false; } } // eslint-disable-line no-undef
    function viewer() { return !!(root.NrViewer && root.NrViewer.on); }
    function cur(mp) { return mp === 'oz' ? '₽' : 'с'; }
    function dlong(iso) { var d = new Date(iso + 'T00:00:00Z'); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; }
    function dwd(iso) { return WD[new Date(iso + 'T00:00:00Z').getUTCDay()]; }
    function sk(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px"></i>'; }
    function seg(items, cls) { return '<div class="pp-seg' + (cls ? ' ' + cls : '') + '" role="tablist">' + items.map(function (x) { return '<button type="button" role="tab" data-pp="' + x[0] + '" aria-selected="' + !!x[2] + '" class="' + (x[2] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
    function pic(nm) { var u = S.art[nm]; return '<i class="pp-ph">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy">' : '') + '</i>'; }

    // ===== «Штрафы» =====
    function chart(list, from, to) {
        var map = {}, max = 1, n = 0;
        list.forEach(function (i) { var o = map[i.day] = map[i.day] || { wb: 0, oz: 0 }; o[i.mp] += i.amt; });
        Object.keys(map).forEach(function (d) { max = Math.max(max, map[d].wb + map[d].oz); });
        var h = '';
        for (var d = from; d <= to; d = addDays(d, 1)) {
            var o = map[d] || { wb: 0, oz: 0 }, t = [o.wb ? '−' + fmt(o.wb) + ' с' : '', o.oz ? '−' + fmt(o.oz) + ' ₽' : ''].filter(Boolean).join(', '); n++;
            h += '<span title="' + dlong(d) + (t ? ': ' + t : '') + '">' + (o.oz ? '<i class="oz" style="height:' + Math.max(4, o.oz / max * 100).toFixed(1) + '%"></i>' : '') + (o.wb ? '<i class="wb" style="height:' + Math.max(4, o.wb / max * 100).toFixed(1) + '%"></i>' : '') + '</span>';
        }
        return '<div class="pp-ch" style="--n:' + n + '" aria-hidden="true">' + h + '</div><div class="pp-cx"><span>' + dlong(from) + '</span><span>' + dlong(to) + '</span></div>';
    }
    function sums(list) { var w = 0, o = 0; list.forEach(function (i) { if (i.mp === 'oz') o += i.amt; else w += i.amt; }); return { wb: w, oz: o }; }
    function money(list) { var s = sums(list); return [s.wb ? '−' + fmt(s.wb) + ' с' : '', s.oz ? '−' + fmt(s.oz) + ' ₽' : ''].filter(Boolean).join(' · '); }
    function topCard(title, rows, photo) {
        if (!rows.length) return '';
        var max = { wb: 1, oz: 1 }; rows.forEach(function (r) { max[r.mp] = Math.max(max[r.mp], r.amt); });
        return '<section class="pp-card"><h3>' + title + '</h3>' + rows.slice(0, 5).map(function (r) {
            return '<div class="pp-top5">' + (photo ? pic(r.nm) : '') + '<span class="t">' + esc(r.t) + '</span><b>−' + fmt(r.amt) + ' ' + cur(r.mp) + '</b><u><i class="' + r.mp + '" style="width:' + Math.max(2, r.amt / max[r.mp] * 100).toFixed(1) + '%"></i></u></div>';
        }).join('') + '</section>';
    }
    function finesHtml() {
        var fine = S.ftab === 'fine', items = S.items;
        var bar = '<div class="pp-bar">' + seg([['ftab:fine', 'Штрафы' + (!fine && Object.keys(S.newSet).length ? '<em class="pp-dt"></em>' : ''), fine], ['ftab:other', 'Удержания', !fine]]) +
            seg([14, 30, 90].map(function (n) { return ['days:' + n, n + ' дней', S.days === n]; }), 'pp-seg-s') + '</div>';
        if (!items && S.errF) return bar + root.NrUi.failHtml('fines', loadFines);
        if (!items) return bar + '<div class="pp-grid" aria-busy="true"><aside><div class="pp-hero"><h3>За ' + S.days + ' дней</h3><div class="pp-big">' + sk('160px', 30) + '</div><p class="pp-sub">' + sk('120px', 12) + '</p><div class="pp-ch"></div><div class="pp-cx"></div></div></aside><div class="pp-main">' +
            [0, 1, 2, 3].map(function () { return '<section class="pp-day"><header>' + sk('80px', 13) + '</header><div class="pp-it pp-sk">' + sk('60%', 13) + sk('60px', 13) + '</div></section>'; }).join('') + '</div></div>';
        var to = today(), from = addDays(to, -(S.days - 1));
        var list = pick(items, S.mp, S.ftab).filter(function (i) { return i.day >= from; }), days = byDay(list, from, to), s = sums(list);
        var nNew = fine ? list.filter(function (i) { return S.newSet[i.key]; }).length : 0;
        var big = [s.wb || !s.oz ? '<div>' + (s.wb ? '−' + fmt(s.wb) : '0') + '<small> ' + (S.mp === 'ozon' ? '₽' : 'с') + '</small></div>' : '', s.oz ? '<div>−' + fmt(s.oz) + '<small> ₽</small></div>' : ''].join('');
        var h = bar + '<div class="pp-grid"><aside><div class="pp-hero"><h3>За ' + S.days + ' дней</h3><div class="pp-big' + (s.wb && s.oz ? ' pp-two' : '') + '">' + big + '</div>' +
            '<p class="pp-sub">' + (list.length ? plural(list.length, fine ? ['штраф', 'штрафа', 'штрафов'] : ['списание', 'списания', 'списаний']) : (fine ? 'Штрафов не было' : 'Списаний не было')) + (nNew ? '<b class="pp-new-n">' + nNew + ' новых</b>' : '') + '</p>' + chart(list, from, to) + '</div>' +
            topCard(fine ? 'За что штрафуют' : 'На что списывают', topBy(list, function (i) { return i.title; })) +
            topCard('Артикулы', topBy(list, function (i) { return i.sub.indexOf('арт. ') === 0 ? i.sub.slice(5) : ''; }).map(function (r) { var it = list.filter(function (i) { return i.sub === 'арт. ' + r.t; })[0]; r.nm = it && it.nm; return r; }), true) + '</aside><div class="pp-main">';
        var gap = [];
        function flush() { if (!gap.length) return; var a = gap[0], b = gap[gap.length - 1]; h += '<p class="pp-gap">' + (a === b ? dlong(a) : dlong(b) + ' – ' + dlong(a)) + ': ' + (fine ? 'без штрафов' : 'списаний нет') + '</p>'; gap = []; }
        days.forEach(function (d) {
            if (!d.items.length) { gap.push(d.day); return; }
            flush();
            h += '<section class="pp-day"><header><span>' + dlong(d.day) + '<small>' + (d.day === to ? 'сегодня' : dwd(d.day)) + '</small></span><b>' + money(d.items) + '</b></header>';
            d.items.forEach(function (i) {
                var nw = fine && S.newSet[i.key];
                h += '<div class="pp-it' + (nw ? ' pp-new' : '') + '">' + (i.nm || i.sub.indexOf('арт. ') === 0 ? pic(i.nm) : '<i class="pp-mp ' + i.mp + '"></i>') + '<div class="pp-tx"><div class="pp-t">' + esc(i.title) + (nw ? '<em class="pp-tag">новое</em>' : '') + '</div>' + (i.sub ? '<div class="pp-s">' + esc(i.sub.replace(/^арт\. /, '')) + '</div>' : '') + '</div><div class="pp-a">−' + fmt(i.amt) + ' ' + cur(i.mp) + '</div></div>';
            });
            h += '</section>';
        });
        flush();
        return h + '</div></div>';
    }
    function plural(n, w) { var a = n % 100, b = n % 10; return n + ' ' + (a > 10 && a < 20 ? w[2] : b === 1 ? w[0] : b > 1 && b < 5 ? w[1] : w[2]); }

    // ===== «Отзывы» =====
    function stars(n) { n = Math.max(0, Math.min(5, Math.round(num(n)))); return '<span class="pp-st" role="img" aria-label="Оценка ' + n + ' из 5">' + '★'.repeat(n) + '<i>' + '★'.repeat(5 - n) + '</i></span>'; }
    var STN = { sent: 'Ответ отправлен', wait: 'Ждёт проверки в Telegram', none: 'Без ответа' };
    // Ответ с сайта прямо на WB (только команда): id отзыва или вопроса, поле открывается на месте
    function replyBox(id, txt, st) {
        var may = staff() && !viewer() && st !== 'sent';
        if (S.edit === id) return '<form class="pp-form" data-id="' + esc(id) + '"><textarea class="ui-input" rows="3" maxlength="5000" placeholder="Ответ покупателю" aria-label="Ответ покупателю">' + esc(S.draft != null ? S.draft : txt || '') + '</textarea><div><button type="submit" class="pp-btn on">Отправить на ' + (isOz(id) ? 'Ozon' : 'WB') + '</button><button type="button" class="pp-btn" data-pp="edit:">Отмена</button></div></form>';
        return '<div class="pp-rep pp-' + st + '"><small>' + STN[st] + '</small>' + (txt ? '<p>' + esc(txt) + '</p>' : '') + (may ? '<button type="button" class="pp-btn" data-pp="edit:' + esc(id) + '">' + (txt ? 'Изменить и отправить' : 'Ответить') + '</button>' : '') + '</div>';
    }
    /** Отзыв Ozon: в журнале у него id с приставкой «oz:» (функция ozon-reviews). */
    function isOz(id) { return String(id).indexOf('oz:') === 0; }
    // Журнал ответов плюс то, что на WB ещё без ответа (видит команда), плюс то, на что ответили с сайта только что
    function merged(kind) {
        var log = (kind === 'rev' ? S.rev : S.que) || [], seen = {}, idk = kind === 'rev' ? 'feedback_id' : 'question_id';
        var out = log.map(function (r) { seen[r[idk]] = 1; return r; });
        out = (S.live[kind] || []).concat(kind === 'rev' ? S.live.oz || [] : []).filter(function (r) { return !seen[r[idk]]; }).concat(out);
        out.forEach(function (r) { var t = S.done[r[idk]]; if (!t) return; if (kind === 'rev') { r.reply_text = t; r.sent_to_wb = true; } else { r.wb_answer = t; r.status = 'answered'; } });
        if (S.mp !== 'all') out = out.filter(function (r) { return isOz(r[idk]) === (S.mp === 'ozon'); });
        return out.sort(function (a, b) { return dateOf(b) < dateOf(a) ? -1 : 1; });
    }
    function dateOf(r) { return String(r.review_created_at || r.created_at || ''); }
    function reviewsHtml() {
        var rv = S.rtab === 'rev', oz = S.mp === 'ozon', rev = S.rev && merged('rev'), que = S.que && merged('que');
        function cnt(l) { return l && !(oz && l === que) ? '<em>' + l.length + '</em>' : ''; }
        var h = '<div class="pp-bar">' + seg([['rtab:rev', 'Отзывы' + cnt(rev), rv], ['rtab:que', 'Вопросы' + cnt(que), !rv]]) + (staff() ? '<button type="button" class="pp-auto" onclick="showTab(\'agents\')">Автоответчик</button>' : '') + '</div>';
        if (oz && !rv) return h + '<div class="pp-empty"><b>Вопросы Ozon на сайт не приходят</b><span>Переключите площадку на Wildberries, чтобы увидеть вопросы.</span></div>';
        var list = rv ? rev : que;
        if (!list && S.errR) return h + root.NrUi.failHtml('reviews', loadReviews);
        if (!list) return h + '<div class="pp-grid" aria-busy="true"><aside><div class="pp-hero"><h3>' + (rv ? 'Средняя оценка' : 'Вопросы') + '</h3><div class="pp-big">' + sk('90px', 34) + '</div></div></aside><div class="pp-main pp-cols">' +
            [0, 1, 2, 3].map(function () { return '<article class="pp-rv pp-sk">' + sk('50%', 13) + sk('100%', 12) + sk('80%', 12) + sk('100%', 44) + '</article>'; }).join('') + '</div></div>';
        var stOf = rv ? revState : function (r) { return r.status === 'answered' ? 'sent' : 'none'; };
        var c = { sent: 0, wait: 0, none: 0 }; list.forEach(function (r) { c[stOf(r)]++; });
        var show = list.filter(function (r) { return (!S.st || stOf(r) === S.st) && (!rv || !S.star || Math.round(num(r.rating)) === S.star); });
        function f(k, t, n) { return '<button type="button" data-pp="st:' + k + '" class="' + (S.st === k ? 'on' : '') + '" aria-pressed="' + (S.st === k) + '"><span>' + t + '</span><b' + (k === 'none' && n ? ' class="bad"' : '') + '>' + n + '</b></button>'; }
        h += '<div class="pp-grid"><aside>';
        if (rv) {
            var s = revStats(list), mx = Math.max.apply(null, s.star.concat(1));
            h += '<div class="pp-hero"><h3>Средняя оценка</h3><div class="pp-big">' + (s.n ? s.avg.toFixed(2).replace('.', ',') : '—') + '</div><p class="pp-sub">' + (s.n ? 'по ' + plural(s.n, ['отзыву', 'отзывам', 'отзывам']) : 'оценок пока нет') + '</p><div class="pp-stars">' +
                [5, 4, 3, 2, 1].map(function (n) { return '<button type="button" data-pp="star:' + n + '" class="' + (S.star === n ? 'on' : S.star ? 'off' : '') + '" aria-pressed="' + (S.star === n) + '" aria-label="' + n + ' из 5: ' + s.star[n] + '"><span>' + n + ' ★</span><u><i style="width:' + (s.star[n] / mx * 100).toFixed(1) + '%"></i></u><b>' + s.star[n] + '</b></button>'; }).join('') + '</div></div>';
        }
        h += '<div class="pp-fl" role="group" aria-label="Состояние ответа">' + f('', 'Все', list.length) + f('none', 'Без ответа', c.none) + (rv ? f('wait', 'Ждут проверки', c.wait) : '') + f('sent', 'Отвечены', c.sent) + '</div></aside>';
        if (!show.length) return h + '<div class="pp-main"><div class="pp-empty"><b>' + (list.length ? 'По этому фильтру ничего нет' : (rv ? 'Отзывов пока нет' : 'Вопросов пока нет')) + '</b><span>' + (list.length ? 'Нажмите «Все», чтобы вернуть список.' : oz ? 'Здесь отзывы с текстом: на оценку без слов Ozon ответить не даёт.' : 'Новые появятся здесь сами.') + '</span></div></div></div>';
        h += '<div class="pp-main pp-cols">' + show.slice(0, S.more).map(function (r) {
            var id = rv ? r.feedback_id : r.question_id, name = rv ? r.product_name : (r.product || r.article);
            return '<article class="pp-rv' + (rv && num(r.rating) && num(r.rating) < 4 ? ' low' : '') + '"><header>' + pic(r.nm_id) + '<div>' + (rv ? stars(r.rating) : '') + '<span class="pp-who">' + esc(name || 'Товар') + '</span></div><time>' + dlong(dateOf(r).slice(0, 10)) + '</time></header>' +
                '<p class="pp-txt' + (rv && !r.review_text ? ' mut' : '') + '">' + esc(rv ? r.review_text || 'Оценка без текста' : r.question_text || '') + '</p>' + (rv && r.buyer_name ? '<span class="pp-by">' + esc(r.buyer_name) + '</span>' : '') + replyBox(id, rv ? r.reply_text : r.wb_answer, stOf(r)) + '</article>';
        }).join('') + (show.length > S.more ? '<button type="button" class="pp-btn pp-more" data-pp="more:">Показать ещё</button>' : '') + '</div></div>';
        return h;
    }

    function paint() {
        var f = doc.getElementById('pp-fines'), r = doc.getElementById('pp-reviews');
        if (f) { var hf = finesHtml(); if (f.__h !== hf) { f.innerHTML = hf; f.__h = hf; } }
        if (r) {
            var ta = r.querySelector('.pp-form textarea'); if (ta) S.draft = ta.value;   // пришли свежие данные, а человек пишет ответ: текст и курсор остаются
            var foc = ta && doc.activeElement === ta ? ta.selectionStart : -1, hr = reviewsHtml();
            if (r.__h !== hr) { r.innerHTML = hr; r.__h = hr; if (foc >= 0) { ta = r.querySelector('.pp-form textarea'); if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(foc, foc); } } }
        }
        dots();
    }

    // ===== Красные значки на кнопках дашборда и переключателях =====
    function dots() {
        [['phone-fines', S.badgeFines || 0], ['phone-reviews', S.badgeRev || 0]].forEach(function (x) {
            doc.querySelectorAll('#nr-tiles [data-nmd="go:' + x[0] + '"], #nr-qb [data-go="' + x[0] + '"], .nrp-b[data-badge="' + x[0] + '"]').forEach(function (tile) {
                var e = tile.querySelector('em.pp-badge');
                if (!x[1]) { if (e) e.remove(); return; }
                if (!e) { e = doc.createElement('em'); e.className = 'pp-badge'; tile.appendChild(e); }
                var t = x[1] > 9 ? '9+' : String(x[1]); if (e.textContent !== t) e.textContent = t;
            });
        });
    }

    // ===== Данные =====
    function db() { try { var c = typeof supabase !== 'undefined' ? supabase : null; return c && typeof c.from === 'function' ? c : null; } catch (e) { return null; } } // eslint-disable-line no-undef
    function cab() { try { return (typeof currentCabinetId !== 'undefined' ? currentCabinetId : '') || localStorage.getItem('selected_cabinet_id') || ''; } catch (e) { return ''; } } // eslint-disable-line no-undef
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }
    function seenKey(c) { return 'nr_seen_fines_' + c; }
    function rowsOf(q) { return Promise.resolve(q).then(function (r) { return r.error ? null : (r.data || []); }).catch(function () { return null; }); }
    var inflight = {};

    // Фото товаров: один раз на кабинет, дальше из памяти устройства
    function loadArt() {
        var sb = db(), c = cab(); if (!sb || !c || inflight['a' + c]) return;
        inflight['a' + c] = Promise.all([rowsOf(sb.from('rnp_articles').select('nm_id,photo_url').eq('cabinet_id', c).limit(1000)), rowsOf(sb.from('ozon_products').select('sku,image_url').eq('cabinet_id', c).limit(1000)).catch(function () { return null; })]).then(function (z) {
            var a = z[0]; if (!a || cab() !== c) return;
            var m = {}; (z[1] || []).forEach(function (x) { if (x.sku && x.image_url) m[x.sku] = x.image_url; }); a.forEach(function (x) { if (x.photo_url) m[x.nm_id] = String(x.photo_url).replace('/images/big/', '/images/c246x328/'); });
            S.art = m; wr('nr_pp_a_' + c, m); paint();
        });
    }
    function loadFines() {
        var sb = db(), c = cab(), n = S.days; if (!sb || !c) return Promise.resolve();
        var key = 'f' + c + n; if (inflight[key]) return inflight[key];
        var to = today(), from = addDays(to, -(n - 1));
        var wbQ = root.NrSnap.all(function () { return sb.from('raw_finance_report').select('rrd_id,rr_dt,supplier_oper_name,bonus_type_name,penalty,deduction,storage_fee,acceptance,nm_id,sa_name').eq('cabinet_id', c).gte('rr_dt', from).lte('rr_dt', to).in('supplier_oper_name', ['Штраф', 'Удержание', 'Хранение', 'Услуга по обработке Товара']); }, ['rrd_id']).then(function (r) { return r && r.error ? null : Array.isArray(r) ? r : (r && r.data) || []; }).catch(function () { return null; });
        var ozQ = rowsOf(sb.from('ozon_operations_daily').select('d,op_type,op_name,amount,cnt').eq('cabinet_id', c).gte('d', from).lte('d', to).limit(5000));
        inflight[key] = Promise.all([wbQ, ozQ]).then(function (a) {
            inflight[key] = null;
            if (cab() !== c) return;
            // Хоть один запрос не дошёл (сеть, база): оставляем то, что уже на экране, а не рисуем «штрафов нет» и не затираем кэш
            var bad = a[0] === null || a[1] === null; S.errF = bad && !S.items;
            if (bad) return S.errF ? paint() : undefined;
            var items = build(a[0], a[1]);
            wr('nr_pp_f_' + c + (n === DAYS ? '' : '_' + n), { items: items, t: Date.now() });
            if (n === DAYS) markNew(c, items);
            if (n === S.days) { S.items = items; paint(); }
        }, function () { inflight[key] = null; });
        return inflight[key];
    }
    function setDays(n) {
        S.days = n; S.errF = false;
        var c = rd('nr_pp_f_' + cab() + (n === DAYS ? '' : '_' + n)); S.items = c && c.items ? c.items : null;
        paint(); loadFines();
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
        var rq = rowsOf(sb.from('review_reply_log').select('feedback_id,nm_id,rating,review_text,reply_text,status,sent_to_wb,buyer_name,product_name,review_created_at,created_at').eq('cabinet_id', c).order('created_at', { ascending: false }).limit(200));
        var qq = rowsOf(sb.from('wb_restock_questions').select('question_id,nm_id,question_text,wb_answer,status,product,article,created_at').eq('cabinet_id', c).order('created_at', { ascending: false }).limit(200));
        inflight[key] = Promise.all([rq, qq]).then(function (a) {
            inflight[key] = null;
            if (cab() !== c) return;
            if (a[0]) S.rev = a[0]; if (a[1]) S.que = a[1]; S.errR = !a[0] || !a[1];
            if (S.rev || S.que) wr('nr_pp_r_' + c, { rev: (S.rev || []).slice(0, 60), que: (S.que || []).slice(0, 60), t: Date.now() });
            badgeRev(); paint(); try { doc.dispatchEvent(new CustomEvent('nr-reviews')); } catch (e) { /* старый браузер */ }
        }, function () { inflight[key] = null; });
        return inflight[key];
    }
    // Запрос к WB через наш сервер без всплывающих ошибок: список без ответа это дополнение к журналу
    function wb(action, params) {
        var sb = db(), c = cab(); if (!sb || !c || typeof WB_PROXY_URL === 'undefined') return Promise.resolve(null); // eslint-disable-line no-undef
        return sb.auth.getSession().then(function (s) {
            var t = s && s.data && s.data.session && s.data.session.access_token; if (!t) return null;
            return fetch(WB_PROXY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ cabinet_id: c, action: action, params: params }) }).then(function (r) { return r.ok ? r.json().catch(function () { return {}; }) : null; }); // eslint-disable-line no-undef
        }).catch(function () { return null; });
    }
    var liveT = 0;
    function loadLive() {
        var c = cab(); if (!staff() || viewer() || !c || (S.liveCab === c && Date.now() - liveT < 120000)) return;
        S.liveCab = c; liveT = Date.now();
        function put(kind, l) { if (!l || cab() !== c) return; S.live[kind] = l; paint(); }
        wb('feedbacks_list', { isAnswered: false, take: 50 }).then(function (d) {
            var l = d && ((d.data && d.data.feedbacks) || d.feedbacks);
            put('rev', l && l.map(function (f) { var p = f.productDetails || {}; return { feedback_id: f.id, nm_id: p.nmId || f.nmId, rating: f.productValuation, review_text: f.text || [f.pros, f.cons].filter(Boolean).join('. '), buyer_name: f.userName, product_name: p.supplierArticle || p.productName, status: 'none', created_at: f.createdDate }; }));
        });
        ozon('list').then(function (d) {
            put('oz', d && d.reviews.map(function (r) { return { feedback_id: 'oz:' + r.id, nm_id: r.sku, rating: r.rating, review_text: r.text, product_name: r.product_name, status: 'none', created_at: r.published_at }; }));
        });
        wb('questions_list', { isAnswered: false, take: 50 }).then(function (d) {
            var l = d && ((d.data && d.data.questions) || d.questions);
            put('que', l && l.map(function (q) { var p = q.productDetails || {}; return { question_id: q.id, nm_id: p.nmId, question_text: q.text, product: p.supplierArticle || p.productName, status: 'new', created_at: q.createdDate }; }));
        });
    }
    /** Отзывы Ozon идут через функцию ozon-reviews: список без ответа и отправка ответа. */
    function ozon(action, p) {
        var sb = db(), c = cab(); if (!sb || !c || !(root.NrMp && root.NrMp.avail && root.NrMp.avail().ozon)) return Promise.resolve(null);
        return Promise.resolve(sb.functions.invoke('ozon-reviews', { body: Object.assign({ action: action, cabinet_id: c }, p) })).then(function (r) { return r && !r.error && r.data && r.data.ok ? r.data : null; }, function () { return null; });
    }
    function send(id, text) {
        var rv = S.rtab === 'rev', c = cab();
        S.done[id] = text; S.edit = ''; S.draft = null; paint();   // сразу показываем отправленным, WB отвечает в фоне
        (isOz(id) ? ozon('answer', { id: id.slice(3), text: text }) : wb(rv ? 'feedbacks_answer' : 'questions_answer', { id: id, text: text })).then(function (d) {
            if (d && !d.error && d.ok !== false) { wr('nr_pp_d_' + c, S.done); return; }
            delete S.done[id];
            [].concat(S.rev || [], S.live.rev || [], S.live.oz || []).forEach(function (r) { if (r.feedback_id === id) { r.sent_to_wb = false; r.reply_text = null; } });
            [].concat(S.que || [], S.live.que || []).forEach(function (r) { if (r.question_id === id) { r.status = 'new'; r.wb_answer = null; } });
            S.edit = id; S.draft = text; paint();
            root.NrUi.toast('error', 'Ответ не отправлен', (isOz(id) ? 'Ozon' : 'WB') + ' его не принял. Текст сохранён, попробуйте ещё раз.');
        });
    }
    function badgeRev() {
        var cut = addDays(today(), -DAYS);
        var nr = (S.rev || []).filter(function (r) { return !(r.sent_to_wb || r.status === 'published') && String(r.created_at || '').slice(0, 10) >= cut; }).length;
        var nq = (S.que || []).filter(function (r) { return r.status !== 'answered' && String(r.created_at || '').slice(0, 10) >= cut; }).length;
        S.badgeRev = nr + nq;
    }
    function fromCache() {
        var c = cab(); S.items = null; S.rev = null; S.que = null; S.newSet = {}; S.badgeFines = 0; S.badgeRev = 0; S.live = {}; S.liveCab = ''; S.edit = ''; S.draft = null; S.st = ''; S.star = 0; S.days = DAYS;
        S.art = (c && rd('nr_pp_a_' + c)) || {}; S.done = (c && rd('nr_pp_d_' + c)) || {};
        if (!c) return;
        var f = rd('nr_pp_f_' + c); if (f && f.items) { S.items = f.items; markNew(c, f.items); }
        var r = rd('nr_pp_r_' + c); if (r) { S.rev = r.rev; S.que = r.que; badgeRev(); }
    }
    function refresh() { S.mp = mpNow(); fromCache(); paint(); loadFines(); loadReviews(); if (S.open) { loadArt(); if (activeTab() === 'tab-phone-reviews') loadLive(); } }

    // ===== События =====
    function activeTab() { var a = doc.querySelector('.tab-content.active'); return a ? a.id : ''; }
    function onShow() {
        var id = activeTab();
        S.open = id === 'tab-phone-fines' || id === 'tab-phone-reviews';
        if (S.open) loadArt();
        if (id === 'tab-phone-fines') { S.mp = mpNow(); paint(); loadFines().then(function () { if (activeTab() === 'tab-phone-fines') markSeenSoon(); }); if (S.items) markSeenSoon(); }
        if (id === 'tab-phone-reviews') { S.mp = mpNow(); paint(); loadReviews(); loadLive(); }
        if (!S.open) { S.newSet = {}; }
    }
    var seenT = 0;
    function markSeenSoon() { clearTimeout(seenT); seenT = setTimeout(function () { if (activeTab() === 'tab-phone-fines') markSeen(); }, 1500); }
    function init() {
        if (!doc.getElementById('pp-fines') && !doc.getElementById('nr-tiles')) return;
        doc.addEventListener('click', function (e) {
            var a = e.target.closest && e.target.closest('[data-pp]'); if (!a) return;
            var i = a.getAttribute('data-pp').indexOf(':'), k = a.getAttribute('data-pp').slice(0, i), v = a.getAttribute('data-pp').slice(i + 1);
            if (k === 'days') { setDays(Number(v)); return; }
            if (k === 'ftab') S.ftab = v;
            else if (k === 'rtab') { S.rtab = v; S.st = ''; S.star = 0; S.more = 30; S.edit = ''; }
            else if (k === 'st') { S.st = v; S.star = 0; S.more = 30; }
            else if (k === 'star') { S.star = S.star === Number(v) ? 0 : Number(v); S.more = 30; }
            else if (k === 'more') S.more += 30;
            else if (k === 'edit') { var t = doc.querySelector('#pp-reviews .pp-form textarea'); if (t) t.remove(); S.edit = v; S.draft = null; }
            paint();
            if (k === 'edit' && v) { var n = doc.querySelector('#pp-reviews .pp-form textarea'); if (n) { n.focus({ preventScroll: true }); n.setSelectionRange(n.value.length, n.value.length); } }
        });
        doc.addEventListener('submit', function (e) {
            var f = e.target.closest && e.target.closest('.pp-form'); if (!f) return;
            e.preventDefault();
            var t = f.querySelector('textarea'), x = t.value.trim(); if (!x) { t.focus(); return; }
            t.remove(); send(f.getAttribute('data-id'), x);
        });
        doc.addEventListener('nr-mp-change', function () { S.mp = mpNow(); paint(); });
        doc.addEventListener('cabinet-changed', function () { setTimeout(refresh, 0); });
        // Какая вкладка открыта, узнаём по классу active: следим за ним
        try { new MutationObserver(function () { var o = S.open; var id = activeTab(); var now = id === 'tab-phone-fines' || id === 'tab-phone-reviews'; if (now !== o || (now && S.__id !== id)) { S.__id = id; onShow(); } }).observe(doc.querySelector('.main-content') || doc.body, { attributes: true, attributeFilter: ['class'], subtree: true }); } catch (e) { /* без слежения */ }
        var go = function () { if (cab()) { refresh(); onShow(); } else setTimeout(go, 800); };
        fromCache(); paint(); go();
        setInterval(function () { if (!doc.hidden && cab()) { loadFines(); loadReviews(); } }, 5 * 60 * 1000);
    }
    var api = { filter: function (k) { S.rtab = 'rev'; S.st = k; S.star = 0; S.more = 30; paint(); }, build: build, pick: pick, byDay: byDay, newKeys: newKeys, initialSeen: initialSeen, wbItem: wbItem, ozItem: ozItem, fmt: fmt, addDays: addDays, topBy: topBy, revStats: revStats, revState: revState, plural: plural,
        // «Агенты»: цифры автоответчика из того же журнала
        stats: function () { return S.rev ? revStats(S.rev) : null; } };
    root.NrPhonePages = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
