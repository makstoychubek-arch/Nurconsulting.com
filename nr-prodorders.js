/* РНП → Товары → «Заказ на производство» (от владельца, 21 декабря 2026, «внедрить в таком же шаблоне, точно эти же данные»).
 * Заказы взяты из PDF владельца без изменений: цифры по цветам и размерам, фото цветов (img/po/*.jpg), оригиналы PDF (img/po/*.pdf).
 * Страница не ходит в сеть: данные зашиты в код, поэтому открывается мгновенно. Новый заказ = новый объект в ORDERS и новая пара фото. */
(function (root) {
    'use strict';
    var doc = root.document;
    var SZ7 = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
    // Даты заказа (владелец, 22 декабря 2026): мини-карточка сверху = дата, внутри все заказы этого дня
    var DAYS = [{ id: 'd12', t: '12 дек', full: '12 ДЕКАБРЯ 2026' }, { id: 'd19', t: '19 дек', full: '19 ДЕКАБРЯ 2026' }, { id: 'd22', t: '22 дек', full: '22 ДЕКАБРЯ 2026' }];
    // Партии: дата заказа, пометка над названием, оригинал PDF для скачивания
    var GROUPS = [
        { id: 'sg1', d: 'd12', n: '1 ПАРТИЯ', pdf: 'singapur-1-partiya.pdf' },
        { id: 'sg2', d: 'd12', n: '2 ПАРТИЯ', pdf: 'singapur-2-partiya.pdf' },
        { id: 'nv', d: 'd19', n: '', pdf: 'noyabr-zevina-12000.pdf' },
        { id: 'ls', d: 'd22', n: 'КИТАЙ', pdf: 'longslivy-17900.pdf' }
    ];
    // rows: [цвет, [по размерам], всего, артикул WB (необязательно)]
    var ORDERS = [
        { g: 'sg1', ph: 'sg1s', t: 'Сингапур короткий', total: 10000, sizes: SZ7, rows: [
            ['Шоколад', [280, 290, 290, 380, 480, 380, 290], 2390], ['Чёрный', [230, 230, 230, 300, 380, 300, 230], 1900],
            ['Тёмно-синий', [190, 190, 190, 250, 320, 250, 190], 1580], ['Бежевый', [110, 110, 110, 150, 190, 150, 110], 930],
            ['Бордовый', [110, 110, 110, 150, 190, 150, 110], 930], ['Изумруд', [80, 80, 80, 100, 130, 100, 80], 650],
            ['Коричневый', [80, 80, 80, 100, 130, 100, 80], 650], ['Голубой', [80, 80, 80, 100, 130, 100, 80], 650],
            ['Зелёный', [40, 40, 40, 50, 60, 50, 40], 320]], foot: [1200, 1210, 1210, 1580, 2010, 1580, 1210] },
        { g: 'sg1', ph: 'sg1l', t: 'Сингапур длинный', total: 2000, sizes: SZ7, rows: [
            ['Шоколад', [70, 70, 70, 90, 110, 90, 70], 570], ['Тёмно-синий', [30, 30, 30, 40, 40, 40, 30], 240],
            ['Бордовый', [20, 20, 20, 30, 40, 30, 20], 180], ['Чёрный', [20, 20, 20, 30, 40, 30, 20], 180],
            ['Коричневый', [20, 20, 20, 30, 40, 30, 20], 180], ['Изумруд', [20, 20, 20, 30, 40, 30, 20], 180],
            ['Бежевый', [20, 20, 20, 30, 40, 30, 20], 180], ['Белый', [10, 10, 10, 20, 20, 20, 10], 100],
            ['Голубой', [10, 10, 10, 10, 20, 20, 10], 90], ['Розовый', [10, 10, 10, 20, 20, 20, 10], 100]], foot: [230, 230, 230, 330, 410, 340, 230] },
        { g: 'sg2', ph: 'sg2s', t: 'Сингапур короткий', total: 15000, sizes: SZ7, rows: [
            ['Шоколад', [430, 430, 430, 570, 710, 570, 430], 3570], ['Чёрный', [340, 340, 340, 460, 570, 460, 340], 2850],
            ['Тёмно-синий', [290, 290, 290, 380, 480, 380, 290], 2400], ['Бежевый', [170, 170, 170, 230, 290, 230, 170], 1430],
            ['Бордовый', [170, 170, 170, 230, 290, 230, 170], 1430], ['Изумруд', [110, 110, 110, 150, 190, 150, 110], 930],
            ['Коричневый', [110, 110, 110, 150, 190, 150, 110], 930], ['Голубой', [110, 120, 120, 150, 190, 150, 120], 960],
            ['Зелёный', [60, 60, 60, 80, 100, 80, 60], 500]], foot: [1790, 1800, 1800, 2400, 3010, 2400, 1800] },
        { g: 'sg2', ph: 'sg2l', t: 'Сингапур длинный', total: 3000, sizes: SZ7, rows: [
            ['Шоколад', [100, 100, 100, 130, 170, 130, 100], 830], ['Тёмно-синий', [40, 40, 40, 50, 70, 50, 40], 330],
            ['Бордовый', [30, 30, 30, 40, 60, 50, 30], 270], ['Чёрный', [30, 30, 30, 50, 60, 50, 30], 280],
            ['Коричневый', [30, 30, 30, 50, 60, 50, 30], 280], ['Изумруд', [30, 30, 30, 50, 60, 50, 30], 280],
            ['Бежевый', [30, 30, 30, 50, 60, 50, 30], 280], ['Белый', [20, 20, 20, 20, 30, 20, 20], 150],
            ['Голубой', [20, 20, 20, 20, 30, 20, 20], 150], ['Розовый', [20, 20, 20, 20, 30, 20, 20], 150]], foot: [350, 350, 350, 480, 630, 490, 350] },
        { g: 'nv', ph: 'nvs', t: 'Костюм-рубашка', total: 9000, sizes: SZ7, rows: [
            ['Розовый', [257, 321, 360, 424, 579, 180, 90], 2211], ['Жёлтый', [180, 219, 244, 296, 399, 129, 51], 1518],
            ['Голубой', [193, 231, 257, 321, 437, 129, 64], 1632], ['Синий', [167, 193, 219, 257, 347, 103, 64], 1350],
            ['Белый', [129, 154, 167, 193, 270, 77, 39], 1029], ['Шоколад', [90, 103, 116, 141, 193, 51, 39], 733],
            ['Чёрный', [64, 77, 77, 103, 141, 39, 26], 527]], foot: [1080, 1298, 1440, 1735, 2366, 708, 373] },
        { g: 'nv', ph: 'nvk', t: 'Кимоно принт', total: 3000, sizes: ['S', 'M', 'L', 'XL', 'XXL'], rows: [
            ['Бежевый', [120, 140, 130, 120, 160], 670], ['Чёрный', [120, 140, 120, 120, 160], 660],
            ['Синий', [110, 120, 110, 110, 130], 580], ['Бордовый', [60, 70, 60, 50, 80], 320],
            ['Горчичный', [60, 60, 60, 50, 70], 300], ['Розовый', [50, 60, 50, 50, 60], 270],
            ['Голубой', [20, 20, 20, 20, 20], 100], ['Оранжевый', [20, 20, 20, 20, 20], 100]], foot: [560, 630, 570, 540, 700] },
        { g: 'ls', ph: 'lsf', t: 'Лонгслив SKIMS', sub: '95% хлопок, 5% эластан', total: 10000, sizes: ['XS · 42', 'S · 44', 'M · 46', 'L · 48'], rows: [
            ['Белая', [720, 1200, 720, 360], 3000, 'WB 486250517'], ['Серый', [240, 400, 240, 120], 1000, 'WB 480765547'],
            ['Тёмно-синий', [240, 400, 240, 120], 1000, 'WB 504503847'], ['Бордовый', [240, 400, 240, 120], 1000, 'WB 480765760'],
            ['Чёрный', [480, 800, 480, 240], 2000, 'WB 480756307'], ['Шоколадный', [480, 800, 480, 240], 2000]], foot: [2400, 4000, 2400, 1200] },
        { g: 'ls', ph: 'lsv', t: 'Оверсайз лонгслив', sub: '92% хлопок, 8% спандекс', total: 7900, sizes: ['S–M · 42–46', 'M–L · 46–52'], rows: [
            ['Белый', [1000, 1000], 2000, 'WB 241862451'], ['Чёрный', [875, 875], 1750, 'WB 241862450'],
            ['Бордовый', [600, 600], 1200, 'WB 309353416'], ['Голубой', [600, 600], 1200, 'WB 386660145'],
            ['Шоколадный', [875, 875], 1750]], foot: [3950, 3950] }
    ];
    // Проверка данных: строки и столбцы сходятся с итогами PDF (используется в тесте)
    function check() {
        var bad = [];
        ORDERS.forEach(function (o) {
            var col = o.sizes.map(function () { return 0; }), sum = 0;
            o.rows.forEach(function (r) {
                var s = r[1].reduce(function (a, b) { return a + b; }, 0);
                if (s !== r[2]) bad.push(o.g + ' ' + o.t + ' ' + r[0] + ': строка ' + s + ' ≠ ' + r[2]);
                r[1].forEach(function (v, i) { col[i] += v; }); sum += r[2];
            });
            col.forEach(function (v, i) { if (v !== o.foot[i]) bad.push(o.g + ' ' + o.t + ' ' + o.sizes[i] + ': столбец ' + v + ' ≠ ' + o.foot[i]); });
            if (sum !== o.total) bad.push(o.g + ' ' + o.t + ': итог ' + sum + ' ≠ ' + o.total);
        });
        return bad;
    }
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function nf(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
    var S = { cur: 'd12' };
    function groupOf(o) { return GROUPS.filter(function (g) { return g.id === o.g; })[0]; }
    function ordersOf(day) { return ORDERS.filter(function (o) { return groupOf(o).d === day; }); }
    function lsGet(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }
    function tableHtml(o) {
        var g = groupOf(o), day = DAYS.filter(function (d) { return d.id === g.d; })[0];
        var head = '<div class="po-hd"><div><div class="po-ey">' + 'ЗАКАЗ ' + day.full + (g.n ? ' · ' + g.n : '') + ' · <a class="po-dl" href="/img/po/' + g.pdf + '" download>СКАЧАТЬ PDF</a></div><h3>' + esc(o.t) + '</h3>' + (o.sub ? '<div class="po-sub">' + esc(o.sub) + '</div>' : '') + '</div><div class="po-big">' + nf(o.total) + '<small>ШТУК</small></div></div>';
        var th = '<tr><th class="po-c1">ФОТО</th><th class="po-cn"></th>' + o.sizes.map(function (s) { return '<th>' + esc(s) + '</th>'; }).join('') + '<th class="po-tot">ОБЩЕЕ</th></tr>';
        var body = o.rows.map(function (r, i) {
            return '<tr><td class="po-c1"><img alt="" src="/img/po/' + o.ph + '-' + i + '.jpg"></td><td class="po-cn">' + esc(r[0]) + (r[3] ? '<span>' + esc(r[3]) + '</span>' : '') + '</td>' +
                r[1].map(function (v) { return '<td>' + nf(v) + '</td>'; }).join('') + '<td class="po-tot">' + nf(r[2]) + '</td></tr>';
        }).join('');
        var foot = '<tr class="po-ft"><td class="po-c1"></td><td class="po-cn">ВСЕГО ПО РАЗМЕРАМ</td>' + o.foot.map(function (v) { return '<td>' + nf(v) + '</td>'; }).join('') + '<td class="po-tot">' + nf(o.total) + '</td></tr>';
        return '<section class="po-card">' + head + '<div class="po-scroll"><table class="po-t"><thead>' + th + '</thead><tbody>' + body + foot + '</tbody></table></div></section>';
    }
    function pane() {
        var p = doc.getElementById('rnp-orders-pane'), tab = doc.getElementById('tab-rnp');
        if (!p && tab) { p = doc.createElement('div'); p.id = 'rnp-orders-pane'; p.className = 'rp-pane'; tab.appendChild(p); p.addEventListener('click', onClick); }
        return p;
    }
    function paint() {
        var p = pane(); if (!p) return;
        var chips = DAYS.map(function (d) {
            var L = ordersOf(d.id), seen = {}, n = L.reduce(function (a, o) { return a + o.total; }, 0);
            var ph = L.filter(function (o) { return seen[o.t] ? false : (seen[o.t] = 1); });
            return '<button type="button" class="po-chip' + (d.id === S.cur ? ' on' : '') + '" data-g="' + d.id + '" aria-pressed="' + (d.id === S.cur) + '" title="' + esc(ph.map(function (o) { return o.t; }).join(', ') + ' · ' + nf(n) + ' шт') + '">' +
                ph.map(function (o) { return '<img alt="" src="/img/po/' + o.ph + '-0.jpg">'; }).join('') + '<span>' + d.t + '</span></button>';
        }).join('');
        var tb = ''; try { tb = root.NrRnpPrices.tabsHtml('orders'); } catch (er) { /* вкладки подставятся при следующей отрисовке */ }
        p.innerHTML = '<div class="rps-row">' + tb + '<div class="po-chips">' + chips + '</div></div><div class="po-wrap">' + ordersOf(S.cur).map(tableHtml).join('') + '</div>';
    }
    function onClick(e) {
        var v = e.target.closest('[data-vw]'); if (v) { try { root.NrRnpPrices.setView(v.getAttribute('data-vw')); } catch (er) { /* страница цен не загружена */ } return; }
        var b = e.target.closest('.po-chip'); if (!b) return;
        S.cur = b.getAttribute('data-g'); try { root.localStorage.setItem('nr_po_cur', S.cur); } catch (er) { /* память устройства недоступна */ } paint();
    }
    function open() { var c = lsGet('nr_po_cur'); if (c && DAYS.some(function (x) { return x.id === c; })) S.cur = c; paint(); }
    root.NrProdOrders = { open: open, check: check, ORDERS: ORDERS, GROUPS: GROUPS, DAYS: DAYS };
    if (typeof module !== 'undefined') module.exports = root.NrProdOrders;
})(typeof window !== 'undefined' ? window : globalThis);
