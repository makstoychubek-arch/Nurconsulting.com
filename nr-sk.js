/* Общий набор скелетонов (ТЗ владельца, 16 декабря 2026): Skeleton, SkeletonText, SkeletonCard, SkeletonTable, SkeletonChart.
 * Все возвращают HTML-строку. Блик слева направо 1,5 с, фаза общая на всю страницу (animation-delay от часов страницы).
 * Видимым скелетон становится через 200 мс (CSS .nrs-wrap), быстрый ответ его не показывает.
 * Появление настоящих данных: NrSk.reveal(host) даёт fade-in + сдвиг 8px→0, 300 мс, шаг 50 мс. */
(function (root) {
  'use strict';
  var doc = root.document;
  function d() { return '--nrs-d:-' + Math.round(performance.now() % 1500) + 'ms'; }
  function px(v) { return typeof v === 'number' ? v + 'px' : (v || '100%'); }
  /** Skeleton: одна плашка (w, h — число px или строка, r — скругление) */
  function Skeleton(w, h, r, cls) { return '<i class="nrs' + (cls ? ' ' + cls : '') + '" style="width:' + px(w) + ';height:' + px(h == null ? 14 : h) + (r != null ? ';border-radius:' + px(r) : '') + '"></i>'; }
  /** SkeletonText: n строк, последняя короче */
  function SkeletonText(n, h) {
    n = n || 3; var o = '<div class="nrs-tx">';
    for (var i = 0; i < n; i++) o += Skeleton(i === n - 1 && n > 1 ? '62%' : '100%', h || 12, 6);
    return o + '</div>';
  }
  /** SkeletonCard: карточка 26px со вложенным содержимым (inner — готовый HTML) */
  function SkeletonCard(inner, cls) { return '<div class="nrs-card' + (cls ? ' ' + cls : '') + '">' + (inner || SkeletonText(3)) + '</div>'; }
  /** SkeletonChart: n столбиков разной высоты, растут снизу вверх */
  function SkeletonChart(n, h) {
    n = n || 28; h = h || 120; var o = '<div class="nrs-ch" style="height:' + h + 'px">';
    for (var i = 0; i < n; i++) { var k = 30 + ((i * 37 + 11) % 61); o += '<i class="nrs" style="height:' + k + '%;animation-delay:' + (i * 18) + 'ms,var(--nrs-d,0ms)"></i>'; }
    return o + '</div>';
  }
  /** SkeletonTable: rows × cols; labels — подписи строк, видимые сразу (настоящие названия) */
  function SkeletonTable(rows, cols, opt) {
    opt = opt || {}; var lab = opt.labels || [], o = '<div class="nrs-tb" style="--nrs-cols:' + cols + '">';
    for (var r = 0; r < rows; r++) {
      o += '<div class="nrs-tr">' + (lab[r] != null ? '<span class="nrs-lb">' + lab[r] + '</span>' : Skeleton('70%', 12, 6));
      for (var c = 0; c < cols; c++) o += Skeleton('100%', opt.cellH || 16, 6);
      o += '</div>';
    }
    return o + '</div>';
  }
  /** Обёртка: общая фаза блика + задержка показа 200 мс */
  function wrap(html, cls) { return '<div class="nrs-wrap' + (cls ? ' ' + cls : '') + '" style="' + d() + '" aria-busy="true" aria-label="Загрузка">' + html + '</div>'; }

  /** РНП: лента товаров, шапка с датами, секции с настоящими названиями строк, спарклайны, колонка «Итог» */
  var RNP_SECTIONS = [
    ['', ['Заказы', 'План заказ', 'СПП %', 'Продажи', 'План продаж', 'Раздачи']],
    ['Касса', ['Сумма Заказов', 'Сумма Продаж']],
    ['Воронка', ['Органика переходов %', 'План переходов', 'Переходы в карточку', 'Корзина%', 'Корзина', 'Заказы%', 'CRO %']],
    ['Выкупы', ['Отказы', 'Возвраты', 'Процент выкупа %', 'Процент возврата %']],
    ['Показатели РК', ['План расхода', 'Показы', 'Клики', 'План кликов', 'Корзины', 'Заказы', 'Выручка', 'CTR', 'CPC']]
  ];
  function rnp() {
    var DAYS = 15, i, o = '<div class="nrs-rnp">';
    o += '<div class="nrs-rnp-pills">' + Skeleton(120, 38, 99) + Skeleton(40, 38, 99) + Skeleton(70, 30, 99) + Skeleton(70, 30, 99) + '</div>';
    o += '<div class="nrs-rnp-strip nrs-i" style="--i:0">';
    for (i = 0; i < 9; i++) o += '<div class="nrs-rnp-it">' + Skeleton(54, 54, 12) + Skeleton(46, 8, 4) + '</div>';
    o += '</div>';
    var hd = '<div class="nrs-rnp-row nrs-rnp-hd"><span></span><span></span>';
    for (i = 0; i < DAYS; i++) hd += Skeleton('70%', 10, 5);
    hd += Skeleton('80%', 22, 6) + '</div>';
    o += '<div class="nrs-i" style="--i:1">' + hd + '</div>';
    RNP_SECTIONS.forEach(function (s, si) {
      o += '<div class="nrs-i" style="--i:' + (si + 2) + '">';
      if (s[0]) o += '<div class="nrs-rnp-sec">▾ ' + s[0] + '</div>';
      s[1].forEach(function (n, ri) {
        o += '<div class="nrs-rnp-row"><span class="nrs-lb">' + n + '</span><span class="nrs-sp">' + (ri % 3 === 0 ? Skeleton(26, 2, 2) : '') + '</span>';
        for (i = 0; i < DAYS; i++) o += Skeleton('78%', 12, 6);
        o += Skeleton('84%', 13, 6) + '</div>';
      });
      o += '</div>';
    });
    return wrap(o + '</div>', 'nrs-rnp-w');
  }

  /** Плавное появление настоящих блоков: дети host по очереди, шаг 50 мс */
  function reveal(host) {
    if (!host || !host.children) return;
    var k = 0;
    Array.prototype.forEach.call(host.children, function (c) {
      if (c.classList.contains('nrs-wrap')) return;
      c.style.setProperty('--i', k++); c.classList.add('nrs-in');
    });
    setTimeout(function () { Array.prototype.forEach.call(host.children, function (c) { c.classList.remove('nrs-in'); c.style.removeProperty('--i'); }); }, 300 + k * 50 + 100);
  }
  root.NrSk = { Skeleton: Skeleton, SkeletonText: SkeletonText, SkeletonCard: SkeletonCard, SkeletonTable: SkeletonTable, SkeletonChart: SkeletonChart, wrap: wrap, rnp: rnp, reveal: reveal };
})(window);
