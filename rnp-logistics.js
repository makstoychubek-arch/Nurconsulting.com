/**
 * РНП → Логистика (владелец, 10 декабря 2026, макет «РНП: Логистика на сайте»).
 * По артикулам колонками (по группам, с фото): сколько заказов выкупили, отказались и вернули, литраж из карточки WB,
 * сколько WB берёт за доставку до ПВЗ и во что обходится ОДНА выкупленная штука (доставка + отказы + дорога назад).
 * Данные: rpc rnp_logistics_by_art (финотчёт WB). Здесь только расчёт и разметка; загрузку и вставку в страницу делает rnp-module.js.
 * Окно «?» открывает объяснение девушки (nr-guide.js).
 */
(function () {
    'use strict';

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const NB = '\u00a0';
    const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
    function fmt(v, d) {
        if (v == null || !Number.isFinite(Number(v))) return '—';
        const n = Number(v);
        return n.toLocaleString('ru-RU', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).replace(/\s/g, NB);
    }
    const pct = (a, b) => (b > 0 ? fmt(a / b * 100, 1) + '%' : '—');

    /** Одна строка rpc → показатели колонки. litres — литраж штуки из карточки WB (или null). */
    function calc(row, litres, extra) {
        const sold = num(row && row.sold), canc = num(row && row.cancels), ret = num(row && row.returns);
        const dSale = num(row && row.d_sale), dCancel = num(row && row.d_cancel), dBack = num(row && row.d_back);
        const orders = sold + canc;
        const per = (x) => (sold > 0 ? x / sold : null);
        const delivery = per(dSale), refusals = per(dCancel), back = per(dBack);
        const total = sold > 0 ? (dSale + dCancel + dBack) / sold : null;
        return {
            orders, sold, canc, ret, litres: litres == null ? null : Number(litres),
            dims: (extra && extra.dims) || null, zam: (extra && extra.zam) || null, implied: (extra && extra.implied) || null, na: !!(extra && extra.na),
            pvz: delivery, delivery, refusals, back, total,
            mult: delivery > 0 && total != null ? total / delivery : null,
            buyout: orders > 0 ? sold / orders : null, refusal: orders > 0 ? canc / orders : null, retRate: sold > 0 ? ret / sold : null,
        };
    }

    const TIP = {
        orders: 'Заказы, которые доехали до ПВЗ: выкупленные плюс отказы',
        zam: 'Последний действующий замер склада из отчёта «Замеры склада»: по нему WB берёт тариф логистики. Если замера нет, показываем объём, который WB берёт в тариф (считается из цены доставки).',
        lit: 'Габариты и литраж, как заведены в карточке WB: длина × ширина × высота в сантиметрах и литры.',
        pvz: 'Средняя плата WB за одну доставку до пункта выдачи при выкупе, сом',
        buyout: 'Доля выкупленных от заказов',
        refusal: 'Доля отказов от заказов',
        ret: 'Доля возвратов от выкупленных',
        delivery: 'Доставка до ПВЗ у выкупленных, на 1 выкупленную штуку',
        refusals: 'Доставка по отказам, на 1 выкупленную штуку: клиент не забрал, а мы заплатили',
        back: 'Дорога назад (после отказа и после возврата), на 1 выкупленную штуку',
        total: 'Доставка + отказы + дорога назад: сколько WB берёт за логистику на одну выкупленную штуку',
        mult: 'Во сколько раз «Итого» больше одной доставки до ПВЗ',
    };

    /**
     * Таблица в том же виде, что «По артикулам» (владелец, 28 декабря 2026): фото в шапке, цвет только у цифр, «ИТОГ» справа.
     * cols: [{ a, cat, cell|null }], cell: calc(...); total: calc по сумме всех строк. tone(key, dir, vals) → (i) → { attrs, style }.
     * skel: данные ещё идут, каркас стоит сразу, вместо цифр плашки.
     */
    function tableHTML(opts) {
        const cols = opts.cols || [], total = opts.total || null, skel = !!opts.skel;
        const imgHtml = opts.imgHtml || (() => ''), label = opts.label || ((a) => String(a.nm_id));
        const fit = opts.fit || ((t) => `<span class="rnp-num">${t}</span>`);
        const tone = opts.tone || (() => () => null);
        const head = cols.map((c, i) => `<th class="rnp-th-date rnp-day-col rnp-byart-th${i > 0 && cols[i - 1].cat !== c.cat ? ' rnp-byart-gstart' : ''}" data-nm="${Number(c.a.nm_id)}" title="${esc(label(c.a))}">${imgHtml(c.a)}<span class="rnp-byart-name">${esc(label(c.a))}</span></th>`).join('');
        /** o: v число для подсветки, t текст, dir что лучше (high/low), key правило порогов, tip подсказка, soft серым, hero крупно, tot показывать ли «ИТОГ» */
        const row = (name, o) => {
            const at = o.dir && !skel ? tone(o.key || '', o.dir, cols.map((c) => (c.cell ? o.v(c.cell) : null))) : () => null;
            const cell = (c, cls, ht) => {
                if (skel) return `<td class="${cls}"><i class="nrs rnp-lsk" aria-hidden="true"></i></td>`;
                const inner = c ? fit(o.t(c)) : '—', tip = c && o.tip ? o.tip(c) : '';
                return `<td class="${cls}${c && o.soft && o.soft(c) ? ' rnp-lg-soft' : ''}"${ht && ht.attrs ? `${ht.attrs} style="${ht.style}"` : ''}${tip ? ` title="${esc(tip)}"` : ''}>${ht && ht.attrs ? `<span class="rnp-hvs">${inner}</span>` : inner}</td>`;
            };
            return `<tr${o.hero ? ' class="rnp-row-hero"' : ''}><td class="rnp-metric-col${o.hero ? ' rnp-metric-bold rnp-metric-hero' : ''}" title="${esc(o.help || '')}">${name}</td><td class="rnp-spark-col"></td>`
                + cols.map((c, i) => cell(c.cell, 'rnp-day-col', at(i))).join('')
                + (o.noTot ? '<td class="rnp-day-col rnp-data-col"></td>' : cell(total, 'rnp-day-col rnp-data-col')) + '</tr>';
        };
        const sec = (t, q) => `<tr class="rnp-section-hdr"><td class="rnp-metric-col rnp-section-stick rnp-gs-section-title">${t}${q ? '<button type="button" class="rnp-lg-q" aria-label="Как это считается" onclick="NrRnpLogi.openGuide()">?</button>' : ''}</td><td class="rnp-spark-col rnp-section-stick"></td>${cols.length ? `<td class="rnp-section-fill" colspan="${cols.length}"></td>` : ''}<td class="rnp-section-end"></td></tr>`;
        const p1 = (v) => (v == null ? '—' : fmt(v * 100, 1) + '%');
        const litOf = (c) => (c.na ? '—' : c.zam ? fmt(c.zam.litres, 1) : c.implied != null ? '≈' + NB + fmt(c.implied, 1) : '—');
        const rows = [
            row('ЗАКАЗЫ', { hero: true, t: (c) => fmt(c.orders), help: TIP.orders }),
            row('До ПВЗ, сом', { v: (c) => c.pvz, t: (c) => fmt(c.pvz), dir: 'low', help: TIP.pvz }),
            row('ИТОГО на штуку', { hero: true, v: (c) => c.total, t: (c) => fmt(c.total), dir: 'low', help: TIP.total }),
            sec('Габариты'),
            row('Замер WB, л', { noTot: true, t: litOf, soft: (c) => !c.zam, help: TIP.zam }),
            row('Замер, см', { noTot: true, t: (c) => (c.na ? '—' : c.zam ? esc(c.zam.dims) : 'нет'), soft: (c) => !c.zam, help: TIP.zam }),
            row('Дата замера', { noTot: true, t: (c) => (c.zam && !c.na ? esc(c.zam.date) : '—'), soft: (c) => !c.zam, help: TIP.zam }),
            row('Карточка, л', { noTot: true, t: (c) => (c.litres == null ? '—' : fmt(c.litres, 1)), help: TIP.lit }),
            row('Карточка, см', { noTot: true, t: (c) => (c.dims ? esc(c.dims) : '—'), help: TIP.lit }),
            sec('Выкуп, отказ, возврат'),
            row('Выкуп %', { key: 'buyout_fin_pct', v: (c) => (c.buyout == null ? null : c.buyout * 100), t: (c) => p1(c.buyout), dir: 'high', help: TIP.buyout, tip: (c) => `Выкуплено: ${fmt(c.sold)} шт` }),
            row('Отказ %', { v: (c) => c.refusal, t: (c) => p1(c.refusal), dir: 'low', help: TIP.refusal, tip: (c) => `Отказов: ${fmt(c.canc)} шт` }),
            row('Возврат %', { key: 'return_pct', v: (c) => (c.retRate == null ? null : c.retRate * 100), t: (c) => p1(c.retRate), dir: 'low', help: TIP.ret, tip: (c) => `Возвратов: ${fmt(c.ret)} шт` }),
            sec('На 1 выкупленную, сом', true),
            row('Доставка', { t: (c) => fmt(c.delivery), help: TIP.delivery }),
            row('Отказы', { v: (c) => c.refusals, t: (c) => fmt(c.refusals), dir: 'low', help: TIP.refusals }),
            row('Назад', { v: (c) => c.back, t: (c) => fmt(c.back), dir: 'low', help: TIP.back }),
            row('× к ПВЗ', { v: (c) => c.mult, t: (c) => (c.mult == null ? '—' : '×' + fmt(c.mult, 1)), dir: 'low', help: TIP.mult }),
        ].join('');
        return `<table class="${opts.cls || 'rnp-sheet-table'} rnp-byart rnp-lg"${opts.style ? ` style="${opts.style}"` : ''}><thead><tr><th class="rnp-th-metric"></th>${head}<th class="rnp-th-week rnp-th-total rnp-data-col rnp-byart-total-th">ИТОГ<small>за период</small></th></tr></thead><tbody>${rows}</tbody></table>`;
    }

    /** Объяснение девушки живёт в nr-guide.js */
    function openGuide() { if (typeof NrGuide !== 'undefined') NrGuide.open('РНП – Логистика'); }

    const api = { calc, tableHTML, fmt, pct, openGuide };
    if (typeof window !== 'undefined') window.NrRnpLogi = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
