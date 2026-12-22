/* Каркас страницы с первого кадра (от владельца, 21 декабря 2026, макет «Каркасы страниц», «делай»).
 *
 * Что это: вместо заставки с логотипом при заходе и жёстком обновлении показываем точный каркас той страницы,
 * на которую человек идёт: меню, шапку, вкладки, места под фото, шапку таблицы, строки. Всё плашки с бликом 1,5 с.
 *
 * ПРАВИЛО ЖИЗНИ: каркас целиком лежит внутри одного корневого элемента (#nr-frame), поэтому удаляется вместе с ним
 * одним `remove()`. Ничего не остаётся в разметке страницы, стили лежат в <style id="nr-frame-css"> и уходят следом.
 * Новый каркас: добавить функцию в PAGES и строку в KIND. Больше нигде ничего не трогаем.
 *
 * Устройство файла: ТЕМА → ПРИМИТИВЫ → ЧАСТИ → ОБОЛОЧКА → СТРАНИЦЫ → ВЫБОР → ПУБЛИЧНЫЙ API. */
(function (root) {
  'use strict';
  var doc = root.document;

  /* ───────── ТЕМА ───────── */
  var THEME = {
    dark:  { page: '#0b0b0c', rail: '#121213', panel: '#2f302c', line: '#44453f', sk: '#3c3d38', sh: '#4c4d47', ink: '#f2f1ec' },
    light: { page: '#f1f1ef', rail: '#ffffff', panel: '#ffffff', line: '#dcdcd8', sk: '#e6e6e2', sh: '#f6f6f3', ink: '#111111' }
  };
  /** Меню слева закреплено тонким столбиком (nr_rail_min=1), как у настоящего меню */
  function isThin() { try { return root.localStorage.getItem('nr_rail_min') === '1'; } catch (e) { return false; } }
  function isDark() { try { return root.localStorage.getItem('nr_theme') !== 'ios'; } catch (e) { return true; } }

  /* ───────── ПРИМИТИВЫ ───────── */
  function px(v) { return typeof v === 'number' ? v + 'px' : (v || '100%'); }
  /** Плашка: ширина, высота, класс (r — круглая, pill — таблетка) */
  function sk(w, h, cls) { return '<i class="f-sk' + (cls ? ' ' + cls : '') + '" style="width:' + px(w) + ';height:' + px(h == null ? 12 : h) + '"></i>'; }
  function many(n, fn) { var o = ''; for (var i = 0; i < n; i++) o += fn(i); return o; }
  function box(cls, inner, style) { return '<div class="' + cls + '"' + (style ? ' style="' + style + '"' : '') + '>' + inner + '</div>'; }

  /* ───────── ЧАСТИ (общие кирпичи страниц) ───────── */
  var PART = {
    /** Шапка страницы: заголовок слева, таблетки справа */
    head: function (pills) { return box('f-hd', sk(190, 30) + '<span class="f-sp"></span>' + many(pills, function (i) { return sk(i === 0 ? 150 : 110, 32, 'pill'); })); },
    /** Панель вкладок-значков, как в РНП */
    tabs: function (n) { return box('f-tabs', many(n, function (i) { return sk(i ? 38 : 44, 28, 'pill' + (i ? '' : ' on')); })); },
    /** Полоса карточек-показателей */
    kpis: function (n, h) { return box('f-row f-kp', many(n, function () { return box('f-card', sk('45%', 9) + sk('70%', h || 26) + sk('30%', 10)); })); },
    /** Шапка таблицы + строки; first — ширина первой колонки */
    table: function (rows, cols, first, opt) {
      opt = opt || {};
      var tpl = 'grid-template-columns:' + first + ' repeat(' + cols + ',minmax(0,1fr))';
      var o = box('f-tr f-th', many(cols + 1, function () { return sk('55%', 9); }), tpl);
      o += many(rows, function (r) {
        return box('f-tr', (opt.photo ? box('f-cellph', sk(40, 54) + box('f-col', sk('70%', 11) + sk('45%', 9))) : sk('72%', 11)) + many(cols, function (c) { return sk((50 + ((r * 7 + c * 13) % 40)) + '%', 11); }), tpl);
      });
      return box('f-tbl', o);
    },
    /** Ряд фото 3:4 с подписью */
    photos: function (n, w) { return box('f-row f-ph', many(n, function () { return box('f-col', sk(w || 54, (w || 54) * 4 / 3) + sk(44, 8)); })); },
    /** Карточка-список: ряд из фото и текста */
    item: function () { return box('f-card f-itm', sk(88, 118) + sk(88, 118) + box('f-col f-grow', sk('40%', 16) + sk('24%', 10) + box('f-row', many(4, function () { return sk('100%', 42); })))); },
    /** Колонки доски задач */
    board: function () { return box('f-row f-bd', many(4, function (i) { return box('f-card f-bcol', sk('45%', 12) + many(3 - (i % 2), function () { return box('f-card f-bc', sk('90%', 11) + sk('60%', 9) + box('f-row', sk(40, 14) + sk(40, 14))); })); })); },
    /** Форма из карточек */
    form: function (n) { return box('f-col f-grow', many(n, function () { return box('f-card', sk('30%', 11) + sk('100%', 38) + sk('100%', 38)); })); },
    /** Строка подключений */
    conns: function (n) { return box('f-col f-grow', many(n, function () { return box('f-card f-conn', sk(42, 42) + box('f-col f-grow', sk('40%', 12) + sk('70%', 9)) + sk(60, 28, 'pill')); })); },
    /** Столбики графика */
    chart: function (n, h) { return box('f-chart', many(n, function (i) { return '<i class="f-sk" style="height:' + (30 + ((i * 37 + 11) % 61)) + '%"></i>'; }), 'height:' + (h || 130) + 'px'); }
  };

  /* ───────── ОБОЛОЧКА: меню слева + основной блок ───────── */
  function shell(content) {
    var rail = '<aside class="f-rail">' + sk(120, 30) + many(6, function (i) { return box('f-it' + (i === 1 ? ' on' : ''), sk(18, 18) + sk(70, 10)); }) + '<span class="f-sp"></span>' + box('f-it', sk(28, 28, 'r') + sk(60, 10)) + '</aside>';
    return rail + '<main class="f-main">' + content + '</main>';
  }

  /* ───────── СТРАНИЦЫ: что внутри основного блока ───────── */
  var PAGES = {
    dashboard: function () {
      var quick = box('f-card f-qb', many(12, function () { return sk('100%', 44); }));
      if (typeof window !== 'undefined' && window.innerWidth > 768) return PART.head(3) + box('f-row f-grow0', box('f-card f-big', sk('40%', 10) + sk('70%', 44) + PART.chart(28, 300)) + box('f-hub', many(6, function () { return box('f-card', sk('40%', 9) + sk('60%', 24) + sk('90%', 8)); }))) + box('f-row f-grow0', box('f-card f-big', sk('30%', 10) + PART.chart(28, 170)) + quick) + box('f-card', sk('20%', 10) + PART.chart(12, 150));
      return PART.head(3) +
        PART.kpis(4, 30) +
        box('f-row f-grow0', box('f-card f-big', sk('30%', 10) + PART.chart(28, 170)) + quick) +
        box('f-row f-kp', many(6, function () { return box('f-card', sk('40%', 9) + sk('60%', 22) + sk('90%', 8)); })) +
        box('f-row', box('f-card f-big', sk('26%', 10) + many(5, function () { return box('f-row f-li', sk(28, 28) + sk('100%', 10) + sk(60, 10)); })) + box('f-card f-big', sk('26%', 10) + many(5, function () { return box('f-row f-li', sk(28, 28) + sk('100%', 10) + sk(60, 10)); })));
    },
    rnp: function () {
      return PART.head(4) + box('f-row f-bar', PART.tabs(4) + PART.photos(10, 40)) + PART.table(12, 10, '170px');
    },
    advertising: function () {
      return PART.head(4) + PART.tabs(4) + PART.kpis(5, 24) +
        box('f-row f-bar', sk(110, 34, 'pill') + sk(110, 34, 'pill') + sk('100%', 34, 'pill')) +
        PART.table(7, 6, '2.4fr', { photo: true });
    },
    abtests: function () {
      return PART.head(1) + PART.tabs(2) + box('f-row f-bar', sk(150, 38, 'pill') + sk(120, 34, 'pill') + sk(230, 30, 'pill')) + PART.item() + PART.item();
    },
    tasks: function () { return PART.head(1) + PART.tabs(1) + PART.board(); },
    analytics: function () {
      return PART.head(2) + PART.tabs(3) + box('f-row f-bar', sk(180, 34, 'pill') + many(8, function () { return sk(30, 42); })) + PART.table(10, 8, '170px', { photo: true });
    },
    settings: function () {
      return PART.head(1) + box('f-tabs', many(4, function (i) { return sk(96, 28, 'pill' + (i ? '' : ' on')); })) +
        box('f-row f-top0', PART.form(4) + PART.conns(4));
    },
    generic: function () { return PART.head(2) + PART.tabs(3) + PART.kpis(4, 24) + PART.table(8, 6, '2fr'); }
  };

  /* ───────── ВЫБОР: какая вкладка какой каркас получает ───────── */
  var KIND = {
    dashboard: 'dashboard', rnp: 'rnp', 'rnp-settings': 'rnp', 'rnp-planfact': 'rnp', 'rnp-planning': 'rnp',
    advertising: 'advertising', 'ab-testing': 'abtests', 'goods-groups': 'tasks', logistics: 'tasks',
    analytics: 'analytics', settings: 'settings', 'content-factory': 'generic', agents: 'generic', tariffs: 'settings'
  };
  var ALIAS = { cost: 'goods-groups', advertising: 'advertising', ads: 'advertising' };
  function currentPane() {
    var t = null;
    try {
      t = new URLSearchParams(root.location.search).get('tab') || root.localStorage.getItem('nr_active_tab');
    } catch (e) { /* без памяти */ }
    t = (t && ALIAS[t]) || t || 'dashboard';
    return KIND[t] ? t : 'generic-' + t;
  }
  function kindOf(pane) { return KIND[pane] || 'generic'; }

  /* ───────── СТИЛИ (один блок, уходит вместе с каркасом) ───────── */
  function css(t, thin) {
    var P = THEME[t];
    return '#nr-frame{position:fixed;inset:0;z-index:2147483000;display:grid;grid-template-columns:' + (thin ? 64 : 184) + 'px minmax(0,1fr);gap:12px;padding:12px;background:' + P.page + ';color:' + P.ink + ';transition:opacity .2s ease;overflow:hidden}' +
      '#nr-frame.o{opacity:0;pointer-events:none}#nr-frame *{box-sizing:border-box}' +
      '#nr-frame .f-rail{background:' + P.rail + ';border-radius:26px;padding:18px 14px;display:flex;flex-direction:column;gap:12px}' +
      '#nr-frame .f-rail>.f-sk:first-child{' + (thin ? 'width:34px!important;height:34px!important' : '') + '}#nr-frame .f-it{' + (thin ? 'justify-content:center;padding:0;' : '') + 'display:flex;gap:12px;align-items:center;height:34px;padding:0 10px;border-radius:14px}#nr-frame .f-it.on{background:' + P.panel + '}' +
      (thin ? '#nr-frame .f-it .f-sk:nth-child(2){display:none}#nr-frame .f-rail{padding:18px 10px;align-items:center}' : '') + '#nr-frame .f-main{background:' + P.panel + ';border-radius:26px;padding:18px 22px;display:flex;flex-direction:column;gap:14px;min-width:0;overflow:hidden}' +
      '#nr-frame .f-sk{display:block;flex:0 1 auto;min-width:0;position:relative;overflow:hidden;background:' + P.sk + ';border-radius:8px;max-width:100%}' +
      '#nr-frame .f-sk::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 20%,' + P.sh + ' 50%,transparent 80%);transform:translateX(-100%);animation:nrfSh 1.5s infinite}' +
      '#nr-frame .f-sk.pill{border-radius:999px}#nr-frame .f-sk.r{border-radius:50%}#nr-frame .f-sk.on{background:' + P.ink + ';opacity:.14}' +
      '@keyframes nrfSh{to{transform:translateX(100%)}}' +
      '#nr-frame .f-sp{flex:1}#nr-frame .f-grow{flex:1;min-width:0}#nr-frame .f-grow0{flex:none}' +
      '#nr-frame .f-hd{display:flex;align-items:center;gap:10px;flex:none}' +
      '#nr-frame .f-tabs{display:flex;gap:4px;border:1px solid ' + P.line + ';border-radius:999px;padding:4px;width:max-content;flex:none}' +
      '#nr-frame .f-row{display:flex;gap:10px;min-width:0;flex:none}#nr-frame .f-row>.f-card{flex:1;min-width:0}' +
      '#nr-frame .f-col{display:flex;flex-direction:column;gap:7px;min-width:0}' +
      '#nr-frame .f-card{border:1px solid ' + P.line + ';border-radius:22px;padding:14px;display:flex;flex-direction:column;gap:10px;min-width:0}' +
      '#nr-frame .f-big{flex:3}#nr-frame .f-qb{flex:1;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}' +
      '#nr-frame .f-chart{display:flex;align-items:flex-end;gap:5px;width:100%}#nr-frame .f-chart .f-sk{flex:1;border-radius:5px 5px 0 0}' +
      '#nr-frame .f-li{align-items:center}#nr-frame .f-bar{align-items:center}' +
      '#nr-frame .f-itm{flex-direction:row;align-items:center;gap:14px;flex:none}' +
      '#nr-frame .f-bd{flex:1;align-items:flex-start}#nr-frame .f-bd>.f-bcol{border-radius:18px}#nr-frame .f-bc{padding:10px;border-radius:14px;gap:8px}' +
      '#nr-frame .f-top{align-items:center}#nr-frame .f-top0{flex:1;align-items:flex-start}#nr-frame .f-sum{flex:none;width:200px}' +
      '#nr-frame .f-conn{flex-direction:row;align-items:center}' +
      '#nr-frame .f-tbl{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column}' +
      '#nr-frame .f-tr{display:grid;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid ' + P.line + '}#nr-frame .f-th{border-bottom-color:' + P.ink + '}' +
      '#nr-frame .f-cellph{display:flex;gap:10px;align-items:center}' +
      '@media (prefers-reduced-motion:reduce){#nr-frame .f-sk::after{animation:none}}' +
      '@media (max-width:760px){#nr-frame{grid-template-columns:1fr;padding:calc(env(safe-area-inset-top,0px) + 8px) 10px 10px}#nr-frame .f-rail{display:none}#nr-frame .f-hd .pill:nth-child(n+4){display:none}#nr-frame .f-hd .f-sk:first-child{width:46%!important}#nr-frame .f-main{padding:14px;border-radius:22px}#nr-frame .f-row{flex-wrap:wrap}#nr-frame .f-row>.f-card{flex:1 1 44%}#nr-frame .f-qb,#nr-frame .f-ph,#nr-frame .f-itm .f-sk:nth-child(2){display:none}#nr-frame .f-tr{grid-template-columns:1.6fr 1fr 1fr!important}#nr-frame .f-tr>:nth-child(n+4){display:none}#nr-frame .f-big{flex:1 1 100%}}';
  }

  /* ───────── ПУБЛИЧНЫЙ API ───────── */
  /** HTML каркаса для вкладки (pane); без аргумента берётся текущая */
  function html(pane) { return shell(PAGES[kindOf(pane || currentPane())]()); }
  /** Ставит каркас на экран (корень #nr-frame + <style>); возвращает { el, hide }. hide() убирает всё сразу. */
  function mount(pane) {
    if (doc.getElementById('nr-frame')) return null;
    var st = doc.createElement('style'); st.id = 'nr-frame-css'; st.textContent = css(isDark() ? 'dark' : 'light', isThin());
    var el = doc.createElement('div'); el.id = 'nr-frame'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = html(pane);
    (doc.head || doc.documentElement).appendChild(st); doc.documentElement.appendChild(el);
    var gone = false;
    function hide() {
      if (gone) return; gone = true; el.classList.add('o');
      setTimeout(function () { el.remove(); st.remove(); }, 400);
    }
    return { el: el, hide: hide };
  }
  var API = { mount: mount, html: html, pane: currentPane, kind: kindOf, PAGES: PAGES, KIND: KIND };
  root.NrFrame = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
