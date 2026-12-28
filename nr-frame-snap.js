/* Снимок страницы для каркаса (от владельца, 24 декабря 2026: «каркас точь-в-точь как после появления»).
 *
 * Пока человек на странице, запоминаем только ГЕОМЕТРИЮ того, что на экране: панели, карточки, строки, фото, значки.
 * Ни текста, ни цифр, ни картинок в снимке нет. При обновлении nr-frame.js рисует плашки ровно по этим местам.
 * Снимок на вкладку и ширину окна один, последний (то есть с тем подразделом, куда человек и вернётся).
 *
 * Формат: { v, w, h, t (тема), bg, css:[стили панелей], box:[номер стиля,x,y,w,h,низ, ...], bar:[x,y,w,h,радиус,вид, ...] }
 * вид: 0 обычная плашка, 1 выбранная (темнее), +2 держится за низ экрана (меню телефона, низ левого меню). */
(function (root) {
  'use strict';
  var doc = root.document;
  var VER = 1, MAX = 1800, BIG = 9000;
  var SKIP = '#nr-frame,#nr-splash,#nr-bg,#nr-snow,#nr-snow-btn,#toast-wrap,#nr-anim,.nru-toasts,script,style,link,template,noscript,option,[data-nr-blur]';

  function clear(c) { return !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c); }
  function num(v) { return Math.round(parseFloat(v) || 0); }

  /** 2: на экране окно или сам каркас, снимка не будет. 1: страница ещё ждёт цифры, такой снимок годится, только если прошлого нет */
  function busy(pane) {
    if (!pane || doc.getElementById('nr-frame') || doc.getElementById('nr-splash')) return 2;
    var i, r, ov = doc.querySelectorAll('[data-nr-blur], .rnp-settings-overlay.is-open');
    for (i = 0; i < ov.length; i++) if (ov[i].offsetWidth && root.getComputedStyle(ov[i]).visibility !== 'hidden') return 2;
    var bad = pane.querySelectorAll('.nrs-wrap, .nr-skel, .nrs:not(.tm-empty .nrs), [data-nrs],.skel');
    for (i = 0; i < bad.length; i++) { r = bad[i].getBoundingClientRect(); if (r.width > 2 && r.height > 2 && r.top < root.innerHeight && r.bottom > 0) return 1; }
    return 0;
  }

  function shot() {
    var W = root.innerWidth, H = root.innerHeight, css = [], box = [], items = [], layers = [], full = false;
    function styleNo(s) { var i = css.indexOf(s); return i < 0 ? css.push(s) - 1 : i; }
    /** Плашка: обрезаем по видимой области родителей */
    function bar(x, y, x2, y2, r, kind, clip, lay) {
      x = Math.max(x, clip[0]); y = Math.max(y, clip[1]); x2 = Math.min(x2, clip[2]); y2 = Math.min(y2, clip[3]);
      if (x2 - x < 3 || y2 - y < 2) return;
      if (items.length >= MAX) { full = true; return; }
      items.push([Math.round(x), Math.round(y), Math.round(x2 - x), Math.round(y2 - y), r, kind, lay]);
    }
    function text(node, cs, kind, clip, lay) {
      var rg = doc.createRange(); rg.selectNodeContents(node);
      var rs = rg.getClientRects(), th = Math.max(5, Math.round(parseFloat(cs.fontSize) * 0.72));
      for (var i = 0; i < rs.length && i < 4; i++) {
        var r = rs[i]; if (r.width < 3) continue;
        var k = r.height && parseFloat(cs.fontSize) ? th : 8, my = (r.top + r.bottom) / 2;
        bar(r.left, my - k / 2, r.right, my + k / 2, Math.min(6, Math.round(k / 2)), kind, clip, lay);
      }
    }
    function walk(el, clip, lay, low) {
      if (full || el.nodeType !== 1 || el.matches(SKIP)) return;
      var r = el.getBoundingClientRect();
      var cs = root.getComputedStyle(el);
      if (cs.display === 'none') return;
      if (cs.display !== 'contents') {
        if (r.width < 1 && r.height < 1 && cs.overflow !== 'visible') return;
        if (r.width > 0 && r.height > 0 && (r.top >= clip[3] || r.left >= clip[2] || r.bottom <= clip[1] || (r.right <= clip[0] && !(cs.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 2)))) return; // обёртка прокрученной вбок таблицы сама за краем, а её ячейки видны
        if (cs.opacity === '0') return;
      }
      var hid = cs.visibility === 'hidden', tag = el.tagName.toLowerCase();
      if (el.classList.contains('bottom-nav')) low = 2;
      else if (!low && r.top > H - 170 && el.closest('.sidebar-rail, .sidebar-app')) low = 2;
      if (cs.position === 'sticky' || cs.position === 'fixed') { lay = layers.push([r.left, r.top, r.right, r.bottom, num(cs.zIndex), lay, clear(cs.backgroundColor) && !el.classList.contains('bottom-nav')]) - 1; }
      if (el.id === 'tm-ch') { // график терминала: те же столбики, что в его каркасе, а не одна большая плашка
        for (var g = 0, gw = (r.width - 102) / 28; g < 28; g++) bar(r.left + 18 + g * gw, r.bottom - 30 - (r.height - 120) * (24 + ((g * 37 + 11) % 61) * (0.4 + g / 46)) / 100, r.left + 12 + (g + 1) * gw, r.bottom - 30, 4, low, clip, lay);
        return;
      }
      if (!hid && r.width > 0) {
        if (tag === 'img' || tag === 'canvas' || tag === 'video') { bar(r.left, r.top, r.right, r.bottom, Math.min(14, num(cs.borderTopLeftRadius)), low, clip, lay); return; }
        if (tag === 'svg') {
          if (r.width * r.height < 6400) { bar(r.left, r.top, r.right, r.bottom, 5, low, clip, lay); return; }
          var sh = el.querySelectorAll('rect'); for (var s = 0; s < sh.length && s < 80; s++) { var q = sh[s].getBoundingClientRect(); var fc = root.getComputedStyle(sh[s]); if (q.width < 60 && fc.fill !== 'none' && !clear(fc.fill) && fc.opacity !== '0' && fc.fillOpacity !== '0') bar(q.left, q.top, q.right, q.bottom, 3, low, clip, lay); } return;
        }
        var bw = num(cs.borderTopWidth) && !clear(cs.borderTopColor) && num(cs.borderLeftWidth), hasBg = !clear(cs.backgroundColor), grad = cs.backgroundImage.indexOf('gradient') > -1 && cs.backgroundImage.length < 260 ? cs.backgroundImage : '';
        if ((bw || hasBg || grad) && tag !== 'body' && r.width >= 14 && r.height >= 12) {
          var big = r.width * r.height > BIG;
          var st = (hasBg ? 'background-color:' + cs.backgroundColor + ';' : '') + (big && grad ? 'background-image:' + grad + ';' : '') + (bw ? 'border:' + cs.borderTopWidth + ' solid ' + cs.borderTopColor + ';' : '') + 'border-radius:' + (parseFloat(cs.borderTopLeftRadius) > 200 ? '999px' : cs.borderRadius) + ';' + (big && cs.boxShadow !== 'none' && cs.boxShadow.length < 260 ? 'box-shadow:' + cs.boxShadow + ';' : '');
          var x1 = Math.max(r.left, clip[0]), y1 = Math.max(r.top, clip[1]), x2 = Math.min(r.right, clip[2]), y2 = Math.min(r.bottom, clip[3]);
          if (x2 > x1 && y2 > y1 && box.length < 6 * 420) box.push([styleNo(st), Math.round(x1 * 2) / 2, Math.round(y1 * 2) / 2, Math.round((x2 - x1) * 2) / 2, Math.round((y2 - y1) * 2) / 2, low || (y2 >= H - 30 && r.height > H * 0.5 ? 1 : 0), lay]);
        }
        if (tag === 'input' || tag === 'select' || tag === 'textarea') { if (r.width > 40 && el.type !== 'range' && el.type !== 'checkbox') bar(r.left + 12, (r.top + r.bottom) / 2 - 4, Math.min(r.left + 12 + r.width * 0.4, r.right - 8), (r.top + r.bottom) / 2 + 4, 4, low, clip, lay); return; }
      }
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') clip = [Math.max(clip[0], r.left), Math.max(clip[1], r.top), Math.min(clip[2], r.right), Math.min(clip[3], r.bottom)];
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) { if (!hid && n.nodeValue.trim()) text(n, cs, low, clip, lay); } else walk(n, clip, lay, low);
      }
    }
    walk(doc.body, [0, 0, W, H], -1, 0);
    /** Закреплённые шапка и колонки закрывают то, что под ними */
    function inside(lay, l) { while (lay > -1) { if (lay === l) return true; lay = layers[lay][5]; } return false; }
    function covered(x, y, lay) {
      var z = lay > -1 ? layers[lay][4] : -1;
      for (var l = 0; l < layers.length; l++) {
        var L = layers[l]; if (L[6] || inside(lay, l) || inside(l, lay)) continue;
        if (x > L[0] && x < L[2] && y > L[1] && y < L[3] && (L[4] > z || (L[4] === z && l > lay))) return true;
      }
      return false;
    }
    var bars = [], boxes = [];
    items.forEach(function (i) { if (!covered(i[0] + i[2] / 2, i[1] + i[3] / 2, i[6])) bars.push(i[0], i[1], i[2], i[3], i[4], i[5]); });
    box.forEach(function (b) { if (b[3] * b[4] > BIG || !covered(b[1] + b[3] / 2, b[2] + b[4] / 2, b[6])) boxes.push(b[0], b[1], b[2], b[3], b[4], b[5]); });
    var page = root.getComputedStyle(doc.body).backgroundColor; if (clear(page)) page = root.getComputedStyle(doc.documentElement).backgroundColor;
    return { v: VER, w: W, h: H, t: root.NrFrame.theme(), bg: clear(page) ? '' : page, css: css, box: boxes, bar: bars };
  }

  var last = '', lastAt = 0;
  function take(force) {
    try {
      var pane = doc.querySelector('.tab-content.active'); if (!root.NrFrame || !pane || doc.visibilityState === 'prerender') return false;
      var name = pane.id.replace(/^tab-/, ''), title = doc.getElementById('page-title');
      var sign = name + '|' + (title ? title.textContent : '') + '|' + root.innerWidth + '|' + root.innerHeight + '|' + root.NrFrame.theme() + '|' + (doc.documentElement.className || '');
      if (!force && sign === last && Date.now() - lastAt < 120000) return false;
      if ((root.pageYOffset || 0) > 30 || (doc.scrollingElement && doc.scrollingElement.scrollTop > 30)) return false;
      var mc = doc.querySelector('.main-content'); if (mc && mc.scrollTop > 30) return false;
      var b = busy(pane); if (b === 2 || (b === 1 && root.NrFrame.load(name))) return false;
      var s = shot(); if (s.bar.length < 25 * 6) return false;
      root.NrFrame.save(name, s); last = b ? '' : sign; lastAt = Date.now(); return true;
    } catch (e) { return false; }
  }
  var timer = 0;
  function later(ms) {
    clearTimeout(timer);
    timer = setTimeout(function () { (root.requestIdleCallback || function (f) { f(); })(function () { if (!take(false)) { /* ещё грузится: попробуем при следующем действии или уходе */ } }, { timeout: 3000 }); }, ms);
  }
  doc.addEventListener('click', function () { later(2500); }, true);
  root.addEventListener('load', function () { later(6000); setTimeout(function () { take(false); }, 15000); });
  root.addEventListener('pagehide', function () { take(true); });
  doc.addEventListener('visibilitychange', function () { if (doc.visibilityState === 'hidden') take(false); });
  root.NrFrameSnap = { take: take, shot: shot };
})(window);
