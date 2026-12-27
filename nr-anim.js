/* Лёгкие анимации сайта (от владельца, 24 декабря 2026: «анимации при перемещении между вкладок, при клике, при появлении модалок»).
 *
 * ПРАВИЛА: двигаем только opacity, translate и scale (их рисует видеокарта, страница не пересчитывается), не дольше 260 мс,
 * только в ответ на действие человека. Обновление данных в фоне ничего не анимирует. «Уменьшить движение» в системе выключает всё.
 *
 * Устройство файла: ОСНОВА → НАЖАТИЕ → ВКЛАДКИ → ПЕРЕКЛЮЧАТЕЛЬ → СПИСКИ И СТРОКИ → ОКНА. */
(function (root) {
  'use strict';
  var doc = root.document;
  if (!doc || !doc.addEventListener || !root.Element || !Element.prototype.animate || !root.MutationObserver) return;
  var calm = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  /* ───────── ОСНОВА ───────── */
  var OUT = 'cubic-bezier(.22,1,.36,1)';
  function run(el, frames, ms, ease, fill) { try { return el.animate(frames, { duration: ms, easing: ease || OUT, fill: fill || 'none' }); } catch (e) { return null; } }
  /** Видно ли на странице. checkVisibility не заставляет браузер пересчитывать раскладку (на таблице РНП это 40 мс на каждое нажатие). */
  function seen(el) { return !!el && (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0); }
  function solid(c) { return c && c !== 'transparent' && !/rgba\([^)]*,\s*0(\.0\d*)?\)$/.test(c); }
  /** Общий слой для «теней» анимаций: нулевого размера, кликов не ловит */
  function stage() {
    var s = doc.getElementById('nr-anim');
    if (!s) { s = doc.createElement('div'); s.id = 'nr-anim'; s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:10150'; doc.body.appendChild(s); }
    return s;
  }
  function ghost(r, css) {
    var g = doc.createElement('i');
    g.style.cssText = 'position:fixed;display:block;box-sizing:border-box;pointer-events:none;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;' + css;
    stage().appendChild(g); return g;
  }
  function fade(g, a) { if (a) { a.onfinish = a.oncancel = function () { g.remove(); }; } else g.remove(); }

  /* ───────── НАЖАТИЕ: кнопка чуть утопает и пружинит обратно ───────── */
  var PRESS = 'button,[role="button"],[role="tab"],.rail-btn,.nav-item,.nrp-b,.bn-item,#nr-qb a,#nr-tiles a,summary', held = null;
  function release() {
    if (!held) return; var h = held; held = null;
    if (h.a) h.a.cancel(); run(h.el, [{ scale: '.96' }, { scale: '1' }], 220);
  }
  doc.addEventListener('pointerdown', function (e) {
    if (calm.matches || e.button) return;
    var el = e.target && e.target.closest ? e.target.closest(PRESS) : null; if (!el || el.disabled) return;
    if (el.offsetWidth > 420 || el.offsetHeight > 160) return;
    release(); held = { el: el, a: run(el, [{ scale: '1' }, { scale: '.96' }], 80, 'ease-out', 'forwards') };
  }, { passive: true, capture: true });
  ['pointerup', 'pointercancel', 'dragstart', 'blur'].forEach(function (t) { root.addEventListener(t, release, { passive: true, capture: true }); });

  /* ───────── ВКЛАДКИ: страница въезжает с той стороны, куда человек пошёл ───────── */
  var act = 0, dir = [0, 8], from = null;
  function order(pane) { var all = [].slice.call(doc.querySelectorAll('.sidebar-rail .rail-btn[data-tab]')), n = pane.id.replace(/^tab-/, '').replace(/^rnp-.*/, 'rnp'); for (var i = 0; i < all.length; i++) if (all[i].getAttribute('data-tab') === n) return i; return -1; }
  function enter(el, d) { run(el, [{ opacity: 0, translate: d[0] + 'px ' + d[1] + 'px' }, { opacity: 1, translate: '0 0' }], 200); }
  function panes() {
    from = doc.querySelector('.tab-content.active');
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var p = list[i].target;
        if (!p.classList.contains('tab-content') || !p.classList.contains('active') || p === from) continue;
        var was = from; from = p;
        if (calm.matches || Date.now() - act > 1500 || doc.getElementById('nr-frame') || !seen(p)) continue; // первый показ и переходы без человека не анимируем
        var a = was ? order(was) : -1, b = order(p);
        enter(p, dir[0] ? dir : [0, a > -1 && b > -1 && b < a ? -10 : 10]);
        dir = [0, 8]; moved = Date.now();
      }
    }).observe(doc.querySelector('.main-content') || doc.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  var moved = 0;

  /* ───────── ПЕРЕКЛЮЧАТЕЛЬ: выбранная таблетка переезжает, содержимое сдвигается в ту же сторону ───────── */
  var ON = '.on,.active,.is-active,.sel,[aria-selected="true"],[aria-pressed="true"]';
  /** Вкладки, у которых меняется содержимое страницы под ними */
  var TAB = 'button,[role="tab"],[role="button"],a,label', VIEWS = '.nrp-pill,.rnp-vpill,.an2-pill,.nr-gt-g,.nr-gt-s,.nr-gt-tabs,.gs-tabs,#settings-groups';
  function look(el) { var c = root.getComputedStyle(el); return { r: el.getBoundingClientRect(), bg: c.backgroundColor, br: c.borderRadius }; }
  function slide(a, b) {
    var g = ghost(b.r, 'background:' + b.bg + ';border-radius:' + b.br + ';transform-origin:0 0');
    fade(g, run(g, [
      { transform: 'translate(' + (a.r.left - b.r.left) + 'px,' + (a.r.top - b.r.top) + 'px) scale(' + a.r.width / b.r.width + ',' + a.r.height / b.r.height + ')', opacity: 1, easing: OUT },
      { transform: 'none', opacity: 1, offset: 0.72, easing: 'linear' }, { transform: 'none', opacity: 0 }], 250, 'linear'));
  }
  function content(bar, d) {
    var pane = bar.closest('.tab-content.active'), n = 0; if (!pane) return;
    for (var el = bar; el && el !== pane; el = el.parentElement) for (var s = el.nextElementSibling; s && n < 5; s = s.nextElementSibling) if (seen(s) && s.offsetHeight > 60) { n++; enter(s, d); }
  }
  doc.addEventListener('click', function (e) {
    if (!e.isTrusted) return; act = Date.now();
    if (calm.matches) return;
    var b = e.target && e.target.closest ? e.target.closest(TAB) : null, box = b && b.parentElement;
    if (!box || box.children.length < 2 || box.children.length > 14 || b.closest('table,.bottom-nav,[data-nr-blur]') && !b.closest('.nr-gt-g,.nr-gt-s')) return;
    var prev = null, i, k = box.children;
    for (i = 0; i < k.length; i++) if (k[i] !== b && k[i].matches(ON) && k[i].tagName === b.tagName) { if (prev) return; prev = k[i]; }
    if (!prev || b.matches(ON) || !seen(prev)) return;
    var a = look(prev), t = b.getBoundingClientRect(), x = t.left + t.width / 2, y = t.top + t.height / 2;
    if (!solid(a.bg) || Math.abs(a.r.height - t.height) > 12 || Math.abs(a.r.top - t.top) > 60 || a.r.width > 320) return;
    var d = Math.abs(t.top - a.r.top) > 6 ? [0, 8] : [t.left > a.r.left ? 16 : -16, 0], view = !!box.matches(VIEWS), started = Date.now();
    if (view) dir = d;
    root.requestAnimationFrame(function () {
      var now = b.isConnected && seen(b) ? b : null;
      if (!now) { var at = doc.elementFromPoint(x, y); now = at && at.closest ? at.closest(TAB) : null; } // переключатель перерисовали: берём новую кнопку на том же месте
      if (view) dir = [0, 8];
      if (now && now.matches(ON) && !(prev.isConnected && seen(prev) && prev.matches(ON))) { var z = look(now); z.bg = a.bg; if (z.r.width < 320) slide(a, z); } // цвет берём у прошлой: у новой он ещё проявляется
      else return;
      if (view && moved < started && now.closest('.tab-content.active')) content(now.parentElement, d);
    });
  }, true);

  /* ───────── СПИСКИ И СТРОКИ: то, что открылось от нажатия, выходит из-под своей кнопки. Перерисовка данных это не трогает ───────── */
  var DROP = '.nrob-menu,.gs-menu,.nr-rail-pop,.tkb-pop,#ss-menu,.nh-pop,.rnp-note-pop,.nrt-pop,.ru-pop,.ru-gmenu,.rnp-gh-pop,.rnp-ctx-menu,.ads-hq-cols-pop,.ads-hq-when-pop,.ggx-dd,#date-picker,.cabinet-dropdown-menu,.adm-det,.mk-in,details>:not(summary)';
  // Живые списки по имени класса: браузер помнит их сам, всю страницу на каждое нажатие не просматриваем
  var LIVE = DROP.split(',').map(function (s) { return s[0] === '.' ? doc.getElementsByClassName(s.slice(1)) : s[0] === '#' ? { id: s.slice(1) } : { tag: doc.getElementsByTagName('details') }; });
  function shown(e) { return seen(e) && root.getComputedStyle(e).visibility !== 'hidden'; }
  function drops() {
    var out = [];
    LIVE.forEach(function (l) {
      if (l.id) { var x = doc.getElementById(l.id); if (x && shown(x)) out.push(x); return; }
      if (l.tag) { [].forEach.call(l.tag, function (d) { if (d.open) [].forEach.call(d.children, function (c) { if (c.tagName !== 'SUMMARY' && shown(c)) out.push(c); }); }); return; }
      for (var i = 0; i < l.length; i++) if (shown(l[i])) out.push(l[i]);
    });
    return out;
  }
  doc.addEventListener('click', function (e) {
    if (!e.isTrusted || calm.matches) return;
    var was = drops(), cnt = {}; was.forEach(function (x) { cnt[x.className] = (cnt[x.className] || 0) + 1; });
    root.requestAnimationFrame(function () {
      drops().forEach(function (x) {
        if (was.indexOf(x) > -1) return;
        if (cnt[x.className] > 0) { cnt[x.className]--; return; } // тот же список, просто перерисован
        if (x.getAnimations && x.getAnimations().length) return;
        run(x, [{ opacity: 0, translate: '0 -6px' }, { opacity: 1, translate: '0 0' }], 180);
      });
    });
  }, true);

  /* ───────── ОКНА: фон проявляется (nr-mono.css, nra-fade), окно чуть всплывает, при закрытии мягко гаснет ───────── */
  var open = [];
  function win(layer) { for (var i = 0, k = layer.children; i < k.length; i++) if (seen(k[i]) && k[i].offsetWidth > 120 && k[i].offsetHeight > 60) return k[i]; return null; }
  function measure() { open.forEach(function (o) { var w = win(o.el); if (w) { o.w = look(w); } }); }
  function check() {
    open = open.filter(function (o) {
      if (o.el.isConnected && seen(o.el) && root.getComputedStyle(o.el).visibility !== 'hidden') return true;
      o.mo.disconnect(); closing(o); return false;
    });
  }
  function closing(o) {
    if (calm.matches || open.some(function (x) { return x !== o && seen(x.el); })) return; // сразу открылось другое окно: гасить нечего
    var all = { left: 0, top: 0, width: root.innerWidth, height: root.innerHeight };
    var g = ghost(all, 'background:' + (solid(o.bg) ? o.bg : 'rgba(0,0,0,.35)')); fade(g, run(g, [{ opacity: 1 }, { opacity: 0 }], 150, 'ease-out'));
    if (o.w && o.w.r.width) { var w = ghost(o.w.r, 'border-radius:' + o.w.br + ';background:' + o.w.bg); fade(w, run(w, [{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.97' }], 130, 'ease-out')); }
  }
  doc.addEventListener('animationstart', function (e) {
    if (e.animationName !== 'nra-fade' || root.getComputedStyle(e.target).visibility === 'hidden') return;
    var el = e.target; if (open.some(function (o) { return o.el === el; })) return;
    var w = win(el), o = { el: el, bg: root.getComputedStyle(el).backgroundColor, w: w ? look(w) : null };
    o.mo = new MutationObserver(check);
    o.mo.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] }); if (el.parentNode) o.mo.observe(el.parentNode, { childList: true });
    open.push(o);
    if (w && !calm.matches && !(w.getAnimations && w.getAnimations().length)) run(w, [{ opacity: 0, translate: '0 14px', scale: '.965' }, { opacity: 1, translate: '0 0', scale: '1' }], 240);
  }, true);
  ['pointerdown', 'keydown'].forEach(function (t) { doc.addEventListener(t, function () { if (open.length) measure(); }, { passive: true, capture: true }); });

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', panes); else panes();
  root.NrAnim = { enter: enter, slide: slide };
})(window);
