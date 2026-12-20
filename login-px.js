/* Фон страницы входа: ночной лес с северным сиянием из квадратных «пикселей» (как в Майнкрафте).
 * Рисуется на холсте #px-bg в маленьком разрешении и растягивается без сглаживания. Структура: ГЕНЕРАТОР → ЭЛЕМЕНТЫ СЦЕНЫ → ОТРИСОВКА. */
(function () {
  'use strict';
  var cv = document.getElementById('px-bg'); if (!cv) return;
  var cx = cv.getContext('2d');

  /* ГЕНЕРАТОР: детерминированные случайные числа, чтобы сцена не «дрожала» при перерисовке */
  function rnd(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  /* ЭЛЕМЕНТЫ СЦЕНЫ: каждая функция рисует один слой в клетках */
  function px(x, y, c) { cx.fillStyle = c; cx.fillRect(x, y, 1, 1); }
  function sky(cols, rows) {
    for (var y = 0; y < rows; y++) {
      var k = Math.floor(y / rows * 14) / 14;
      for (var x = 0; x < cols; x++) px(x, y, 'rgb(' + (6 + k * 14 | 0) + ',' + (10 + k * 30 | 0) + ',' + (22 + k * 40 | 0) + ')');
    }
  }
  function aurora(cols, rows, R) {
    var pal = ['#1f7a4f', '#2fae6b', '#4be08a', '#2a9d8f'];
    for (var b = 0; b < 3; b++) for (var x = 0; x < cols; x++) {
      var cy = rows * (.22 + b * .09) + Math.round(Math.sin(x / (cols / 7) + b * 1.7) * rows * .07);
      var h = Math.round(rows * (.1 + .04 * Math.sin(x / 11 + b)));
      for (var y = 0; y < h; y++) { var a = 1 - y / h; if (R() < a * .95) { cx.globalAlpha = .25 + a * .45; px(x, Math.round(cy) + y, pal[(b + ((x + y) >> 2)) % 4]); } }
    }
    cx.globalAlpha = 1;
  }
  function stars(cols, rows, R) { for (var i = 0; i < cols * rows / 260; i++) px(R() * cols | 0, R() * rows * .6 | 0, R() < .2 ? '#ffffff' : '#9fb4d6'); }
  function moon(cols, rows, R) {
    var mx = Math.round(cols * .74), my = Math.round(rows * .62), mr = Math.max(5, Math.round(rows * .07));
    for (var y = -mr; y <= mr; y++) for (var x = -mr; x <= mr; x++) { var d = Math.abs(x) + Math.abs(y); if (d <= mr * 1.5) px(mx + x, my + y, d < mr ? '#f4f1dc' : '#c9c8b8'); }
    for (var y2 = -mr * 2; y2 <= mr * 2; y2++) for (var x2 = -mr * 3; x2 <= mr * 3; x2++) if (Math.abs(x2) + Math.abs(y2) * 1.4 < mr * 3 && R() < .25) { cx.globalAlpha = .12; px(mx + x2, my + y2, '#fff'); }
    cx.globalAlpha = 1;
  }
  function tree(x, base, h, col) {
    var w = Math.round(h * .45);
    for (var i = 0; i < h; i++) { var ww = Math.round(i / h * w) + (i % 3 === 0 ? 1 : 0); for (var xx = -ww; xx <= ww; xx++) px(x + xx, base - h + i, col); }
    for (var j = 0; j < Math.round(h * .18); j++) px(x, base + j - 1, col);
  }
  function ground(cols, rows, R) {
    var g = Math.round(rows * .86);
    for (var y = g; y < rows; y++) for (var x = 0; x < cols; x++) px(x, y, (y - g) < 2 ? '#dfe8f0' : '#0a0f14');
    for (var x2 = 0; x2 < cols; x2 += Math.round(5 + R() * 7)) tree(x2, g, Math.round(rows * (.1 + R() * .17)), '#0c1c18');
    for (var x3 = 3; x3 < cols; x3 += Math.round(8 + R() * 10)) tree(x3, g + 1, Math.round(rows * (.16 + R() * .2)), '#08110f');
    for (var y2 = g; y2 < rows; y2++) { var t = (y2 - g) / (rows - g), w = Math.round(2 + t * cols * .12), m = Math.round(cols * .62 + t * cols * .06); for (var x4 = -w; x4 <= w; x4++) px(m + x4, y2, '#1b232b'); }
  }

  /* ОТРИСОВКА */
  function draw() {
    var W = window.innerWidth, H = window.innerHeight, C = Math.max(8, Math.round(W / 150));
    var cols = Math.ceil(W / C), rows = Math.ceil(H / C), R = rnd(7);
    cv.width = cols; cv.height = rows;
    sky(cols, rows); aurora(cols, rows, R); stars(cols, rows, R); moon(cols, rows, R); ground(cols, rows, R);
  }
  draw(); window.addEventListener('resize', draw);
})();
