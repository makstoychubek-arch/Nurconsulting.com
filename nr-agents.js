/* «Инструменты – Агенты» (владелец, 24 декабря 2026: «агенты обнови, тумблеры, автоответчик отзывов сделай в разделе агенты, лишнее удали»). Только команда.
   Одна страница по выбранному кабинету: автоответчик отзывов, функции с тумблерами, уведомления в Telegram, действия через WB, клиенты с автоответчиком.
   Тумблеры меняются сразу, запись идёт в фоне; не записалось: тумблер возвращается и об этом коротко сказано.
   Состояние функций отдаёт и пишет edge-функция cabinet-features, каналы Telegram лежат в telegram_channel_mutes, клиенты приходят из akylai-admin. */
(function (root) {
    'use strict';
    var doc = root.document;
    var CH = [['sales', 'Продажи', 'Ежедневный отчёт'], ['penalties', 'Штрафы', 'Штрафы и удержания WB'], ['ads', 'Реклама', 'Паузы, запуски и баланс'], ['ab_tests', 'А/Б тесты', 'Итоги тестов'], ['reviews', 'Отзывы', 'Отзывы и ответы на них'], ['fbs', 'FBS', 'Новые заказы со своего склада'], ['team', 'Команда', 'Общий чат']];
    var ICO = {
        reviews: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12.5h5"/>', ads: '<path d="M4 10v4a1 1 0 0 0 1 1h2.5l7 4.5V5.5L7.5 10H5a1 1 0 0 0-1 0z"/><path d="M18.5 9.5a4 4 0 0 1 0 5"/>',
        order_alerts: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5h4"/>', sync: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
        ab_rotation: '<rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M12 4v16"/>', rnp_morning: '<path d="M4 20V10M10 20V5M16 20v-8M21 20H3"/>',
        invite: '<circle cx="10" cy="8.5" r="3.5"/><path d="M3.5 20c0-3.6 2.9-6 6.5-6 1.4 0 2.7.4 3.7 1M17.5 14v6M14.5 17h6"/>', team: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3.5 20c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5M16 5.4a3 3 0 0 1 0 6M17.5 14.6c2 .6 3.2 2.4 3.2 5.4"/>',
        fbs: '<path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2z"/><path d="M4.3 7.4L12 11.5l7.7-4.1M12 11.5V21"/>', stickers: '<path d="M4 4h16v10l-6 6H4z"/><path d="M14 20v-6h6M8 9h8M8 12.5h4"/>',
        pass: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/>', chats: '<path d="M4 5h11v8H8l-4 3zM18 9h2.5v10l-3-2.5H10V16"/>'
    };
    var ACTS = [['invite', 'Пригласить сотрудника'], ['team', 'Команда кабинета'], ['fbs', 'Новые заказы FBS'], ['stickers', 'Стикеры FBS'], ['pass', 'Пропуск на склад'], ['chats', 'Чаты с покупателями']];
    var PAUSE = [['60', 'на 1 час'], ['360', 'на 6 часов'], ['1440', 'на сутки']];

    // ===== Чистые функции (тесты в nr-agents_test.js) =====
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function when(iso) { var d = new Date(iso || ''); return isNaN(d) ? '' : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' в'); }
    function isOn(f) { return !!f && f.enabled !== false && !f.paused_until; }
    // Одна строка о функции: сначала то, что мешает работать, потом последний запуск
    function line(f) {
        if (f.paused_until) return { t: 'Пауза до ' + when(f.paused_until), k: 'mut' };
        if (f.enabled === false) return { t: 'Выключено', k: 'mut' };
        if (f.blockers && f.blockers.length) return { t: f.blockers.map(function (b) { return b.text; }).join('. '), k: 'bad' };
        if (f.last_error && f.last_status !== 'ok') return { t: f.last_error, k: 'bad' };
        return { t: f.last_run_at ? 'Запуск ' + when(f.last_run_at) : f.hint || '', k: 'mut' };
    }
    // Тумблер или пауза на экране до ответа сервера; prev возвращаем, если запись не прошла
    function patch(list, key, p) { return list.map(function (f) { return key === 'all' || f.feature === key ? Object.assign({}, f, { enabled: p.enabled !== false, paused_until: p.paused_until || null }) : f; }); }
    function toggleMute(m, ch) { return m.indexOf(ch) >= 0 ? m.filter(function (x) { return x !== ch; }) : m.concat(ch); }

    // ===== Состояние =====
    var S = { cab: '', feats: null, mutes: null, chans: {}, bots: null, clients: null, act: '', errF: false, open: '' }, seq = 0;
    function db() { try { return typeof supabase !== 'undefined' && supabase && supabase.from ? supabase : null; } catch (e) { return null; } } // eslint-disable-line no-undef
    function cab() { try { return typeof currentCabinetId !== 'undefined' ? currentCabinetId || '' : ''; } catch (e) { return ''; } } // eslint-disable-line no-undef
    function flag(n) { try { return n === 'super' ? typeof isSuperAdmin !== 'undefined' && !!isSuperAdmin : typeof isStaff !== 'undefined' && !!isStaff; } catch (e) { return false; } } // eslint-disable-line no-undef
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function save() { try { if (S.cab) localStorage.setItem('nr_ag_' + S.cab, JSON.stringify({ feats: S.feats, mutes: S.mutes, chans: S.chans, bots: S.bots, clients: S.clients })); } catch (e) { /* без памяти */ } }
    function call(fn, body) {
        var c = db(); if (!c) return Promise.resolve({ ok: false });
        return c.auth.getSession().then(function (s) {
            var t = s && s.data && s.data.session && s.data.session.access_token; if (!t) return { ok: false };
            return fetch(SUPABASE_URL + '/functions/v1/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(body) }) // eslint-disable-line no-undef
                .then(function (r) { return r.json().then(function (j) { return r.ok ? j || {} : { ok: false }; }, function () { return { ok: false }; }); });
        }).catch(function () { return { ok: false }; });
    }
    function fail(t) { root.NrUi.toast('error', t || 'Не сохранилось', 'Вернули как было. Попробуйте ещё раз.'); }

    // ===== Отрисовка =====
    function svg(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICO[k] || ICO.sync) + '</svg>'; }
    function sk(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + (h || 12) + 'px"></i>'; }
    function sw(attr, on, name) { return '<button type="button" class="ag-sw" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(name) + '" ' + attr + '></button>'; }
    function pause(f, name) { return '<select class="ag-pause" data-ag-pause="' + f + '" aria-label="Пауза: ' + esc(name) + '"><option value="">Пауза</option>' + PAUSE.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</select>'; }
    function hero() {
        var f = S.feats && S.feats.filter(function (x) { return x.feature === 'reviews'; })[0], on = isOn(f), l = f && line(f), st = root.NrPhonePages && root.NrPhonePages.stats && root.NrPhonePages.stats();
        function n(v, t, k) { return '<button type="button" data-ag-rev="' + k + '"><b>' + (st ? v : sk('34px', 22)) + '</b><span>' + t + '</span></button>'; }
        return '<section class="ag-hero' + (f && !on ? ' off' : '') + '"><img src="/img/agents/akylai-' + (f && !on ? 'neutral' : 'smile') + '.svg" alt="" width="72" height="72"><div class="ag-ht"><h2>Автоответчик отзывов</h2><p>' +
            (!f ? sk('220px') : on ? (l.k === 'bad' ? '<span class="bad">' + esc(l.t) + '</span>' : 'Отвечает на отзывы ' + (root.NrMp && root.NrMp.avail && root.NrMp.avail().ozon ? 'Wildberries и Ozon. ' : 'Wildberries. ') + (f.last_run_at ? 'Последний ответ ' + when(f.last_run_at) + '.' : '')) : esc(l.t) + '. Новые отзывы остаются без ответа.') + '</p></div>' +
            '<div class="ag-hn">' + n(st && st.sent, 'отвечены', 'sent') + n(st && st.wait, 'ждут проверки', 'wait') + n(st && st.none, 'без ответа', 'none') + '</div>' +
            '<div class="ag-hc">' + (f ? pause('reviews', 'автоответчик') + sw('data-ag-f="reviews"', on, 'Автоответчик отзывов') : sk('46px', 28)) + '</div></section>';
    }
    function features() {
        var list = S.feats && S.feats.filter(function (f) { return f.feature !== 'reviews'; }), any = S.feats && S.feats.some(isOn);
        var h = '<section class="ag-card"><header><h3>Функции кабинета</h3>' + (list ? '<button type="button" class="ag-lnk" data-ag-all="' + (any ? 'off' : 'on') + '">' + (any ? 'Выключить все' : 'Включить все') + '</button>' : '') + '</header>';
        if (!list && S.errF) return h + '<p class="ag-note">Не удалось загрузить. <button type="button" class="ag-lnk" data-ag-retry>Повторить</button></p></section>';
        return h + (list || [0, 1, 2, 3, 4]).map(function (f) {
            if (!f.feature) return '<div class="ag-row"><i class="ag-ic"></i><div>' + sk('140px', 13) + sk('190px', 10) + '</div>' + sk('42px', 24) + '</div>';
            var l = line(f);
            return '<div class="ag-row' + (isOn(f) ? '' : ' off') + '"><i class="ag-ic">' + svg(f.feature) + '</i><div><b>' + esc(f.title) + '</b><span class="' + l.k + '">' + esc(l.t) + '</span></div>' + pause(f.feature, f.title) + sw('data-ag-f="' + f.feature + '"', isOn(f), f.title) + '</div>';
        }).join('') + '</section>';
    }
    function telegram() {
        var h = '<section class="ag-card"><header><h3>Уведомления в Telegram</h3></header>';
        if (!S.mutes && S.errM) return h + '<p class="ag-note">Не удалось загрузить. <button type="button" class="ag-lnk" data-ag-retry>Повторить</button></p></section>';
        h += CH.map(function (c) {
            var known = S.chans[c[0]], no = known && known.configured === false, on = S.mutes && S.mutes.indexOf(c[0]) < 0 && !no;
            return '<div class="ag-row' + (S.mutes && !on ? ' off' : '') + '"><div><b>' + c[1] + '</b><span class="mut">' + (no ? 'Чат не подключён' : c[2]) + '</span></div>' + (S.mutes ? (no ? '' : sw('data-ag-ch="' + c[0] + '"', on, 'Telegram: ' + c[1])) : sk('42px', 24)) + '</div>';
        }).join('') + '</section>';
        return h;
    }
    function actions() {
        return '<section class="ag-card ag-acts"><header><h3>Сделать в кабинете WB</h3></header><div class="ag-tiles">' + ACTS.map(function (a) {
            return '<button type="button" data-ag-act="' + a[0] + '" aria-expanded="' + (S.act === a[0]) + '" class="' + (S.act === a[0] ? 'on' : '') + '">' + svg(a[0]) + '<span>' + a[1] + '</span></button>';
        }).join('') + '</div><div id="agents-panel"' + (S.act ? '' : ' hidden') + '></div></section>';
    }
    var TK = { ok: 'работает', expired: 'истёк', missing: 'нет' }, TG = { connected: 'подключён', blocked: 'бот заблокирован', none: 'нет' };
    var RST = { published: 'опубликован', pending: 'ждёт проверки', editing: 'правится', publishing: 'отправляется', skipped: 'пропущен', failed: 'не отправлен' };
    function clients() {
        var l = S.clients; if (l && !l.length) return '';
        var h = '<section class="ag-card"><header><h3>Клиенты с автоответчиком</h3></header><div class="ag-scroll"><table class="ag-t"><thead><tr><th>Кабинет</th><th>Токен</th><th>Telegram</th><th>Ответы</th><th>Без проверки</th><th>Опубликовано</th><th>Запросов к ИИ за 30 дней</th></tr></thead><tbody>';
        if (!l) return h + '<tr><td colspan="7">' + sk('60%') + '</td></tr></tbody></table></div></section>';
        function st(ok, t) { return '<span class="ag-st ' + (ok ? 'ok' : 'no') + '">' + t + '</span>'; }
        return h + l.map(function (c) {
            var id = String(c.cabinet_id || c.id || c.name), op = S.open === id, r = c.last_replies || [];
            return '<tr class="' + (r.length ? 'can' : '') + '"' + (r.length ? ' data-ag-cl="' + esc(id) + '" tabindex="0" aria-expanded="' + op + '"' : '') + '><td><b>' + esc(c.name) + '</b><span>' + esc(c.email) + '</span></td><td>' + st(c.token === 'ok', TK[c.token] || 'нет') + '</td><td>' + st(c.telegram === 'connected', TG[c.telegram] || 'нет') + '</td><td>' + st(c.enabled, c.enabled ? 'включены' : 'выключены') + '</td><td>' + (c.auto_publish ? 'да' : 'нет') + '</td><td>' + Number(c.published_count || 0).toLocaleString('ru-RU') + '</td><td>' + Number((c.usage_30d || {}).requests || 0).toLocaleString('ru-RU') + '</td></tr>' +
                (op ? '<tr class="ag-more"><td colspan="7">' + r.map(function (x) { return '<div><small>' + Math.max(0, Math.min(5, Number(x.rating) || 0)) + ' ★ ' + esc(x.product_name || '') + ', ' + (RST[x.status] || esc(x.status)) + '</small><p>' + esc(x.reply_text || '') + '</p></div>'; }).join('') + '</td></tr>' : '');
        }).join('') + '</tbody></table></div></section>';
    }
    function bots() {
        var l = S.bots && S.bots.filter(function (b) { return !b.deleted_at; }); if (!flag('super') || !l || !l.length) return '';
        var N = { online: 'на связи', offline: 'не отвечает', no_token: 'нет токена', disabled: 'выключен' };
        return '<section class="ag-card"><header><h3>Боты</h3><button type="button" class="ag-lnk" data-ag-keys>Ключи и токены</button></header><div class="ag-bots">' + l.map(function (b) {
            var on = b.is_enabled !== false, u = b.live_username || b.username, st = on ? b.status || 'offline' : 'disabled';
            return '<div class="ag-row' + (on ? '' : ' off') + '"><div><b>' + esc(b.title) + '</b><span class="' + (st === 'offline' || st === 'no_token' ? 'bad' : 'mut') + '">' + (N[st] || esc(st)) + (u ? ', @' + esc(u) : '') + '</span></div>' + sw('data-ag-bot="' + esc(b.id) + '"', on, 'Бот ' + b.title) + '</div>';
        }).join('') + '</div></section>';
    }
    function put(id, html) { var e = doc.getElementById(id); if (e && e.__h !== html) { e.innerHTML = html; e.__h = html; } }
    function paint() {
        var r = doc.getElementById('ag-root'); if (!r) return;
        if (!r.firstChild) r.innerHTML = '<div id="ag-hero"></div><div class="ag-two"><div id="ag-fn"></div><div id="ag-tg"></div></div><div id="ag-act"></div><div id="ag-cl"></div><div id="ag-bt"></div>';
        put('ag-hero', hero()); put('ag-fn', features()); put('ag-tg', telegram()); put('ag-cl', clients()); put('ag-bt', bots());
        if (!doc.getElementById('agents-panel')) put('ag-act', actions());
    }

    // ===== Данные =====
    function load() {
        if (!doc.getElementById('ag-root') || !flag()) return;
        var c = cab(), my = ++seq;
        if (S.cab !== c) {
            var m = (c && rd('nr_ag_' + c)) || {};
            S.cab = c; S.feats = m.feats || null; S.mutes = m.mutes || null; S.chans = m.chans || {}; S.bots = m.bots || null; S.clients = m.clients || null; S.errF = S.errM = false; S.act = ''; S.open = '';
            var a = doc.getElementById('ag-act'); if (a) { a.innerHTML = ''; a.__h = ''; }
        }
        paint(); if (!c) return;
        function ok() { return my === seq && cab() === c; }
        call('cabinet-features', { action: 'state', cabinet_id: c }).then(function (o) { if (!ok()) return; if (o.ok && Array.isArray(o.features)) setF(o.features); S.errF = !S.feats; done(); });
        Promise.resolve(db().from('telegram_channel_mutes').select('channel,muted').eq('cabinet_id', c)).then(function (r) { if (!ok()) return; if (r.error) throw r.error; S.errM = false; S.mutes = (r.data || []).filter(function (x) { return x.muted; }).map(function (x) { return x.channel; }); done(); }).catch(function () { if (ok() && !S.mutes) { S.errM = true; paint(); } });
        call('telegram-admin', { action: flag('super') ? 'list' : 'channels' }).then(function (o) { if (!ok()) return; if (o.channels) S.chans = o.channels; if (o.bots) S.bots = o.bots; done(); });
        call('akylai-admin', {}).then(function (o) { if (!ok()) return; if (o.ok && o.cabinets) S.clients = o.cabinets; else if (!S.clients) S.clients = []; done(); });
        function done() { save(); paint(); }
    }
    function setF(l) { S.feats = flag('super') ? l : l.filter(function (f) { return f.agent !== 'Карина'; }); }

    // ===== Действия =====
    var busy = 0;
    function change(key, p, body) {
        var prev = S.feats, c = S.cab; if (!prev) return;
        S.feats = patch(prev, key, p); paint(); busy++;
        call('cabinet-features', Object.assign({ cabinet_id: c, feature: key }, body)).then(function (o) {
            busy--; if (S.cab !== c) return;
            if (o.ok && Array.isArray(o.features)) { if (!busy) setF(o.features); } else { S.feats = prev; fail(); }
            save(); paint();
        });
    }
    function onClick(e) {
        var t = e.target.closest && e.target.closest('#ag-root button, #ag-root [data-ag-cl]'); if (!t) return;
        var v = function (n) { return t.getAttribute('data-ag-' + n); }, on = t.getAttribute('aria-checked') === 'true', k;
        if ((k = v('f'))) change(k, { enabled: !on }, { action: 'set', enabled: !on });
        else if ((k = v('all'))) change('all', { enabled: k === 'on' }, { action: 'set', enabled: k === 'on' });
        else if ((k = v('ch'))) {
            var prev = S.mutes, c = S.cab, d = db(), m = toggleMute(prev, k), mute = m.indexOf(k) >= 0; S.mutes = m; paint();
            var q = d.from('telegram_channel_mutes');
            Promise.resolve(mute ? q.upsert({ cabinet_id: c, channel: k, muted: true, updated_at: new Date().toISOString() }, { onConflict: 'cabinet_id,channel' }) : q.delete().eq('cabinet_id', c).eq('channel', k))
                .then(function (r) { if (r.error) throw r.error; save(); }).catch(function () { if (S.cab === c) { S.mutes = toggleMute(S.mutes, k); paint(); fail(); } });
        } else if ((k = v('bot'))) {
            var set = function (x) { S.bots = S.bots.map(function (b) { return String(b.id) === k ? Object.assign({}, b, { is_enabled: x }) : b; }); paint(); };
            set(!on); call('telegram-admin', { action: on ? 'disable' : 'enable', bot_id: k }).then(function (o) { if (o.ok === false || o.error) { set(on); fail(); } else save(); });
        } else if ((k = v('act'))) {
            S.act = S.act === k ? '' : k;
            doc.querySelectorAll('#ag-act [data-ag-act]').forEach(function (b) { var x = b.getAttribute('data-ag-act') === S.act; b.classList.toggle('on', x); b.setAttribute('aria-expanded', String(x)); });
            var p = doc.getElementById('agents-panel'); p.hidden = !S.act; if (S.act && root.openAgentFn) root.openAgentFn(S.act);
        } else if ((k = v('cl'))) { S.open = S.open === k ? '' : k; paint(); } else if ((k = v('rev'))) { root.showTab('phone-reviews'); if (root.NrPhonePages) root.NrPhonePages.filter(k); } else if (t.hasAttribute('data-ag-retry')) { S.errF = S.errM = false; load(); } else if (t.hasAttribute('data-ag-keys')) {
            root.showTab('settings'); if (root.showSettingsSection) root.showSettingsSection('keys', doc.getElementById('settings-tab-btn-keys'));
        }
    }
    function init() {
        if (!doc.getElementById('ag-root')) return;
        paint();
        doc.addEventListener('click', onClick);
        doc.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-ag-cl]')) { e.preventDefault(); onClick(e); } });
        doc.addEventListener('change', function (e) {
            var k = e.target.getAttribute && e.target.getAttribute('data-ag-pause'), m = Number(e.target.value); if (!k || !m) return;
            change(k, { enabled: true, paused_until: new Date(Date.now() + m * 6e4).toISOString() }, { action: 'pause', minutes: m });
        });
        function here() { var a = doc.querySelector('.tab-content.active'); return !!a && a.id === 'tab-agents'; }
        doc.addEventListener('cabinet-changed', function () { if (here()) setTimeout(load, 0); });
        doc.addEventListener('nr-reviews', function () { if (here()) paint(); });
        setInterval(function () { if (!doc.hidden && !busy && here()) load(); }, 60000);
    }
    var api = { load: load, line: line, isOn: isOn, patch: patch, toggleMute: toggleMute, acts: ACTS };
    root.NrAgents = api; root.loadAgentsPage = load;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
