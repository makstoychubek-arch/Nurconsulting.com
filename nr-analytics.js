/* Аналитика (только команда, BETA), каркас (владелец, 17 декабря 2026: «красивый переключатель в одном листе, в стиле РНП»).
 * Шесть разделов на одном листе: Запас, Возвраты, Реклама, ABC, Сезонность, Цены. Сверху таблетка-переключатель как в РНП
 * (значок у каждого раздела, у выбранного подпись), под ней полоса из четырёх карточек и таблица. Названия карточек и колонок
 * настоящие, цифры пока плашки с бликом: данные подключаем по разделам следующими шагами.
 * Подраздел из левого меню: кнопки переключателя лежат в #an2-tabs с атрибутом data-an (их кликает nr-nav.js). */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc) return;

    var I = {
        stock: '<path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2L12 3z"/><path d="M4.3 7.4L12 11.5l7.7-4.1M12 11.5V21"/>',
        returns: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
        ads: '<path d="M4 10v4a1 1 0 0 0 1 1h2.5l7 4.5V5.5L7.5 10H5a1 1 0 0 0-1 0z"/><path d="M18.5 9.5a4 4 0 0 1 0 5"/>',
        abc: '<path d="M4 20h16"/><path d="M6 20v-8M11 20V6M16 20v-5"/>',
        season: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8 3v4M16 3v4"/>',
        price: '<path d="M4 12.5V5h7.5l8.5 8.5-7.5 7.5L4 12.5z"/><circle cx="8.5" cy="9" r="1.3"/>'
    };

    /* kpi: подписи четырёх карточек; cols: колонки таблицы (первая шире); rows: сколько строк-заготовок; hint: что покажет раздел */
    var SECTIONS = [
        { id: 'stock', title: 'Запас', hint: 'Дни запаса по размерам и дата, когда размер закончится при текущих продажах.',
            kpi: ['Размеров в ноль', 'Дней запаса, среднее', 'Закончится за 14 дней', 'Заморожено, сом'],
            cols: ['Артикул', 'Размер', 'Остаток', 'Продаж в день', 'Дней запаса', 'Закончится', 'Что делать'], rows: 12 },
        { id: 'returns', title: 'Возвраты', hint: 'Размеры и артикулы с самым высоким возвратом и отказом, потери в сомах.',
            kpi: ['Возвратов', '% возврата', 'Отказов', 'Потеряно, сом'],
            cols: ['Артикул', 'Размер', 'Заказов', 'Возвратов', '% возврата', 'Отказов', 'Потеряно'], rows: 12 },
        { id: 'ads', title: 'Реклама', hint: 'Окупаемость по кампаниям и артикулам: ДРР, прибыль после рекламы, кампании в минус.',
            kpi: ['Расход', 'ДРР', 'Прибыль после рекламы', 'Кампаний в минус'],
            cols: ['Кампания', 'Артикул', 'Расход', 'Заказы', 'ДРР', 'Прибыль', 'Статус'], rows: 12 },
        { id: 'abc', title: 'ABC', hint: 'Какие артикулы дают 80% прибыли (A), следующие 15% (B) и остальные 5% (C).',
            kpi: ['Класс A', 'Класс B', 'Класс C', 'Доля прибыли класса A'],
            cols: ['Артикул', 'Прибыль', 'Доля', 'Накоплено', 'Класс', 'Остаток', 'Что делать'], rows: 12 },
        { id: 'season', title: 'Сезонность', hint: 'По каким дням недели и числам месяца заказы и прибыль выше, для рекламы и раздач.',
            kpi: ['Лучший день недели', 'Худший день недели', 'Пик месяца', 'Разброс заказов'],
            cols: ['Показатель', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], rows: 8 },
        { id: 'price', title: 'Цены', hint: 'Как менялись заказы после смены цены, по каждому артикулу.',
            kpi: ['Смен цены', 'Эластичность', 'Лучшая цена', 'Заказов после смены'],
            cols: ['Артикул', 'Дата смены', 'Было', 'Стало', 'Заказов до', 'Заказов после', 'Эффект'], rows: 12 }
    ];

    function pill(w, h) { return '<i class="nrs" style="width:' + w + ';height:' + h + 'px;border-radius:6px"></i>'; }

    function frame(s) {
        var n = s.cols.length;
        var o = '<p class="an2-hint">' + s.hint + '</p>';
        o += '<div class="an2-kpis">' + s.kpi.map(function (k, i) {
            return '<div class="an2-k' + (i === 0 ? ' an2-k-dark' : '') + '"><span class="an2-kl">' + k + '</span><span class="an2-kv">' + pill('64%', 26) + '</span></div>';
        }).join('') + '</div>';
        o += '<div class="an2-sheet"><div class="an2-scroll"><div class="an2-t" style="--an-cols:' + n + '">';
        o += '<div class="an2-r an2-h">' + s.cols.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
        for (var r = 0; r < s.rows; r++) {
            o += '<div class="an2-r">' + s.cols.map(function (c, ci) {
                if (s.id === 'season' && ci === 0) return '<span class="an2-lb">' + ['Заказы', 'Выкупы', 'Выручка', 'Прибыль', 'ДРР', 'Реклама', 'Возвраты', 'Остаток'][r] + '</span>';
                return '<span>' + pill(ci === 0 ? '78%' : '70%', 12) + '</span>';
            }).join('') + '</div>';
        }
        return o + '</div></div></div>';
    }

    function mount() {
        var host = doc.getElementById('tab-analytics');
        if (!host || host.getAttribute('data-ready')) return;
        host.setAttribute('data-ready', '1');
        host.innerHTML = '<div class="an2">' +
            '<div class="an2-top"><div class="an2-pill" id="an2-tabs" role="tablist" aria-label="Разделы аналитики">' +
            SECTIONS.map(function (s, i) {
                return '<button type="button" class="an2-b' + (i === 0 ? ' on' : '') + '" role="tab" aria-selected="' + (i === 0) + '" data-an="' + s.id + '" title="' + s.title + '">' +
                    '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[s.id] + '</svg><span>' + s.title + '</span></button>';
            }).join('') + '</div><span class="an2-per" id="an2-per"></span></div>' +
            SECTIONS.map(function (s, i) { return '<div class="an2-pane" id="an-' + s.id + '"' + (i ? ' hidden' : '') + '>' + frame(s) + '</div>'; }).join('') +
            '<p class="an2-note">Каркас раздела. Цифры подключаем по разделам следующими шагами.</p></div>';
        host.querySelector('#an2-tabs').addEventListener('click', function (e) {
            var b = e.target.closest('[data-an]'); if (!b) return;
            Array.prototype.forEach.call(host.querySelectorAll('.an2-b'), function (x) {
                var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
                var pane = doc.getElementById('an-' + x.getAttribute('data-an')); if (pane) pane.hidden = !on;
            });
        });
        period();
    }

    function period() {
        var el = doc.getElementById('an2-per'); if (!el) return;
        try {
            var r = typeof root.getActiveDateRange === 'function' ? root.getActiveDateRange() : null;
            if (r && r.from) el.textContent = r.from.split('-').reverse().join('.') + ' – ' + r.to.split('-').reverse().join('.');
        } catch (e) { /* период покажем позже */ }
    }

    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount); else mount();
    doc.addEventListener('date-range-changed', period);
    root.NrAnalytics = { sections: SECTIONS, mount: mount };
})(window);
