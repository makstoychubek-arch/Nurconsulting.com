/* Прогрев вкладок (владелец, 22 декабря 2026: «чтобы окна долго не грузились при заходе первым»).
 * Дашборд показан, база свободна: по одному, в простое, готовим данные остальных вкладок в память устройства,
 * и первое открытие вкладки идёт сразу с цифрами. Работы строго по очереди, чтобы не нагружать базу.
 * Новая вкладка: NrWarm.add('имя', (sb, cab) => Promise, () => можно ли). Каждая работа раз в 10 минут на кабинет. */
(function (root) {
    'use strict';
    var START = 9000, GAP = 700, EVERY = 600000;
    var jobs = [], at = {}, timer = 0, running = false, env = function () { return null; };

    function add(name, run, can) { jobs.push({ name: name, run: run, can: can }); }
    /** Экономия трафика и фоновая вкладка браузера: не прогреваем. */
    function allowed() {
        try { if (root.navigator && root.navigator.connection && root.navigator.connection.saveData) return false; } catch (e) { /* ок */ }
        return !(root.document && root.document.hidden);
    }
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function idle() { return new Promise(function (r) { if (root.requestIdleCallback) root.requestIdleCallback(r, { timeout: 3000 }); else setTimeout(r, 50); }); }

    async function run() {
        if (running) return;
        running = true;
        try {
            for (var i = 0; i < jobs.length; i++) {
                var j = jobs[i], e = env(); if (!e || !e.cab || !e.sb || !allowed()) return;
                var k = j.name + '|' + e.cab;
                if (at[k] && Date.now() - at[k] < EVERY) continue;
                await idle();
                try { if (j.can && !j.can()) continue; at[k] = Date.now(); await j.run(e.sb, e.cab); }
                catch (x) { if (root.console) console.warn('[nr-warm] ' + j.name, x && x.message); }
                await wait(GAP);
            }
        } finally { running = false; }
    }
    function soon(ms) { clearTimeout(timer); timer = setTimeout(run, ms == null ? START : ms); }
    /** getEnv() → {sb, cab}: база и выбранный кабинет на момент запуска. */
    function start(getEnv) {
        env = getEnv; soon();
        if (root.document) root.document.addEventListener('cabinet-changed', function () { soon(5000); });
    }
    var api = { add: add, start: start, run: run, _at: at };
    root.NrWarm = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
