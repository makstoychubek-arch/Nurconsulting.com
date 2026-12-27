/**
 * РНП → Логистика (владелец, 10 декабря 2026, макет «РНП: Логистика на сайте»).
 * По артикулам колонками (по группам, с фото): сколько заказов выкупили, отказались и вернули, литраж из карточки WB,
 * сколько WB берёт за доставку до ПВЗ и во что обходится ОДНА выкупленная штука (доставка + отказы + дорога назад).
 * Данные: rpc rnp_logistics_by_art (финотчёт WB). Здесь только расчёт и разметка; загрузку и вставку в страницу делает rnp-module.js.
 * Окно «?» с гайдом из четырёх слайдов (картинки в /assets/guide).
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

    // ── Гайд «За что WB берёт деньги за логистику»: 4 слайда ───────────────────────────────────────────────────
    const IMG = (n) => '/assets/guide/' + n + '.webp';
    const SLIDES = [
        { t: '1. Отказ', s: 'Клиент приходит на ПВЗ и не берёт заказ', a: ['S1', 'S2'], who: 'A2',
          say: 'Заказ доехал до ПВЗ, а клиент его не взял. Вы уже заплатили WB за доставку, и ещё платите за дорогу обратно на склад. Денег за товар нет.',
          chip: 'Доставка + дорога назад', look: ['Смотрим: строка «Отказ»', 'Отказов: сколько заказов не забрали, из всех, что доехали до ПВЗ'] },
        { t: '2. Выкуп', s: 'Клиент берёт заказ и платит', a: ['S4', 'S5'], who: 'A3',
          say: 'Клиент забрал заказ и оплатил. Вы получаете деньги за товар, а WB берёт только за доставку до ПВЗ.',
          chip: 'Только доставка', look: ['Смотрим: строка «Выкуп»', 'Выкуплено: доля забранных заказов от всех, что доехали до ПВЗ'] },
        { t: '3. Возврат', s: 'Клиент принёс купленное обратно', a: ['S8', 'S9'], who: 'A1',
          say: 'Клиент забрал и оплатил, а потом вернул товар на ПВЗ. Деньги за товар вернулись клиенту, а доставка и дорога назад остались на вас. <b>В России</b> на возврат после выкупа обычно дают 14 дней.',
          chip: 'Доставка + дорога назад', look: ['Смотрим: строка «Возврат»', 'Возвратов: доля вернувших от выкупленных'] },
    ];

    function guideHTML() {
        const slides = SLIDES.map((s) => `<div class="nrlg-sl"><div class="nrlg-st"><b>${s.t}</b><small>${s.s}</small></div>
<div class="nrlg-two">${s.a.map((n) => `<img src="${IMG(n)}" alt="" loading="lazy">`).join('')}</div>
<div class="nrlg-say"><img class="nrlg-gl" src="${IMG(s.who)}" alt="" loading="lazy"><div class="nrlg-bub"><p>${s.say}</p><span class="nrlg-cst">${s.chip}</span><span class="nrlg-tp" tabindex="0" data-t="${esc(s.look[1])}">${s.look[0]}</span></div></div></div>`).join('');
        const rowC = (name, val, tip, o) => `<div class="nrlg-cr${o || ''}"><span>${name}</span><b${tip ? ` class="nrlg-tp" tabindex="0" data-t="${esc(tip)}"` : ''}>${val}</b></div>`;
        const calcSl = `<div class="nrlg-sl"><div class="nrlg-st"><b>4. Как это считает наш сайт</b><small>Берём финотчёт WB и делим на выкупленные штуки</small></div>
<div class="nrlg-calc">${rowC('Заказы', '3 347')}${rowC('Выкуп', '38%', '1 277 шт из 3 347 заказов')}${rowC('Отказ', '62%', '2 070 шт из 3 347 заказов')}${rowC('Возврат', '8%', '102 шт из 1 277 выкупленных')}
<div class="nrlg-ch">На 1 выкупленную штуку</div>${rowC('Доставка', '171', TIP.delivery)}${rowC('Отказы', '276', TIP.refusals)}${rowC('Назад', '89', TIP.back)}${rowC('Итого', '536', '171 + 276 + 89', ' tot')}</div>
<div class="nrlg-say"><img class="nrlg-gl" src="${IMG('A1')}" alt="" loading="lazy"><div class="nrlg-bub"><p>Мы берём из финотчёта WB, сколько заказов выкупили, отказались и вернули, и всю логистику по ним. Делим на выкупленные штуки: так видно, во сколько вам обходится одна продажа. <b>Наведите на процент или цифру</b>, и увидите точное количество. Цифры здесь для примера.</p></div></div></div>`;
        // Слайды 5–7: замеры WB (оферта п. 13.3). Цифры из нашего кабинета, оверсайз чёрный, 14.12.2026.
        const bubSl = (t, sub, body, who, say, chip) => `<div class="nrlg-sl"><div class="nrlg-st"><b>${t}</b><small>${sub}</small></div>
${body}<div class="nrlg-say"><img class="nrlg-gl" src="${IMG(who)}" alt="" loading="lazy"><div class="nrlg-bub"><p>${say}</p><span class="nrlg-cst">${chip}</span></div></div></div>`;
        const measSl = bubSl('5. Замер WB', 'WB сам меряет упаковку на складе',
            `<div class="nrlg-calc">${rowC('Карточка', '45×35×4 · 6,30 л')}${rowC('Замер WB', '35×4×44 · 6,16 л')}${rowC('Отклонение', '0,98')}${rowC('Доставка по замеру', '213,7 сом', 'Формула: (46 + 14 × (литры − 1)) × 1,7 × курс сома. Для 6,16 л это 213,7 сом, в финотчёте 213,6–213,9', ' tot')}</div>`,
            'A2', 'Пока замера нет, WB считает по карточке. После замера по нему: <b>одна единица замерена, и габариты действуют на весь артикул</b>. Результат появляется на следующий день в «Аналитика → Отчёты → Отчёт по удержаниям». Нет габаритов в карточке: тариф ×25.', 'Тариф по замеру');
        const kgSl = bubSl('6. Штраф за габариты', 'Если замер больше карточки',
            `<div class="nrlg-calc"><div class="nrlg-ch">Отклонение = объём замера ÷ объём карточки</div>${rowC('до 1,1', 'Кг 0 · штрафа нет')}${rowC('1,1 – 1,5', 'Кг 5')}${rowC('больше 1,5', 'Кг 10')}${rowC('замер до 2 л', 'Кг 0 всегда', 'Если объём по замеру 2 л и меньше, штрафа нет при любом отклонении')}${rowC('Штраф за 1 шт', 'тариф × Кг', 'От 100 до 10 000 сом за единицу, берётся при выкупе или отказе', ' tot')}</div>`,
            'A3', 'Кг живёт <b>30 дней</b> после замера. Если поправить габариты в карточке, на следующий день он пересчитается. Тариф доставки при этом остаётся по замеру: его снижает только новый замер.', 'Кг действует 30 дней');
        const reSl = bubSl('7. Перезамер', 'Что делать, если замер завышен',
            `<div class="nrlg-calc">${rowC('День 0', 'WB замеряет')}${rowC('День 1', 'Отчёт и фото', 'Аналитика → Отчёты → Отчёт по удержаниям')}${rowC('Дни 1–7', 'Допзамер', 'Можно запросить, если фото нечёткие или не совпадают с размерами. WB делает, если товар на складе')}${rowC('День 30', 'Кг истекает')}${rowC('Цена после замера', 'через 4–10 дней', 'По нашему финотчёту новый замер заменяет старый, даже если он меньше', ' tot')}</div>`,
            'A1', 'Для перезамера: напишите в поддержку список артикулов, отгрузите FBO на любой СЦ и скажите при приёмке «замерить». Упаковка плоская, <b>40×31×4 см</b>, без воздуха. Через неделю сверьте цену «К клиенту» в РНП.', 'Подпишите короб «НА ПЕРЕОБМЕР WB»');
        return `<div class="nrlg-ov" id="nrlg-ov" onclick="if(event.target===this)NrRnpLogi.closeGuide()"><div class="nrlg-dlg" role="dialog" aria-modal="true" aria-labelledby="nrlg-et">
<button class="nrlg-x" type="button" aria-label="Закрыть" onclick="NrRnpLogi.closeGuide()">×</button>
<h3 id="nrlg-et">Логистика WB простыми словами</h3><div class="nrlg-sub">За что берут деньги, как считает сайт и как работают замеры. Доставка до ПВЗ платная всегда.</div>
<div class="nrlg-car" id="nrlg-car">${slides}${calcSl}${measSl}${kgSl}${reSl}</div>
<div class="nrlg-nv"><button class="nrlg-ar" type="button" aria-label="Назад" onclick="NrRnpLogi.go(-1)">‹</button><div class="nrlg-dots" id="nrlg-dots"><i class="on"></i>${'<i></i>'.repeat(SLIDES.length + 3)}</div><button class="nrlg-ar" type="button" aria-label="Дальше" onclick="NrRnpLogi.go(1)">›</button></div>
</div></div>`;
    }

    let _keyH = null;
    function openGuide() {
        if (typeof document === 'undefined') return;
        closeGuide();
        document.body.insertAdjacentHTML('beforeend', guideHTML());
        const car = document.getElementById('nrlg-car');
        car.addEventListener('scroll', () => {
            const n = Math.round(car.scrollLeft / Math.max(1, car.clientWidth));
            document.querySelectorAll('#nrlg-dots i').forEach((i, k) => i.classList.toggle('on', k === n));
        }, { passive: true });
        _keyH = (e) => { if (e.key === 'Escape') closeGuide(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
        document.addEventListener('keydown', _keyH);
    }
    function closeGuide() {
        const o = document.getElementById('nrlg-ov');
        if (o) o.remove();
        if (_keyH) { document.removeEventListener('keydown', _keyH); _keyH = null; }
    }
    function go(d) {
        const c = document.getElementById('nrlg-car');
        if (c) c.scrollBy({ left: d * c.clientWidth, behavior: 'smooth' });
    }

    const api = { calc, tableHTML, fmt, pct, guideHTML, openGuide, closeGuide, go, SLIDES };
    if (typeof window !== 'undefined') window.NrRnpLogi = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
