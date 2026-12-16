/* Статичный каркас РНП в dashboard.html: шапка с датами, секции и названия строк, плашки вместо цифр.
 * Стоит в разметке, поэтому виден в первом кадре, до загрузки скриптов (владелец, 16 декабря 2026).
 * Набор строк тот же, что у NrSk.rnp (nr-sk.js); ячейки одной полосой с маской, чтобы разметка не раздувала страницу. Запуск: node scripts/inject-rnp-frame.js (его же зовёт сборка). */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const file = path.join(root, 'dashboard.html');
const html = fs.readFileSync(file, 'utf8');
const A = '<!--rnp-frame-->', B = '<!--/rnp-frame-->';
const SECTIONS = [
    ['', ['Заказы', 'План заказ', 'СПП %', 'Продажи', 'План продаж', 'Раздачи']],
    ['Касса', ['Сумма Заказов', 'Сумма Продаж']],
    ['Воронка', ['Органика переходов %', 'План переходов', 'Переходы в карточку', 'Корзина%', 'Корзина', 'Заказы%', 'CRO %']],
    ['Выкупы', ['Отказы', 'Возвраты', 'Процент выкупа %', 'Процент возврата %']],
    ['Показатели РК', ['План расхода', 'Показы', 'Клики', 'План кликов', 'Корзины', 'Заказы', 'Выручка', 'CTR', 'CPC']],
];
const row = (label, cls) => '<div class="nrs-rnp-row rs' + (cls || '') + '"><span class="nrs-lb">' + label + '</span><i class="nrs rs-bar"></i></div>';
const frame = A + '<div class="nrs-wrap nrs-rnp-w rnp-static-frame" aria-busy="true" aria-label="Загрузка"><div class="nrs-rnp">'
    + row('', ' nrs-rnp-hd')
    + SECTIONS.map(([sec, rows]) => (sec ? '<div class="nrs-rnp-sec">▾ ' + sec + '</div>' : '') + rows.map((n) => row(n)).join('')).join('')
    + '</div></div>' + B;
let out;
if (html.includes(A)) out = html.replace(new RegExp(A + '[\\s\\S]*?' + B), () => frame);
else out = html.replace('<div class="rnp-sheet-body" id="rnp-sheet-body"></div>', () => '<div class="rnp-sheet-body" id="rnp-sheet-body">' + frame + '</div>');
if (out !== html) fs.writeFileSync(file, out);
console.log('rnp-frame:', out !== html ? 'обновлён' : 'без изменений', (frame.length / 1024).toFixed(1) + ' КБ');
