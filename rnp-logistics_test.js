const assert = require('assert');
const L = require('./rnp-logistics.js');
const row = { sold: 1277, cancels: 2070, returns: 102, d_sale: 218533.54, d_cancel: 352529.59, d_back: 113856.21 };
const c = L.calc(row, 1.5);
assert.ok(c, 'calc');
const s = JSON.stringify(c);
assert.ok(/3347/.test(s) && /171/.test(s) && /276/.test(s) && /89/.test(s) && /536/.test(s), s);
const html = L.tableHTML({ cols: [], skel: true, imgHtml: () => '', label: 'x' });
assert.ok(/rnp-lg/.test(html));
assert.ok(typeof L.guideHTML === 'function');
console.log('rnp-logistics_test ok');

// Закрепление слева при прокрутке: колонка «Σ» помечена lg-sc, таблица с «Σ» получает lg-hasS (владелец, 15 декабря 2026).
{
    const L2 = require('./rnp-logistics.js');
    const cell = L2.calc({ sold: 10, cancels: 20, returns: 1, d_sale: 2000, d_cancel: 3000, d_back: 900 }, 4);
    const html = L2.tableHTML({ cols: [{ sigma: true, a: { nm_id: 0 }, cat: 'Σ', cell }, { a: { nm_id: 5 }, cat: 'К', cell }] });
    if (!/class="rnp-lg lg-hasS"/.test(html)) throw new Error('нет lg-hasS у таблицы с Σ');
    if (!/<td class="lg-sc"/.test(html)) throw new Error('ячейки Σ без lg-sc');
    const html2 = L2.tableHTML({ cols: [{ a: { nm_id: 5 }, cat: 'К', cell }] });
    if (/lg-hasS|lg-sc/.test(html2)) throw new Error('lg-hasS без Σ');
    console.log('ok   закрепление Σ в логистике');
}

// Гайд: слайды про замеры (5–7) и столько же точек
{
    const h = L.guideHTML();
    assert.strictEqual((h.match(/class="nrlg-sl"/g) || []).length, 7);
    assert.strictEqual((h.match(/<i class="on"><\/i>|<i><\/i>/g) || []).length, 7);
    assert.ok(h.includes('5. Замер WB') && h.includes('6. Штраф за габариты') && h.includes('7. Перезамер'));
    console.log('ok guide measure slides');
}

// Строки «Замер актив» и «Карточка»: габариты, литры, дата замера, «замера нет»
{
    const cell = (extra, lit) => L.calc({ sold: 10, cancels: 20, returns: 1, d_sale: 2000, d_cancel: 3000, d_back: 900 }, lit, extra);
    const cols = [
        { a: { nm_id: 1 }, cat: 'Костюмы', cell: cell({ dims: '45×35×4', zam: { dims: '35×4×44', litres: 6.16, date: '07.11' } }, 6.3) },
        { a: { nm_id: 2 }, cat: 'Костюмы', cell: cell({ dims: '5×35×3', implied: 7.9 }, 0.525) },
        { a: { nm_id: 0 }, sigma: true, cat: 'Σ', cell: cell({ na: true }, 5) },
    ];
    const h = L.tableHTML({ cols, label: (a) => String(a.nm_id) });
    assert.ok(h.includes('Замер актив') && h.includes('Карточка'), 'строки есть');
    assert.ok(h.includes('35×4×44') && h.includes('07.11'), 'замер: габариты и дата');
    assert.ok(h.includes('45×35×4') && h.includes('5×35×3'), 'карточка: габариты');
    assert.ok(h.includes('замера нет') && h.includes('≈ 7,9'), 'без замера: объём по тарифу');
    assert.ok(h.includes('lg-zam') && h.includes('lg-lit'), 'классы строк');
    console.log('ok замер актив и карточка');
}
