/* «Логистика → Задачи» (ТЗ владельца, 16 декабря 2026, функция 3 из 6): утечки, найденные правилами, как задачи.
   Правила считает база (leak_findings / leak_scan раз в сутки): выкуп упал, ДРР выше лимита, остатка мало, новый штраф.
   Одна проблема на артикул = одна открытая задача. Статусы: new / work / done. Через 7 дней после «готово» база пишет, что стало с метрикой. */
(function (root) {
    'use strict';
    var doc = root.document;
    var KIND = { buyout: 'Выкуп', drr: 'ДРР', stock: 'Остаток', penalty: 'Штраф' };
    var ST = { new: 'Новая', work: 'В работе', done: 'Готово' };
    var S = { host: null, sb: null, cab: '', rows: null, f: 'open', busy: false };

    function num(v) { var n = +v; return isFinite(n) ? n : 0; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
    function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* без памяти */ } }

    /** Итоги: открытые (new+work) и их потери, просроченные, закрытые. */
    function summary(rows, today) {
        var o = { open: 0, loss: 0, late: 0, done: 0, byKind: {} };
        (rows || []).forEach(function (r) {
            if (r.status === 'done') { o.done++; return; }
            o.open++; o.loss += num(r.loss);
            if (r.due && today && String(r.due) < today) o.late++;
            o.byKind[r.kind] = (o.byKind[r.kind] || 0) + 1;
        });
        return o;
    }
    /** Фильтр и порядок: сверху самые дорогие потери; просроченные помечаются. */
    function visible(rows, f) {
        var a = (rows || []).filter(function (r) { return f === 'all' ? true : f === 'done' ? r.status === 'done' : r.status !== 'done'; });
        return a.sort(function (x, y) { return num(y.loss) - num(x.loss); });
    }
    function nextStatus(s) { return s === 'new' ? 'work' : s === 'work' ? 'done' : 'new'; }
    /** Что стало с метрикой через 7 дней после «готово» (metric_after против metric): текст или ''. */
    function followUp(r) {
        if (r.status !== 'done' || r.metric_after == null || r.metric == null) return '';
        var was = num(r.metric), now = num(r.metric_after);
        var better = r.kind === 'buyout' ? now > was : now < was;
        if (r.kind === 'stock') better = now > was;
        return (better ? 'Стало лучше: ' : 'Не изменилось: ') + was + ' → ' + now;
    }
    function today() { return new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10); }

    function paint() {
        var h = S.host; if (!h) return;
        var hd = '<div class="fz-hd"><div class="fz-t">Задачи по утечкам</div><span class="tk-act"><button type="button" class="tk-scan">Проверить сейчас</button><button type="button" class="fz-q" aria-label="Как это работает">?</button></span></div>';
        if (!S.rows) { h.innerHTML = hd + (root.NrSk && root.NrSk.list ? root.NrSk.list(6) : ''); return; }
        var sm = summary(S.rows, today()), list = visible(S.rows, S.f);
        var cards = '<div class="fz-cards"><button type="button" class="fz-c' + (S.f === 'open' ? ' on' : '') + '" data-f="open"><span>Открытые задачи</span><b>' + sm.open + '</b><em>' + (sm.late ? sm.late + ' просрочено' : 'без просрочек') + '</em></button>' +
            '<div class="fz-c tk-sum"><span>Потери в открытых</span><b>' + nf(sm.loss) + '</b><em>сом, оценка</em></div>' +
            '<div class="fz-c tk-sum"><span>По типам</span><b>' + Object.keys(KIND).map(function (k) { return (sm.byKind[k] || 0); }).join(' · ') + '</b><em>выкуп · ДРР · остаток · штраф</em></div>' +
            '<button type="button" class="fz-c' + (S.f === 'done' ? ' on' : '') + '" data-f="done"><span>Готово</span><b>' + sm.done + '</b><em>с проверкой через 7 дней</em></button></div>';
        var t = today();
        var body = list.length ? list.map(function (r) {
            var late = r.status !== 'done' && r.due && String(r.due) < t;
            return '<tr data-id="' + esc(r.id) + '"><td class="fz-n"><b>' + esc(r.title) + '</b><small>' + esc(r.detail) + (followUp(r) ? ' · ' + esc(followUp(r)) : '') + '</small></td><td>' + esc(KIND[r.kind] || r.kind) + '</td><td><b>' + nf(r.loss) + '</b></td>' +
                '<td class="tk-as"><input class="tk-in" value="' + esc(r.assignee) + '" placeholder="кто" aria-label="Ответственный"></td><td' + (late ? ' class="tk-late"' : '') + '>' + esc(String(r.due || '').slice(5).split('-').reverse().join('.')) + '</td>' +
                '<td><button type="button" class="tk-st" data-s="' + esc(r.status) + '">' + esc(ST[r.status] || r.status) + '</button></td></tr>';
        }).join('') : '<tr><td colspan="6" class="fz-empty">' + (S.f === 'done' ? 'Закрытых задач пока нет' : 'Открытых задач нет') + '</td></tr>';
        h.innerHTML = hd + cards + '<div class="fz-tw"><table class="fz-tb"><thead><tr><th>Что случилось</th><th>Тип</th><th>Потери, сом</th><th>Ответственный</th><th>Срок</th><th>Статус</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
            '<div class="fz-note">Только Wildberries. Проверка раз в сутки, одна проблема на артикул = одна задача. Порог выкупа 5 п.п., ДРР 25%, запас 7 дней, штраф от 300 сом за 3 дня.</div>';
    }
    function help() {
        var ov = doc.createElement('div'); ov.className = 'gpl-ov'; ov.setAttribute('data-nr-blur', '');
        ov.innerHTML = '<div class="gpl-md" style="width:min(720px,100%)"><div class="gpl-mh"><b>Как это работает</b><button type="button" class="gpl-x" aria-label="Закрыть">×</button></div><div class="gpl-mb"><div class="nlk-how">' +
            '<p><b>Что показывает.</b> Артикулы, где сейчас теряются деньги. Раз в сутки база проверяет четыре правила и сама заводит задачу; пока она открыта, второй такой же не будет.</p>' +
            '<p><b>Правила.</b> Выкуп за 14 дней ниже предыдущих 14 больше чем на 5 п.п. (от 20 заказов в каждом). ДРР за 7 дней выше 25% при рекламе от 3 000. Остатка меньше чем на 7 дней при 7+ заказах за неделю. Штрафы от 300 сом за 3 дня.</p>' +
            '<p><b>Потери.</b> Выкуп: упавшие выкупы × средняя цена. ДРР: реклама сверх лимита. Остаток: недостающие дни × заказы в день × цена. Штраф: сумма штрафов.</p>' +
            '<p><b>Пример.</b> Выкуп 72% → 61% при 100 заказах и цене 1 500: 11 выкупов × 1 500 = 16 500 сом.</p>' +
            '<p><b>Что делать.</b> Нажать статус («Новая» → «В работе» → «Готово»), вписать ответственного. Через 7 дней после «готово» в строке появится, что стало с метрикой.</p></div></div></div>';
        doc.body.appendChild(ov);
        var close = function () { ov.remove(); };
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); }); ov.querySelector('.gpl-x').addEventListener('click', close);
    }
    async function load() {
        if (!S.sb || !S.cab) return;
        var key = 'nr_tk_v1_' + S.cab, cab = S.cab;
        if (!S.rows) { S.rows = rd(key); paint(); }
        try {
            var r = await S.sb.from('leak_tasks').select('*').eq('cabinet_id', cab).order('created_at', { ascending: false }).limit(300);
            if (cab !== S.cab) return;
            if (r.error) throw r.error;
            S.rows = r.data || []; wr(key, S.rows); paint();
        } catch (e) { if (root.console) console.warn('[nr-tasks]', e && e.message); if (!S.rows) S.host.innerHTML = '<div class="fz-hd"><div class="fz-t">Задачи по утечкам</div></div><div class="fz-empty">Не получилось загрузить. <button type="button" class="fz-retry">Повторить</button></div>'; }
    }
    /** Оптимистично: строка меняется сразу, база в фоне, при ошибке откат и короткое сообщение. */
    async function patch(id, fields) {
        var row = (S.rows || []).filter(function (r) { return r.id === id; })[0]; if (!row) return;
        var old = {}; Object.keys(fields).forEach(function (k) { old[k] = row[k]; row[k] = fields[k]; });
        if (fields.status) row.done_at = fields.status === 'done' ? new Date().toISOString() : null;
        paint();
        var upd = Object.assign({}, fields); if (fields.status) upd.done_at = row.done_at;
        try { var r = await S.sb.from('leak_tasks').update(upd).eq('id', id); if (r.error) throw r.error; wr('nr_tk_v1_' + S.cab, S.rows); }
        catch (e) { Object.keys(old).forEach(function (k) { row[k] = old[k]; }); paint(); if (root.NrUi && root.NrUi.toast) root.NrUi.toast({ title: 'Не сохранилось, повторите', type: 'warning' }); }
    }
    async function scan() {
        if (S.busy) return; S.busy = true;
        var b = S.host.querySelector('.tk-scan'); if (b) b.textContent = 'Проверяю…';
        try { var r = await S.sb.rpc('leak_scan', { p_cabinet: S.cab }); if (r.error) throw r.error; await load(); }
        catch (e) { if (root.NrUi && root.NrUi.toast) root.NrUi.toast({ title: 'Проверка не удалась, повторите', type: 'warning' }); }
        S.busy = false; var b2 = S.host.querySelector('.tk-scan'); if (b2) b2.textContent = 'Проверить сейчас';
    }
    function show(o) {
        var same = S.host === o.host && S.cab === o.cabinetId;
        S.host = o.host; S.sb = o.supabase; if (S.cab !== o.cabinetId) { S.cab = o.cabinetId; S.rows = null; }
        if (!S.host.__tk) {
            S.host.__tk = true;
            S.host.addEventListener('click', function (e) {
                if (e.target.closest('.fz-q')) return help();
                if (e.target.closest('.tk-scan')) return scan();
                if (e.target.closest('.fz-retry')) { S.rows = null; paint(); return load(); }
                var st = e.target.closest('.tk-st'); if (st) return patch(st.closest('tr').getAttribute('data-id'), { status: nextStatus(st.getAttribute('data-s')) });
                var c = e.target.closest('.fz-c[data-f]'); if (c) { S.f = c.getAttribute('data-f'); paint(); }
            });
            S.host.addEventListener('change', function (e) {
                var i = e.target.closest('.tk-in'); if (i) patch(i.closest('tr').getAttribute('data-id'), { assignee: i.value.trim() });
            });
        }
        if (!same || !S.rows) paint();
        load();
    }
    var api = { show: show, summary: summary, visible: visible, nextStatus: nextStatus, followUp: followUp, _S: S };
    root.NrTasks = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
