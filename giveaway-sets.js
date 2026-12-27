/**
 * Раздел «Продвижение → Раздачи»: раздачи как карточки (владелец, 30 ноября 2026, макет «Раздачи в спейсе»).
 * Раздача = набор артикулов кабинета с тремя листами: «График раздач», «Калькулятор», «Раздачи» (строки блогеров).
 * Сайт главный: данные в таблицах giveaway_sets и giveaway_set_rows, Google получает копию раз в час (следующий этап).
 * Кнопка «Готово» в графике создаёт строки в «Раздачах» ровно по цифрам графика; занятые строки не удаляются.
 * Страница при заходе сразу рисует каркас, цифры размыты, пока идут данные (правило сайта).
 */
(function (root) {
    'use strict';

    var STATUSES = ['', 'Записан', 'Условия отправлены', 'Ищет товар', 'Корзина', 'Заказ оформлен', 'Ждёт получения', 'Забрал', 'ШК получен', 'Отзыв на согласовании'];
    var KINDS = ['БЛОГЕР', 'БАРТЕРЩИК', 'КЭШБЕК', 'ОТКАЗ'];
    var YESNO = ['', 'Да', 'Нет'];
    // 26 колонок листа «Раздачи Пижам» в том же порядке (A..Z)
    var COLS = [
        { k: 'model', l: 'ТОВАР', t: 'text', w: 190 }, { k: 'kind', l: 'ВИД РАЗДАЧИ', t: 'select', o: KINDS, w: 108 }, { k: 'tg_link', l: 'Ссылка ТГ', t: 'text', w: 140 },
        { k: 'order_date', l: 'Дата заказа', t: 'text', w: 104 }, { k: 'order_price', l: 'Цена в заказе', t: 'text', w: 80 }, { k: 'size', l: 'Размер', t: 'text', w: 70 },
        { k: 'cash_paid', l: 'Кэш выплачен', t: 'select', o: YESNO, w: 84 }, { k: 'pickup_planned', l: 'Примерная дата забора', t: 'text', w: 104 }, { k: 'pickup_fact', l: 'Фактическая дата забора', t: 'text', w: 104 },
        { k: 'barcode', l: 'Разрезанный ШК', t: 'select', o: YESNO, w: 84 }, { k: 'review_date', l: 'Дата публикации отзыва', t: 'text', w: 104 }, { k: 'review_kind', l: 'Вид отзыва', t: 'text', w: 80 },
        { k: 'requisites', l: 'Реквизиты', t: 'text', w: 200 }, { k: 'integration_date', l: 'Дата интеграции', t: 'text', w: 92 }, { k: 'payout_fact', l: 'Фактическая дата выплаты', t: 'text', w: 104 },
        { k: 'review_published', l: 'Отзыв опубликован', t: 'select', o: YESNO, w: 90 }, { k: 'responsible', l: 'Ответственный', t: 'text', w: 100 }, { k: 'keyword', l: 'Ключ', t: 'text', w: 150 },
        { k: 'payout_planned', l: 'Планируемая дата выплаты', t: 'text', w: 104 }, { k: 'filters', l: 'Фильтры', t: 'text', w: 100 }, { k: 'comment', l: 'Чёрный список / комментарии', t: 'text', w: 170 },
        { k: 'reels_views', l: 'Просмотры рилс', t: 'text', w: 84 }, { k: 'reels_link', l: 'Ссылка на Reels', t: 'text', w: 130 }, { k: 'row_id', l: 'ID', t: 'text', w: 60 },
        { k: 'status', l: 'Статус', t: 'status', o: STATUSES, w: 150 }, { k: 'nick', l: 'Ник', t: 'text', w: 110 },
    ];

    // ───────── чистые функции (проверяются тестами) ─────────

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function pad(n) { return String(n).padStart(2, '0'); }
    function ruDate(d) { return pad(d.getUTCDate()) + '.' + pad(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear(); }
    function parseRu(s) {
        var m = String(s || '').trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
        return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : null;
    }
    function addDays(ru, n) { var d = parseRu(ru); return d ? ruDate(new Date(d.getTime() + n * 86400000)) : ''; }
    function todayRu(now) { var d = new Date((now || Date.now()) + 3 * 3600000); return ruDate(d); } // по Москве
    function shortDay(ru) { return String(ru || '').slice(0, 5); }
    function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; }
    function fmt(n) { return Math.round(n).toLocaleString('ru-RU'); }
    function uuid() {
        if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
    }

    /** Строка калькулятора, формулы точно как в листе «Калькулятор» (E цена без СПП, F СПП, H комиссия, J логистика, K налог, L % кэшбэка, Q количество). */
    function calcRow(c) {
        var E = num(c.price), F = num(c.spp), H = num(c.comm), J = num(c.logi), K = num(c.tax), L = num(c.cb), Q = num(c.qty);
        var G = E - (E * F), I = E * H, M = G * L, N = E - (I + J + K), O = N * Q, P = N - M, R = Q * P;
        return { G: G, I: I, M: M, N: N, O: O, P: P, Q: Q, R: R, S: M, T: M * Q };
    }

    /** Строка калькулятора по артикулу кабинета: цена и себестоимость из кабинета, комиссия 25%, СПП 12%, кэшбэк 100%. */
    function calcLineFor(a) {
        var price = num(a.price);
        return { nm_id: a.nm_id, name: a.name, cost: num(a.cost), price: price, spp: 0.12, comm: 0.25, logi: num(a.logi), tax: 0, cb: 1, qty: num(a.qty) || 10 };
    }

    /** Сколько строк в листе «Раздачи» должно быть по графику: модель|дата → число. Берём только явно заданные ячейки (в том числе нули). */
    function targetCounts(set) {
        var map = {};
        ((set && set.schedule && set.schedule.blocks) || []).forEach(function (b) {
            var model = b.name || b.model || '';
            Object.keys(b.counts || {}).forEach(function (d) {
                var key = model + '|' + d;
                map[key] = (map[key] || 0) + Math.max(0, Math.round(num(b.counts[d])));
            });
        });
        return map;
    }

    /**
     * Разница между графиком и строками. Добавляем недостающие, лишние убираем только среди свободных (без логина в «Ссылка ТГ»).
     * Занятые строки никогда не удаляются: если график просит меньше, чем занято, считаем это в blocked.
     */
    function rowsDiff(set, rows) {
        var target = targetCounts(set), out = { add: [], remove: [], blocked: [], addTotal: 0, removeTotal: 0, blockedTotal: 0 };
        var keywords = {};
        ((set && set.schedule && set.schedule.blocks) || []).forEach(function (b) { keywords[b.name || b.model || ''] = b.key || ''; });
        Object.keys(target).forEach(function (key) {
            var parts = key.split('|'), model = parts[0], date = parts[1];
            var have = (rows || []).filter(function (r) { var d = r.data || {}; return d.model === model && d.order_date === date; });
            var need = target[key];
            if (need > have.length) { out.add.push({ model: model, date: date, n: need - have.length, keyword: keywords[model] || '' }); out.addTotal += need - have.length; }
            else if (need < have.length) {
                var free = have.filter(function (r) { return !String((r.data || {}).tg_link || '').trim(); }).sort(function (a, b) { return (b.pos || 0) - (a.pos || 0); });
                var extra = have.length - need, take = Math.min(extra, free.length);
                if (take) { out.remove.push({ model: model, date: date, ids: free.slice(0, take).map(function (r) { return r.id; }) }); out.removeTotal += take; }
                if (extra > take) { out.blocked.push({ model: model, date: date, n: extra - take }); out.blockedTotal += extra - take; }
            }
        });
        return out;
    }

    /** Итоги графика по дню: сумма раздач по всем блокам. */
    function dayTotals(set, days) {
        return days.map(function (d) {
            return ((set && set.schedule && set.schedule.blocks) || []).reduce(function (s, b) { return s + Math.max(0, Math.round(num((b.counts || {})[d]))); }, 0);
        });
    }

    // ───────── состояние ─────────

    var state = { find: false, sb: null, cab: '', host: null, active: false, sets: [], cur: null, tab: 'graph', rows: [], rowsLoaded: false, arts: [], artsLoaded: false, loading: true, modal: null, day: '', q: '', winShift: 0, legacy: false, saveT: 0, toastOn: false };

    function toast(type, title, text) {
        if (root.NrUi && root.NrUi.toast) root.NrUi.toast(type, title, text || '');
    }
    function cacheKey() { return 'nr_gs_' + state.cab; }
    function viewKey() { return 'nr_gs_view_' + state.cab; }
    function rowsKey(id) { return 'nr_gs_rows_' + id; }
    function saveView() { try { if (state.cur) root.localStorage.setItem(viewKey(), JSON.stringify({ id: state.cur.id, tab: state.tab, day: state.day })); else root.localStorage.removeItem(viewKey()); } catch (e) { /* без кэша */ } }
    function readView() { try { return JSON.parse(root.localStorage.getItem(viewKey()) || 'null'); } catch (e) { return null; } }
    var rowsT = 0;
    function saveRowsCache() { root.clearTimeout(rowsT); rowsT = root.setTimeout(function () { try { if (state.cur && state.rowsLoaded) { var j = JSON.stringify(state.rows.map(function (r) { return { id: r.id, set_id: r.set_id, pos: r.pos, data: r.data }; })); if (j.length < 900000) root.localStorage.setItem(rowsKey(state.cur.id), j); } } catch (e) { /* без кэша */ } }, 400); }
    function readRowsCache(id) { try { var r = JSON.parse(root.localStorage.getItem(rowsKey(id)) || 'null'); return Array.isArray(r) ? r : null; } catch (e) { return null; } }
    function readCache() { try { var c = JSON.parse(root.localStorage.getItem(cacheKey()) || 'null'); return c && Array.isArray(c.sets) ? c : null; } catch (e) { return null; } }
    function syncLabel(s) {
        var sh = s.settings && s.settings.sheet;
        if (sh && sh.enabled) {
            if (sh.last_error) return '<i class="gs-dot" style="background:#d33"></i> Обмен с листом: ошибка, повторим сами';
            var t = sh.last_sync_at ? new Date(sh.last_sync_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
            return '<i class="gs-dot"></i> Обмен с листом раз в минуту' + (t ? ', ' + t : '');
        }
        return s.settings && s.settings.google_url ? '<i class="gs-dot"></i> Копия в Google раз в час' : 'Копия в Google не настроена';
    }
    function writeCache() { try { root.localStorage.setItem(cacheKey(), JSON.stringify({ sets: state.sets.map(function (s) { return { id: s.id, name: s.name, articles: s.articles, schedule: s.schedule, calc: s.calc, settings: s.settings, last_backup_at: s.last_backup_at }; }), legacy: state.legacy })); } catch (e) { /* без кэша */ } }

    // ───────── данные ─────────

    // Кабинет запоминаем до запроса: опоздавший ответ прежнего кабинета не попадает ни на экран, ни в память нового.
    async function loadSets() {
        var cab = state.cab, sb = state.sb, quiet = function (q) { return Promise.resolve(q).then(function (x) { return x && x.data; }).catch(function () { return null; }); };
        var side = Promise.all([
            quiet(sb.from('giveaway_sheets').select('cabinet_id').eq('cabinet_id', cab).maybeSingle()),
            quiet(sb.from('giveaways').select('id').eq('cabinet_id', cab).limit(1)),
            // Согласование дня общее с Алиной: план дня в alina_settings (dayPlan), его же согласует автоматика и кнопка (владелец, 1 декабря 2026)
            quiet(sb.from('alina_settings').select('value').eq('key', 'dayPlan').maybeSingle()),
        ]);
        var res = await sb.from('giveaway_sets').select('*').eq('cabinet_id', cab).is('deleted_at', null).order('created_at', { ascending: false });
        if (res.error) throw new Error(res.error.message || 'Не удалось загрузить раздачи');
        var d = await side;
        if (state.cab !== cab) return;
        state.sets = res.data || [];
        state.legacy = Boolean(d[0] || (d[1] && d[1].length > 0));
        state.dayPlan = (d[2] && d[2].value) || null;
        writeCache();
    }
    async function loadRows(setId) {
        var all = [], from = 0;
        for (;;) {
            var res = await state.sb.from('giveaway_set_rows').select('id,set_id,pos,data').eq('set_id', setId).is('deleted_at', null).order('pos', { ascending: true }).order('id').range(from, from + 999);
            if (res.error) throw new Error(res.error.message);
            all = all.concat(res.data || []);
            if (!res.data || res.data.length < 1000) break;
            from += 1000;
        }
        return all;
    }
    async function loadArticles() {
        if (state.artsLoaded) return;
        var cab = state.cab;
        var res = await state.sb.from('rnp_articles').select('nm_id,name,photo_url,cost_price,logistics_unit').eq('cabinet_id', cab).eq('is_active', true).order('name').range(0, 1999);
        if (state.cab !== cab || !res || res.error) return; // сменили кабинет или сбой: список возьмём при следующем открытии
        var arts = state.arts = ((res && res.data) || []).map(function (a) { return { nm_id: a.nm_id, name: a.name || String(a.nm_id), photo: a.photo_url || '', cost: num(a.cost_price), logi: num(a.logistics_unit), price: 0 }; });
        state.artsLoaded = true;
        // Цены кабинета (цена после скидки продавца, до СПП): те же данные, что в РНП → Товары
        if (typeof root.callWbProxy === 'function' && arts.length) {
            try {
                var nms = arts.slice(0, 200).map(function (a) { return Number(a.nm_id); });
                var r = await root.callWbProxy('prices_get', { nmIds: nms }, cab);
                var p = {}; ((r && r.items) || []).forEach(function (it) { if (it.discounted > 0) p[it.nmID] = Math.round(it.discounted); });
                arts.forEach(function (a) { if (p[a.nm_id]) a.price = p[a.nm_id]; });
            } catch (e) { /* цену можно ввести руками */ }
        }
    }
    function saveSet(patch, immediate) {
        var s = state.cur; if (!s) return;
        var was = {}; Object.keys(patch).forEach(function (k) { was[k] = s[k]; s[k] = patch[k]; });
        writeCache();
        // Правки за полсекунды копим вместе: раньше вторая отменяла сохранение первой
        var q = state.saveQ;
        if (q && q.id !== s.id) { root.clearTimeout(state.saveT); q.run(); q = null; }
        patch = Object.assign({}, q ? q.patch : null, patch); was = Object.assign(was, q ? q.was : null);
        // База не приняла: возвращаем прежнее, иначе на экране и в памяти устройства осталась бы правка, которой в базе нет
        var undo = function () { Object.keys(patch).forEach(function (k) { if (s[k] === patch[k]) s[k] = was[k]; }); if (state.sets.indexOf(s) >= 0) writeCache(); if (state.cur === s) paint(); };
        var run = function () { state.saveQ = null; return state.sb.from('giveaway_sets').update(patch).eq('id', s.id).then(function (r) { if (r && r.error) { undo(); toast('error', 'Раздачи', 'Не сохранилось: ' + r.error.message + '. Повторите правку.'); } }, function () { undo(); toast('error', 'Раздачи', 'Нет связи, правка не сохранилась. Повторите.'); }); };
        root.clearTimeout(state.saveT);
        if (immediate) return run();
        state.saveQ = { id: s.id, patch: patch, was: was, run: run };
        state.saveT = root.setTimeout(run, 500);
    }
    function saveRow(r, was) {
        var sent = r.data, undo = function () {
            if (r.data !== sent) return; // человек уже вписал другое, его правка сохраняется следом
            r.data = was; if (state.rows.indexOf(r) >= 0) { saveRowsCache(); paintFresh(); }
        };
        return state.sb.from('giveaway_set_rows').update({ data: r.data }).eq('id', r.id).then(function (res) { if (res && res.error) { undo(); toast('error', 'Раздачи', 'Строка не сохранилась: ' + res.error.message); } }, function () { undo(); toast('error', 'Раздачи', 'Нет связи, строка не сохранилась.'); });
    }

    // ───────── рисование ─────────

    function chipsOf(s) { return '<span class="gs-chip">Бартер</span><span class="gs-chip">' + ((s.articles || []).length) + ' ' + plural((s.articles || []).length, 'артикул', 'артикула', 'артикулов') + '</span>'; }
    function plural(n, a, b, c) { var m = n % 100, d = n % 10; return m > 10 && m < 20 ? c : d === 1 ? a : d >= 2 && d <= 4 ? b : c; }
    function skeletonCards() { return '<div class="gs-grid">' + [1, 2, 3].map(function () { return '<div class="gs-card gs-load"><div><h3>Раздача</h3><div class="gs-chips"><span class="gs-chip">Бартер</span><span class="gs-chip">0 артикулов</span></div></div><div class="gs-kv"><div><small>Сегодня занято</small><b>00 / 00</b></div><div><small>Без ответа</small><b>0</b></div></div><div class="gs-bar"><i style="width:40%"></i></div></div>'; }).join('') + '</div>'; }

    function listHtml() {
        var head = '<div class="gs-top"><div class="gs-title"><h2>Раздачи</h2></div><button type="button" class="gs-btn" data-act="new">+ Создать раздачу</button></div>';
        if (state.loading && !state.sets.length) return head + skeletonCards();
        var cards = state.sets.map(function (s) {
            var tt = todayRu();
            var occ = 0, total = 0, sheetRows = s._rowsCount;
            var target = targetCounts(s); Object.keys(target).forEach(function (k) { if (k.split('|')[1] === tt) total += target[k]; });
            var sch = ((s.schedule && s.schedule.blocks) || []).reduce(function (x, b) { return x + Object.keys(b.counts || {}).reduce(function (y, d) { return y + num(b.counts[d]); }, 0); }, 0);
            return '<div class="gs-card" role="button" tabindex="0" data-open="' + esc(s.id) + '"><div><h3>' + esc(s.name) + '</h3><div class="gs-chips">' + chipsOf(s) + '</div></div>'
                + '<div class="gs-kv"><div><small>На сегодня</small><b>' + fmt(total) + '</b></div><div><small>Всего в графике</small><b>' + fmt(sch) + '</b></div></div>'
                + '<div class="gs-foot"><span>' + (s.settings && s.settings.google_url ? 'Копия в Google: настроена' : 'Копия в Google не настроена') + '</span><span>' + (s.last_backup_at ? 'копия ' + new Date(s.last_backup_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '') + '</span></div></div>';
        }).join('');
        var legacy = ''; // карточку «Таблица раздач (прежняя)» убрали по слову владельца (1 декабря 2026)
        if (!state.sets.length && !state.loading && state.err) return head + root.NrUi.failHtml('gives', state.reload);
        if (!state.sets.length && !state.loading) {
            return head + '<div class="gs-empty"><div class="gs-empty-t">Раздач пока нет</div><div class="gs-empty-s">Создайте первую: выберите артикулы, укажите количество раздач по дням, и строки для блогеров появятся сами. График и калькулятор считаются автоматически.</div><button type="button" class="gs-btn" data-act="new">+ Создать раздачу</button></div>';
        }
        return head + '<div class="gs-grid">' + cards + legacy + '<div class="gs-card gs-new" role="button" tabindex="0" data-act="new"><span>+</span>Создать раздачу</div></div>';
    }

    // Окно дат: с самой ранней даты графика (но не раньше чем за 9 дней до сегодня) на 14 дней; стрелки сдвигают на неделю
    function windowDays() {
        var tt = todayRu(), first = addDays(tt, -2), fd = parseRu(first), lo = +fd;
        var blocks = (state.cur && state.cur.schedule && state.cur.schedule.blocks) || [];
        blocks.forEach(function (b) { Object.keys(b.counts || {}).forEach(function (d) { var x = parseRu(d); if (x && +x < lo && num(b.counts[d]) > 0) lo = +x; }); });
        var floor = +parseRu(addDays(tt, -9));
        if (lo < floor) lo = floor;
        var start = addDays(ruDate(new Date(lo)), state.winShift * 7), out = [];
        for (var i = 0; i < 14; i++) out.push(addDays(start, i));
        return out;
    }
    function graphHtml() {
        var s = state.cur, days = windowDays(), tt = todayRu();
        var diff = state.rowsLoaded ? rowsDiff(s, state.rows) : null;
        var bar = '<div class="gs-bar2"><span class="gs-tip">Укажите, сколько раздач на каждый день. Нажмите «Готово», и в листе «Раздачи» появятся строки ровно по этим цифрам. Занятые строки не удаляются.</span>'
            + (diff && (diff.addTotal || diff.removeTotal) ? '<span>Будет: <b class="gs-pos">+' + diff.addTotal + '</b> ' + plural(diff.addTotal, 'строка', 'строки', 'строк') + (diff.removeTotal ? ', <b class="gs-neg">−' + diff.removeTotal + '</b>' : '') + '</span>' : (diff ? '<span class="gs-tip">Строки в листе совпадают с графиком ✓</span>' : ''))
            + (diff && diff.blockedTotal ? '<span class="gs-neg">Уменьшить нельзя: занято на ' + diff.blockedTotal + ' больше</span>' : '')
            + '<span class="gs-sp"></span><button type="button" class="gs-btn ghost" data-act="week" data-d="-1" aria-label="Раньше">‹</button><button type="button" class="gs-btn ghost" data-act="week" data-d="1" aria-label="Позже">›</button>'
            + '<button type="button" class="gs-btn" data-act="done"' + (diff && (diff.addTotal || diff.removeTotal) ? '' : ' disabled') + '>Готово</button></div>';
        var blocks = ((s.schedule && s.schedule.blocks) || []).map(function (b, bi) {
            var tot = days.map(function (d) { return Math.max(0, Math.round(num((b.counts || {})[d]))); });
            var all = Object.keys(b.counts || {}).reduce(function (x, d) { return x + num(b.counts[d]); }, 0);
            return '<div class="gs-blk-h">' + esc(b.name) + ' <small>' + esc(b.nm_id) + ' · запрос <input class="gs-key" data-b="' + bi + '" value="' + esc(b.key || '') + '" placeholder="ключ (запрос)" aria-label="Запрос" style="width:' + Math.min(48, Math.max(16, String(b.key || '').length + 3)) + 'ch"></small></div>'
                + '<div class="gs-tw gs-gtw"><table class="gs-gt"><thead><tr><th>Раздач</th>' + days.map(function (d) { return '<th class="' + (d === tt ? 'today' : '') + '">' + shortDay(d) + '</th>'; }).join('') + '<th>Всего</th></tr></thead><tbody><tr><td>по дням</td>'
                + days.map(function (d, i) { return '<td class="' + (d === tt ? 'today' : '') + '"><input class="gs-num" data-b="' + bi + '" data-d="' + d + '" value="' + (b.counts && b.counts[d] != null ? esc(b.counts[d]) : '') + '" inputmode="numeric" aria-label="' + d + '"></td>'; }).join('') + '<td>' + fmt(all) + '</td></tr></tbody></table></div>';
        }).join('');
        var totals = dayTotals(s, days);
        var sumRow = '<div class="gs-tw gs-gtw"><table class="gs-gt"><thead><tr><th>Итого</th>' + days.map(function (d) { return '<th class="' + (d === tt ? 'today' : '') + '">' + shortDay(d) + '</th>'; }).join('') + '</tr></thead><tbody><tr><td>все артикулы</td>' + totals.map(function (v, i) { return '<td class="' + (days[i] === tt ? 'today' : '') + '"><b>' + v + '</b></td>'; }).join('') + '</tr></tbody></table></div>';
        return bar + blocks + sumRow;
    }

    function calcHtml() {
        var s = state.cur, used = {}; (s.calc || []).forEach(function (c) { used[c.nm_id] = 1; });
        var free = state.arts.filter(function (a) { return !used[a.nm_id]; });
        var menu = '<div class="gs-menu" id="gs-menu">' + (free.length ? free.slice(0, 60).map(function (a) { return '<button type="button" data-addart="' + esc(a.nm_id) + '"><i' + (a.photo ? ' style="background-image:url(' + esc(a.photo) + ')"' : '') + '></i><span><b>' + esc(a.name) + '</b><small>' + esc(a.nm_id) + '</small></span><span class="gs-pr">' + (a.price ? fmt(a.price) + ' ₽' : '') + '</span></button>'; }).join('') : '<div class="gs-tip" style="padding:10px">' + (state.artsLoaded ? 'Все артикулы кабинета уже добавлены' : 'Загружаю артикулы…') + '</div>') + '</div>';
        var cols = [['Артикул', ''], ['Себес', ''], ['Цена без СПП', ''], ['СПП %', ''], ['Цена с СПП', '=E−E×F'], ['Комиссия %', ''], ['Комиссия ₽', '=E×H'], ['Логистика', ''], ['Налог', ''], ['% кэшбэка', ''], ['Кэшбэк ₽', '=G×L'], ['Получаем с ВБ за шт', '=E−(I+J+K)'], ['Получаем с ВБ общ', '=N×Q'], ['Расход на кэшбэк', '=N−M'], ['Кол-во', ''], ['Общий расход', '=Q×P'], ['К переводу', '=M'], ['Общий к переводу', '=M×Q']];
        var tot = { O: 0, Q: 0, R: 0, T: 0 };
        var inp = function (i, k, v) { return '<td><input class="gs-in" data-c="' + i + '" data-k="' + k + '" value="' + esc(v) + '" inputmode="decimal"></td>'; };
        var sg = function (v) { return v < 0 ? 'gs-neg' : v > 0 ? 'gs-pos' : ''; };
        var rows = (s.calc || []).map(function (c, i) {
            var r = calcRow(c); tot.O += r.O; tot.Q += r.Q; tot.R += r.R; tot.T += r.T;
            return '<tr><td>' + esc(c.name) + '</td>' + inp(i, 'cost', c.cost) + inp(i, 'price', c.price) + inp(i, 'spp', +(num(c.spp) * 100).toFixed(2)) + '<td class="gs-n">' + fmt(r.G) + '</td>' + inp(i, 'comm', +(num(c.comm) * 100).toFixed(2)) + '<td class="gs-n">' + fmt(r.I) + '</td>' + inp(i, 'logi', c.logi) + inp(i, 'tax', c.tax) + inp(i, 'cb', +(num(c.cb) * 100).toFixed(2)) + '<td class="gs-n">' + fmt(r.M) + '</td><td class="gs-n">' + fmt(r.N) + '</td><td class="gs-n ' + sg(r.O) + '">' + fmt(r.O) + '</td><td class="gs-n ' + sg(r.P) + '">' + fmt(r.P) + '</td>' + inp(i, 'qty', c.qty) + '<td class="gs-n ' + sg(r.R) + '">' + fmt(r.R) + '</td><td class="gs-n">' + fmt(r.S) + '</td><td class="gs-n ' + sg(r.T) + '">' + fmt(r.T) + '</td><td><button type="button" class="gs-x" data-delc="' + i + '" aria-label="Убрать">✕</button></td></tr>';
        }).join('');
        var sum = '<tr class="gs-sum"><td>Итого</td>' + '<td></td>'.repeat(11) + '<td class="gs-n ' + sg(tot.O) + '">' + fmt(tot.O) + '</td><td></td><td class="gs-n">' + fmt(tot.Q) + '</td><td class="gs-n ' + sg(tot.R) + '">' + fmt(tot.R) + '</td><td></td><td class="gs-n ' + sg(tot.T) + '">' + fmt(tot.T) + '</td><td></td></tr>';
        return '<div class="gs-pickrow"><div class="gs-pick"><button type="button" class="gs-btn ghost" data-act="addart">+ Добавить артикул</button>' + menu + '</div><span class="gs-tip">Цена и себестоимость берутся из кабинета, комиссия 25% по умолчанию. Подчёркнутые цифры можно менять, остальное считается по формулам листа.</span></div>'
            + '<div class="gs-tw"><table class="gs-ct"><thead><tr>' + cols.map(function (c) { return '<th>' + c[0] + (c[1] ? '<small>' + c[1] + '</small>' : '') + '</th>'; }).join('') + '<th></th></tr></thead><tbody>' + rows + sum + '</tbody></table></div>';
    }

    function normModelKey(m) { return String(m || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
    function rowsData() { return state.rows.slice().sort(function (a, b) { var da = parseRu((a.data || {}).order_date), db = parseRu((b.data || {}).order_date); return ((da ? +da : 9e15) - (db ? +db : 9e15)) || (a.pos - b.pos); }); }
    // Статус согласования дня: прошедшие дни считаются согласованными; сегодня и вперёд: общий план дня Алины (dayPlan, в том числе next) или список согласованных дней раздачи
    function dayOk(d) {
        var x = parseRu(d); if (!x) return false;
        if (+x < +parseRu(todayRu())) return true;
        var st = (state.cur && state.cur.settings) || {}, pl = state.dayPlan || {};
        if ((st.approved_days || []).indexOf(d) >= 0 || st.approved_day === d) return true;
        return (pl.status === 'approved' && pl.day === d) || Boolean(pl.next && pl.next.status === 'approved' && pl.next.day === d);
    }
    function rowsHtml() {
        var s = state.cur, tt = todayRu();
        var all = rowsData();
        var days = []; all.forEach(function (r) { var d = (r.data || {}).order_date; if (d && days.indexOf(d) < 0) days.push(d); });
        if (!state.day || days.indexOf(state.day) < 0) state.day = days.indexOf(tt) >= 0 ? tt : (days[days.length - 1] || '');
        var q = String(state.q || '').trim().toLowerCase();
        var view = all.filter(function (r) { var d = r.data || {}; if (q) return Object.keys(d).some(function (k) { return String(d[k] == null ? '' : d[k]).toLowerCase().indexOf(q) >= 0; }); return !state.day || d.order_date === state.day; });
        var dayRows = all.filter(function (r) { return (r.data || {}).order_date === state.day; });
        var busy = dayRows.filter(function (r) { return String((r.data || {}).tg_link || '').trim(); }).length;
        var waiting = dayRows.filter(function (r) { return (r.data || {}).status === 'Ждёт получения'; }).length;
        var byModel = {}; dayRows.forEach(function (r) { var d = r.data || {}; if (!String(d.tg_link || '').trim()) byModel[d.model] = (byModel[d.model] || 0) + 1; });
        var approved = dayOk(state.day);
        var shortM = function (m) { return String(m || '').replace(/^Пижама\s+/i, ''); };
        var metrics = '<div class="gs-mi"><span class="gs-mm"><small>Занято</small><b>' + busy + '/' + dayRows.length + '</b></span>' + Object.keys(byModel).slice(0, 3).map(function (m) { return '<i class="gs-sep"></i><span class="gs-mm"><small>' + esc(shortM(m)) + ' свободно</small><b>' + byModel[m] + '</b></span>'; }).join('') + '<i class="gs-sep"></i><span class="gs-mm"><small>Ждёт</small><b>' + waiting + '</b></span></div>';
        var filtersStrip = '<div class="gs-days" data-days>' + days.map(function (d) { return '<button type="button" class="gs-pill gs-dp ' + (dayOk(d) ? 'ok' : 'no') + (d === state.day ? ' on' : '') + '" data-day="' + esc(d) + '" title="' + (dayOk(d) ? 'План дня согласован' : 'План дня не согласован') + '"><i class="gs-dot"></i>' + shortDay(d) + '</button>'; }).join('') + '</div>';
        // Шапка в одну строку (владелец, 1 декабря 2026, макет «Раздачи компактная шапка», вариант A): дни, метрики и кнопка согласования
        var dayBar = '<div class="gs-day gs-day1 gs-head">' + filtersStrip + '<i class="gs-sep gs-hsep"></i>' + metrics + (approved ? '<span class="gs-pos">● план согласован</span>' : '<button type="button" class="gs-btn" data-act="approve">Согласовать день</button>') + '</div>';
        var strip = '';
        var findBox = state.find ? '<div class="gs-find" role="search"><input class="gs-search" data-q placeholder="Найти в таблице" value="' + esc(state.q) + '" aria-label="Поиск по таблице"><i>' + (q ? view.length + ' найдено' : '') + '</i><button type="button" class="gs-x" data-act="closefind" aria-label="Закрыть поиск">Esc</button></div>' : '';
        var head = '<tr>' + COLS.map(function (c) { return '<th style="min-width:' + c.w + 'px">' + esc(c.l) + '</th>'; }).join('') + '</tr>';
        if (!state.rowsLoaded) {
            var sk = ''; for (var i = 0; i < 8; i++) sk += '<tr class="gs-load">' + COLS.map(function (c) { return '<td>' + (c.k === 'model' ? 'Пижама 2в1 шоколадный' : '00.00.0000') + '</td>'; }).join('') + '</tr>';
            return '<div class="gs-day gs-day1 gs-load"><b>День 00.00.0000</b><div class="gs-mi"><span class="gs-mm"><small>Занято</small><b>00/00</b></span><i class="gs-sep"></i><span class="gs-mm"><small>3в1 шоколадный свободно</small><b>00</b></span><i class="gs-sep"></i><span class="gs-mm"><small>2в1 шоколадный свободно</small><b>00</b></span><i class="gs-sep"></i><span class="gs-mm"><small>Ждёт</small><b>00</b></span></div></div><div class="gs-tw gs-rows"><table class="gs-rt"><thead>' + head + '</thead><tbody>' + sk + '</tbody></table></div>';
        }
        var prevModel = null;
        var body = view.map(function (r, ri) {
            var d = r.data || {};
            var sep = ri > 0 && normModelKey(d.model) !== prevModel; prevModel = normModelKey(d.model);
            return '<tr data-r="' + esc(r.id) + '"' + (sep ? ' class="gs-modsep"' : '') + '>' + COLS.map(function (c) {
                var v = d[c.k] == null ? '' : d[c.k];
                if (c.t === 'select' || c.t === 'status') return '<td><select class="gs-sel' + (c.k === 'status' && v === 'Ждёт получения' ? ' g' : '') + '" data-k="' + c.k + '" aria-label="' + esc(c.l) + '">' + c.o.map(function (o) { return '<option value="' + esc(o) + '"' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></td>';
                return '<td><input class="gs-cell" data-k="' + c.k + '" value="' + esc(v) + '" aria-label="' + esc(c.l) + '"></td>';
            }).join('') + '</tr>';
        }).join('');
        return dayBar + findBox + '<div class="gs-tw gs-rows"><table class="gs-rt"><thead>' + head + '</thead><tbody>' + (body || '<tr><td colspan="' + COLS.length + '" class="gs-tip" style="text-align:center;padding:22px">Строк нет. Укажите раздачи по дням в «Графике» и нажмите «Готово».</td></tr>') + '</tbody></table></div>';
    }

    function setHtml() {
        var s = state.cur;
        var body = state.tab === 'graph' ? graphHtml() : state.tab === 'calc' ? calcHtml() : rowsHtml();
        var tabs = '<div class="gs-tabs" role="tablist"><button type="button" class="gs-back" data-act="back" aria-label="К списку раздач" title="К списку раздач">‹</button>' + [['graph', 'График раздач'], ['calc', 'Калькулятор'], ['rows', 'Раздачи']].map(function (t) { return '<button type="button" class="gs-tab' + (state.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '" role="tab">' + t[1] + '</button>'; }).join('') + '<span class="gs-sp"></span><span class="gs-sync">' + syncLabel(s) + '</span><button type="button" class="gs-btn ghost gs-gear" data-act="settings" aria-label="Настройки раздачи" title="Настройки раздачи"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/></svg></button></div>';
        return '<div class="gs-sheet' + (state.tab === 'rows' ? ' gs-sheet-rows' : '') + '" data-tab-body>' + body + '</div>' + tabs;
    }

    function modalHtml() {
        var m = state.modal; if (!m) return '';
        if (m.type === 'settings') {
            var s = state.cur, st = s.settings || {};
            return '<div class="gs-veil on" data-veil><div class="gs-modal" role="dialog" aria-label="Настройки раздачи"><h3>Настройки раздачи</h3>'
                + '<div class="gs-sc"><h4>Название раздачи</h4><input class="gs-field" data-name value="' + esc(s.name) + '" aria-label="Название раздачи"></div>'
                + '<div class="gs-sc"><h4>Google-таблица (копия раз в час)</h4><input class="gs-field" data-set="google_url" value="' + esc(st.google_url || '') + '" placeholder="Ссылка на пустую Google-таблицу" aria-label="Ссылка на Google-таблицу"><span class="gs-tip">Создайте пустую таблицу в Google, нажмите «Настройки доступа», выберите «Все, у кого есть ссылка» и роль «Редактор», скопируйте ссылку и вставьте сюда. Сайт главный: правки в таблице при следующей копии перезапишутся.</span></div>'
                + '<div class="gs-sc"><h4>Согласование дня</h4><label class="gs-chk"><input type="checkbox" data-set="need_approval"' + (st.need_approval !== false ? ' checked' : '') + '> Алина начинает день только после моего подтверждения кнопкой</label><span class="gs-tip">Пока бот не стабилизировался. Потом можно выключить.</span></div>'
                + '<div class="gs-sc"><h4>Telegram и токен WB для Алины</h4><span class="gs-tip">Подключение Telegram и выбор токена появятся на следующем этапе, вместе с переходом Алины на эту таблицу.</span></div>'
                + '<div class="gs-actions"><button type="button" class="gs-btn ghost" data-act="del">Удалить раздачу</button><span class="gs-sp"></span><button type="button" class="gs-btn" data-act="close">Готово</button></div></div></div>';
        }
        if (m.type === 'create') {
            var arts = state.arts, sel = m.sel || {};
            var list = state.artsLoaded ? arts.map(function (a) { return '<button type="button" class="gs-art' + (sel[a.nm_id] ? ' on' : '') + '" data-pick="' + esc(a.nm_id) + '"><i' + (a.photo ? ' style="background-image:url(' + esc(a.photo) + ')"' : '') + '></i><span><b>' + esc(a.name).replace(/_/g, '_<wbr>') + '</b><small>' + esc(a.nm_id) + '</small></span></button>'; }).join('') : '<div class="gs-tip">Загружаю артикулы кабинета…</div>';
            var vars = arts.filter(function (a) { return sel[a.nm_id]; }).map(function (a) { var v = sel[a.nm_id]; return '<div class="gs-vrow"><span><b>' + esc(a.name) + '</b> <small>' + esc(a.nm_id) + '</small></span><input class="gs-field" data-vq="' + esc(a.nm_id) + '" value="' + esc(v.qty) + '" inputmode="numeric" aria-label="Количество"><input class="gs-field" data-vp="' + esc(a.nm_id) + '" value="' + esc(v.price) + '" inputmode="numeric" aria-label="Цена до СПП"><input class="gs-field" data-vc="' + esc(a.nm_id) + '" value="' + esc(v.comm) + '" inputmode="numeric" aria-label="Комиссия %"></div>'; }).join('');
            return '<div class="gs-veil on" data-veil><div class="gs-modal" role="dialog" aria-label="Новая раздача"><h3>Новая раздача</h3>'
                + '<div class="gs-field-w"><span class="gs-lbl">Название</span><input class="gs-field" data-cname value="' + esc(m.name) + '" aria-label="Название"><span class="gs-tip">Название можно менять потом.</span></div>'
                + '<div class="gs-field-w"><span class="gs-lbl">Артикулы кабинета (до 10)</span><div class="gs-arts">' + list + '</div></div>'
                + (vars ? '<div class="gs-field-w"><span class="gs-lbl">Количество, цена до СПП, комиссия %</span><div class="gs-vars"><div class="gs-vrow h"><span>Артикул</span><span>Кол-во</span><span>Цена</span><span>Комиссия</span></div>' + vars + '</div><span class="gs-tip">Цена и себестоимость подтягиваются из кабинета, комиссия по умолчанию 25%. Всё можно поправить.</span></div>' : '')
                + '<div class="gs-actions"><span class="gs-sp"></span><button type="button" class="gs-btn ghost" data-act="close">Отмена</button><button type="button" class="gs-btn" data-act="create"' + (Object.keys(sel).length ? '' : ' disabled') + '>Создать раздачу</button></div></div></div>';
        }
        return '';
    }

    function headTitle() {
        var el = root.document && root.document.getElementById('page-title'); if (!el) return;
        var own = !!(state.active && state.cur);
        if (own) { if (root.NrNav && root.NrNav.holdTitle) root.NrNav.holdTitle(state.cur.name); else el.textContent = state.cur.name; state.titleOwn = true; }
        else if (state.titleOwn) { if (root.NrNav && root.NrNav.holdTitle) root.NrNav.holdTitle(''); else el.textContent = 'Раздачи'; state.titleOwn = false; }
    }
    // Высота раздач = от верха блока до низа окна, чтобы три листа внизу стояли у самого края и места под таблицу было больше (владелец, 1 декабря 2026)
    function fitHeight() {
        var w = state.host && state.host.querySelector('.gs-wrap'); if (!w || !w.querySelector('.gs-sheet')) return;
        var top = w.getBoundingClientRect().top, p = w.parentNode;
        while (p && p !== root.document.documentElement) { if (p.scrollTop) top += p.scrollTop; p = p.parentNode; }
        top += root.pageYOffset || 0;
        var z = parseFloat(root.getComputedStyle(root.document.documentElement).getPropertyValue('--nr-zoom')) || 1;
        var h = Math.floor(((root.innerHeight || 800) - top - 18) / z);
        if (h > 360) w.style.height = h + 'px';
    }
    if (root.addEventListener) root.addEventListener('resize', function () { if (state.active) fitHeight(); });
    /** Окно рисуем в <body>, а не во вкладке: у вкладки contain: layout, она зажимала слой, и шапка с меню оставались поверх. */
    function modalHost() {
        var h = root.document.getElementById('gs-modal-host');
        if (!h) { h = root.document.createElement('div'); h.id = 'gs-modal-host'; root.document.body.appendChild(h); listen(h); }
        return h;
    }
    function inside(a) { return Boolean(state.host && (state.host.contains(a) || modalHost().contains(a))); }
    /** Человек сейчас набирает в поле раздачи (значение ещё не сохранено) или выбирает из списка. */
    function typing() {
        var a = root.document && root.document.activeElement;
        if (!a || !inside(a)) return false;
        return a.isContentEditable || a.tagName === 'SELECT' || (/^(INPUT|TEXTAREA)$/.test(a.tagName) && !/^(checkbox|radio)$/.test(a.type) && a.value !== a.defaultValue);
    }
    /** Перерисовка от пришедших данных: пока человек набирает, ждём, иначе набранное стирается (focusout дорисует). */
    function paintFresh() { if (typing()) { state.later = true; return; } paint(); }
    /** После правки ячейки: сначала браузер переводит фокус (Tab, нажатие на другую ячейку), потом рисуем. */
    function paintSoon() { setTimeout(function () { var a = root.document.activeElement; if (a && a.tagName === 'SELECT') paint(); else paintFresh(); }, 0); }
    /** Адрес поля, по которому находим его после перерисовки. */
    function fieldSel(a) {
        if (!a || !inside(a) || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return '';
        var tr = a.closest('tr[data-r]'), q = tr ? 'tr[data-r="' + tr.dataset.r + '"] ' : '';
        var at = Array.prototype.filter.call(a.attributes, function (x) { return x.name.indexOf('data-') === 0; }).map(function (x) { return '[' + x.name + '="' + root.CSS.escape(x.value) + '"]'; }).join('');
        return at ? q + a.tagName.toLowerCase() + at : '';
    }
    function paint() {
        if (!state.host) return;
        state.later = false;
        var act = root.document && root.document.activeElement, fs = act ? fieldSel(act) : '';
        var sc = state.host.querySelector('.gs-sheet'), sx = sc ? sc.scrollLeft : 0, sy = sc ? sc.scrollTop : 0;
        var rw = state.host.querySelector('.gs-rows'), rx = rw ? rw.scrollLeft : 0, ry = rw ? rw.scrollTop : 0;
        var ds = state.host.querySelector('[data-days]'), dx = ds ? ds.scrollLeft : -1;
        var inner = state.cur ? setHtml() : listHtml();
        state.host.innerHTML = '<div class="gs-wrap' + (state.loading ? ' is-loading' : '') + '">' + inner + '</div>';
        modalHost().innerHTML = state.active ? modalHtml() : '';
        var sc2 = state.host.querySelector('.gs-sheet'); if (sc2) { sc2.scrollLeft = sx; sc2.scrollTop = sy; }
        var rw2 = state.host.querySelector('.gs-rows'); if (rw2 && state.rowsLoaded) { rw2.scrollLeft = rx; rw2.scrollTop = ry; }
        var ds2 = state.host.querySelector('[data-days]');
        if (ds2) { if (dx >= 0) ds2.scrollLeft = dx; var onp = ds2.querySelector('.gs-pill.on'); if (onp && (onp.offsetLeft < ds2.scrollLeft || onp.offsetLeft + onp.offsetWidth > ds2.scrollLeft + ds2.clientWidth)) ds2.scrollLeft = Math.max(0, onp.offsetLeft - ds2.clientWidth / 2 + onp.offsetWidth / 2); }
        var fe = fs && (state.host.querySelector(fs) || modalHost().querySelector(fs)); if (fe) { fe.focus({ preventScroll: true }); try { if (fe.select) fe.select(); } catch (e) { /* не текст */ } }
        headTitle();
        fitHeight();
    }

    // ───────── действия ─────────

    function setOf(id) { return state.sets.filter(function (s) { return s.id === id; })[0] || null; }
    async function openSet(id, restore) {
        var s = setOf(id); if (!s) return;
        var cached = readRowsCache(id);
        state.cur = s; state.rows = cached || []; state.rowsLoaded = Boolean(cached);
        if (!restore) { state.tab = 'graph'; state.day = ''; state.q = ''; }
        saveView(); paint();
        loadArticles().then(function () { if (state.cur === s && state.tab === 'calc') paintFresh(); });
        var before = JSON.stringify(state.rows);
        var freshOk = false;
        try { var fresh = await loadRows(s.id); if (state.cur === s) { state.rows = fresh; freshOk = true; } } catch (e) { if (state.cur === s) toast('error', 'Раздачи', 'Строки не загрузились: ' + e.message); }
        // Человек уже открыл другую раздачу или вышел: чужие строки в неё не подставляем и в её кэш не пишем
        // (раньше поздний ответ первой раздачи затирал строки второй)
        if (state.cur !== s) return;
        void freshOk;
        state.rowsLoaded = true;
        saveRowsCache();
        if (state.cur === s && (JSON.stringify(state.rows.map(function (r) { return { id: r.id, set_id: r.set_id, pos: r.pos, data: r.data }; })) !== before || !cached)) paintFresh();
    }
    function newModal() {
        state.modal = { type: 'create', name: 'Новая раздача', sel: {} };
        paint();
        loadArticles().then(paintFresh);
    }
    async function createSet() {
        var m = state.modal; if (!m) return;
        var picked = state.arts.filter(function (a) { return m.sel[a.nm_id]; }).slice(0, 10);
        if (!picked.length) return;
        var set = {
            id: uuid(), cabinet_id: state.cab, name: String(m.name || 'Новая раздача').trim() || 'Новая раздача', kind: 'barter',
            articles: picked.map(function (a) { return { nm_id: a.nm_id, name: a.name, photo: a.photo }; }),
            schedule: { blocks: picked.map(function (a) { return { nm_id: a.nm_id, name: a.name, key: '', counts: {} }; }) },
            calc: picked.map(function (a) { var v = m.sel[a.nm_id]; return { nm_id: a.nm_id, name: a.name, cost: a.cost, price: num(v.price), spp: 0.12, comm: num(v.comm) / 100, logi: a.logi, tax: 0, cb: 1, qty: num(v.qty) || 10 }; }),
            settings: { need_approval: true }, created_at: new Date().toISOString(),
        };
        state.sets.unshift(set); state.modal = null; state.cur = set; state.tab = 'graph'; state.rows = []; state.rowsLoaded = true; saveView(); paint(); writeCache();
        var row = { id: set.id, cabinet_id: set.cabinet_id, name: set.name, kind: set.kind, articles: set.articles, schedule: set.schedule, calc: set.calc, settings: set.settings };
        var res = await state.sb.from('giveaway_sets').insert(row);
        if (res && res.error) {
            // Раздачи в базе нет: убираем её и с экрана, иначе человек заполнял бы график впустую
            state.sets = state.sets.filter(function (x) { return x !== set; });
            if (state.cab === set.cabinet_id) { if (state.cur === set) { state.cur = null; saveView(); } writeCache(); paint(); }
            toast('error', 'Раздачи', 'Раздача не сохранилась: ' + res.error.message + '. Создайте ещё раз.');
        }
    }
    async function applyDone() {
        var s = state.cur; if (!s) return;
        var diff = rowsDiff(s, state.rows);
        if (!diff.addTotal && !diff.removeTotal) return;
        var maxPos = state.rows.reduce(function (m, r) { return Math.max(m, r.pos || 0); }, 0);
        var ins = [], gone = [];
        diff.add.forEach(function (a) {
            for (var i = 0; i < a.n; i++) { maxPos += 1; ins.push({ id: uuid(), set_id: s.id, cabinet_id: s.cabinet_id, pos: maxPos, data: { model: a.model, kind: 'БЛОГЕР', order_date: a.date, keyword: a.keyword || '', responsible: 'Алина' } }); }
        });
        diff.remove.forEach(function (x) { x.ids.forEach(function (id) { gone.push(id); }); });
        // сразу показываем результат, сервер догоняет
        state.rows = state.rows.filter(function (r) { return gone.indexOf(r.id) < 0; }).concat(ins.map(function (r) { return { id: r.id, set_id: r.set_id, pos: r.pos, data: r.data }; }));
        paint(); saveRowsCache();
        toast('success', 'Раздачи', (ins.length ? 'Создано строк: ' + ins.length : '') + (ins.length && gone.length ? ', ' : '') + (gone.length ? 'убрано свободных: ' + gone.length : '') + '. Они уже в листе «Раздачи»');
        try {
            for (var i = 0; i < ins.length; i += 200) { var res = await state.sb.from('giveaway_set_rows').insert(ins.slice(i, i + 200)); if (res && res.error) throw new Error(res.error.message); }
            if (gone.length) { var rd = await state.sb.from('giveaway_set_rows').update({ deleted_at: new Date().toISOString() }).in('id', gone); if (rd && rd.error) throw new Error(rd.error.message); }
        } catch (e) { toast('error', 'Раздачи', 'Строки не сохранились: ' + e.message + '. Нажмите «Готово» ещё раз.'); try { state.rows = await loadRows(s.id); paint(); } catch (e2) { /* оставляем */ } }
    }
    function onClick(ev) {
        var t = ev.target, a = t.closest && t.closest('[data-act],[data-open],[data-tab],[data-day],[data-pick],[data-addart],[data-delc]');
        if (!a) { var mn = state.host.querySelector('#gs-menu'); if (mn) mn.classList.remove('on'); return; }
        if (a.dataset.open) return openSet(a.dataset.open);
        if (a.dataset.tab) { state.tab = a.dataset.tab; saveView(); paint(); if (state.tab === 'calc') loadArticles().then(function () { if (state.tab === 'calc') paintFresh(); }); return; }
        if (a.dataset.day) { state.day = a.dataset.day; saveView(); paint(); return; }
        if (a.dataset.pick) { var m = state.modal, id = a.dataset.pick, art = state.arts.filter(function (x) { return String(x.nm_id) === String(id); })[0]; if (!m || !art) return; if (m.sel[id]) delete m.sel[id]; else if (Object.keys(m.sel).length < 10) m.sel[id] = { qty: 10, price: art.price || '', comm: 25 }; paint(); return; }
        if (a.dataset.addart) { var ar = state.arts.filter(function (x) { return String(x.nm_id) === a.dataset.addart; })[0]; if (ar && state.cur) { var calc = (state.cur.calc || []).concat([calcLineFor(ar)]); saveSet({ calc: calc }, true); paint(); } return; }
        if (a.dataset.delc) { var c2 = (state.cur.calc || []).slice(); c2.splice(+a.dataset.delc, 1); saveSet({ calc: c2 }, true); paint(); return; }
        var act = a.dataset.act;
        if (act === 'new') return newModal();
        if (act === 'close') { state.modal = null; paint(); return; }
        if (act === 'create') return createSet();
        if (act === 'back') { state.cur = null; state.modal = null; saveView(); paint(); return; }
        if (act === 'done') return applyDone();
        if (act === 'week') { state.winShift += Number(a.dataset.d) || 0; paint(); return; }
        if (act === 'settings') { state.modal = { type: 'settings' }; paint(); return; }
        if (act === 'approve') {
            var dayA = state.day || todayRu(), cs = state.cur.settings || {};
            var days2 = (cs.approved_days || []).filter(function (d) { return d !== dayA; }).concat([dayA]).slice(-60);
            saveSet({ settings: Object.assign({}, cs, { approved_day: dayA, approved_days: days2 }) }, true);
            // тот же план дня видит Алина (alina_settings.dayPlan): сегодня это сам план, завтра поле next (как у утреннего согласования), дальше только на сайте
            var old = state.dayPlan || {}, nowIso = new Date().toISOString(), planA = null;
            if (dayA === todayRu()) planA = Object.assign({}, old.day === dayA ? old : {}, { day: dayA, status: 'approved', approved_at: nowIso, approved_by: 'site' });
            else if (+parseRu(dayA) > +parseRu(todayRu()) && +parseRu(dayA) - +parseRu(todayRu()) <= 86400000 * 1.5) planA = Object.assign({}, old, { next: { day: dayA, status: 'approved' } });
            if (planA) {
                state.dayPlan = planA;
                Promise.resolve(state.sb.from('alina_settings').upsert({ key: 'dayPlan', value: planA, updated_at: nowIso }, { onConflict: 'key' })).then(function (r) { if (r && r.error) toast('error', 'Раздачи', 'План дня не дошёл до Алины: ' + r.error.message + '. Нажмите ещё раз.'); }, function () { toast('error', 'Раздачи', 'Нет связи: план дня не дошёл до Алины. Нажмите ещё раз.'); });
            }
            paint(); toast('success', 'Раздачи', 'День ' + dayA + ' согласован'); return;
        }
        if (act === 'closefind') { state.find = false; state.q = ''; paint(); return; }
        if (act === 'addart') { var mn2 = state.host.querySelector('#gs-menu'); if (mn2) { mn2.classList.toggle('on'); ev.stopPropagation(); } return; }
        if (act === 'legacy') { if (root.NrGiveaways) { state.host.innerHTML = '<div class="gs-wrap"><div class="gs-top"><div class="gs-title"><button type="button" class="gs-back" data-act="unlegacy" aria-label="К списку раздач">‹</button><h2>Таблица раздач (прежняя)</h2></div></div><div id="gs-legacy"></div></div>'; root.NrGiveaways.show({ host: state.host.querySelector('#gs-legacy'), supabase: state.sb, cabinetId: state.cab }); } return; }
        if (act === 'unlegacy') { if (root.NrGiveaways) root.NrGiveaways.hide(); paint(); return; }
        if (act === 'del') { if (state.cur) { var id2 = state.cur.id, was = state.sets.slice(), wasCab = state.cab; state.sets = state.sets.filter(function (x) { return x.id !== id2; }); state.cur = null; state.modal = null; paint(); writeCache(); state.sb.from('giveaway_sets').update({ deleted_at: new Date().toISOString() }).eq('id', id2).then(function (r) { if (!r || !r.error) return; if (state.cab === wasCab) { state.sets = was; writeCache(); paint(); } toast('error', 'Раздача не удалена', 'Попробуйте ещё раз.'); }); } return; }
    }
    function onChange(ev) {
        var t = ev.target, s = state.cur;
        if (t.dataset.vq || t.dataset.vp || t.dataset.vc) { var id = t.dataset.vq || t.dataset.vp || t.dataset.vc, v = state.modal && state.modal.sel[id]; if (v) { if (t.dataset.vq) v.qty = t.value; else if (t.dataset.vp) v.price = t.value; else v.comm = t.value; } return; }
        if (t.dataset.cname !== undefined && state.modal) { state.modal.name = t.value; return; }
        if (t.dataset.set && s) {
            var st = Object.assign({}, s.settings || {}); st[t.dataset.set] = t.type === 'checkbox' ? t.checked : t.value.trim();
            saveSet({ settings: st }, true); return;
        }
        if (!s) return;
        if (t.classList.contains('gs-num')) {
            var b = +t.dataset.b, d = t.dataset.d, blocks = JSON.parse(JSON.stringify(s.schedule.blocks));
            var raw = String(t.value).replace(/\s/g, ''); if (raw === '') delete blocks[b].counts[d]; else blocks[b].counts[d] = Math.max(0, parseInt(raw, 10) || 0);
            saveSet({ schedule: { blocks: blocks } }); paintSoon(); return;
        }
        if (t.classList.contains('gs-key')) { var bl = JSON.parse(JSON.stringify(s.schedule.blocks)); bl[+t.dataset.b].key = t.value.trim(); saveSet({ schedule: { blocks: bl } }); return; }
        if (t.classList.contains('gs-in')) {
            var i = +t.dataset.c, k = t.dataset.k, calc = JSON.parse(JSON.stringify(s.calc || [])), val = num(t.value);
            calc[i][k] = (k === 'spp' || k === 'comm' || k === 'cb') ? val / 100 : val; saveSet({ calc: calc }); paintSoon(); return;
        }
        if (t.classList.contains('gs-cell') || t.classList.contains('gs-sel')) {
            var tr = t.closest('tr'), row = state.rows.filter(function (r) { return r.id === (tr && tr.dataset.r); })[0]; if (!row) return;
            var rowWas = row.data; row.data = Object.assign({}, row.data); if (t.value === '') delete row.data[t.dataset.k]; else row.data[t.dataset.k] = t.value;
            saveRow(row, rowWas); saveRowsCache(); if (t.dataset.k === 'status' || t.dataset.k === 'tg_link') paintSoon(); return;
        }
    }
    function onInput(ev) {
        var t = ev.target;
        if (t.dataset.q !== undefined) { state.q = t.value; var pos = t.selectionStart; paint(); var el = state.host.querySelector('[data-q]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* нет */ } } return; }
        if (t.dataset.name !== undefined && state.cur) { /* сохраняем по blur */ }
    }
    function onBlur(ev) {
        var t = ev.target;
        if (t.dataset && t.dataset.name !== undefined && state.cur) {
            var nm = String(t.value != null && t.tagName === 'INPUT' ? t.value : (t.textContent || '')).replace(/\s+/g, ' ').trim() || 'Раздача';
            if (nm !== state.cur.name) { saveSet({ name: nm }, true); }
        }
        if (state.later) paintSoon();
    }
    function onKey(ev) {
        var t = ev.target;
        if (ev.key === 'Enter' && t.dataset && t.dataset.name !== undefined) { ev.preventDefault(); t.blur(); }
        if ((ev.key === 'Enter' || ev.key === ' ') && t.dataset && t.dataset.open) { ev.preventDefault(); openSet(t.dataset.open); }
        if (ev.key === 'Escape' && state.modal) { state.modal = null; paint(); }
        if (ev.key === 'Escape' && state.find) { state.find = false; state.q = ''; paint(); }
    }
    // Ctrl+F на листе «Раздачи» открывает свой поиск по всей таблице (владелец, 1 декабря 2026): постоянной строки поиска нет
    if (root.document && !root.__gsFind) {
        root.__gsFind = true;
        root.document.addEventListener('keydown', function (ev) {
            // Esc закрывает окно, даже если курсора в нём нет (после нажатия на кнопку фокус остаётся на странице)
            if (ev.key === 'Escape' && state.active && state.modal) { state.modal = null; paint(); return; }
            if (!(ev.ctrlKey || ev.metaKey) || String(ev.key).toLowerCase() !== 'f' || !state.active || !state.cur || state.tab !== 'rows' || !state.host || state.host.hidden || !state.host.offsetParent) return;
            ev.preventDefault(); state.find = true; paint();
            var el = state.host.querySelector('[data-q]'); if (el) { el.focus(); el.select(); }
        });
    }
    function bindOnce() {
        if (state.host.__gsBound) return;
        state.host.__gsBound = true;
        listen(state.host);
    }
    function listen(h) {
        h.addEventListener('click', onClick);
        h.addEventListener('change', onChange);
        h.addEventListener('input', onInput);
        h.addEventListener('focusout', onBlur);
        h.addEventListener('keydown', onKey);
    }

    async function show(opts) {
        if (!opts || !opts.host || !opts.supabase || !opts.cabinetId) return;
        var changed = state.cab !== opts.cabinetId;
        state.sb = opts.supabase; state.host = opts.host; state.cab = opts.cabinetId; state.active = true;
        bindOnce();
        if (changed) { state.sets = []; state.cur = null; state.rows = []; state.rowsLoaded = false; state.arts = []; state.artsLoaded = false; state.modal = null; state.loading = true; state.legacy = false; }
        // Каркас и прошлые данные сразу, свежие подставятся без перерисовки всего экрана (правило сайта)
        var c = readCache();
        if (c && changed) { state.sets = c.sets; state.legacy = !!c.legacy; state.loading = true; }
        // После обновления страницы (F5) остаёмся в той же раздаче, на том же листе и дне (владелец, 30 ноября 2026)
        var v = changed || !state.cur ? readView() : null;
        if (v && v.id && !state.cur && setOf(v.id)) { state.tab = v.tab || 'graph'; state.day = v.day || ''; paint(); openSet(v.id, true); } else if (changed) paint(); else paintFresh();
        try { await loadSets(); } catch (e) { if (state.cab !== opts.cabinetId) return; state.loading = false; state.err = true; state.reload = function () { show(opts); }; paint(); return; }
        if (state.cab !== opts.cabinetId) return;
        state.err = false;
        state.loading = false;
        if (!state.active) return;
        if (!state.cur) { var v2 = readView(); if (v2 && v2.id && setOf(v2.id)) { state.tab = v2.tab || 'graph'; state.day = v2.day || ''; openSet(v2.id, true); return; } }
        if (state.cur) { var again = setOf(state.cur.id); if (again) state.cur = again; else { state.cur = null; saveView(); } }
        paintFresh();
    }
    function hide() { state.active = false; state.modal = null; var mh = root.document && root.document.getElementById('gs-modal-host'); if (mh) mh.innerHTML = ''; headTitle(); if (root.NrGiveaways && root.NrGiveaways.hide) { try { root.NrGiveaways.hide(); } catch (e) { /* нет */ } } }

    var api = { _saveSet: saveSet, _reset: function () { state.cab = ''; state.cur = null; state.sets = []; state.rows = []; state.rowsLoaded = false; state.arts = []; state.artsLoaded = false; state.modal = null; if (state.host) state.host.__gsBound = false; }, show: show, hide: hide, COLS: COLS, STATUSES: STATUSES, calcRow: calcRow, calcLineFor: calcLineFor, targetCounts: targetCounts, rowsDiff: rowsDiff, dayTotals: dayTotals, ruDate: ruDate, parseRu: parseRu, addDays: addDays, todayRu: todayRu };
    root.NrGiveawaySets = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
