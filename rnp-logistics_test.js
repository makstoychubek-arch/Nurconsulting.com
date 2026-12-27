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


// Гайд: слайды про замеры (5–7) и столько же точек
{
    const h = L.guideHTML();
    assert.strictEqual((h.match(/class="nrlg-sl"/g) || []).length, 7);
    assert.strictEqual((h.match(/<i class="on"><\/i>|<i><\/i>/g) || []).length, 7);
    assert.ok(h.includes('5. Замер WB') && h.includes('6. Штраф за габариты') && h.includes('7. Перезамер'));
    console.log('ok guide measure slides');
}

// Вид «как По артикулам»: одна строка шапки с фото, «ИТОГ», цвет атрибутами, без прежних классов
{
    const cell = (extra, lit) => L.calc({ sold: 10, cancels: 20, returns: 1, d_sale: 2000, d_cancel: 3000, d_back: 900 }, lit, extra);
    const cols = [
        { a: { nm_id: 1 }, cat: 'Свитера', cell: cell({ dims: '45×35×4', zam: { dims: '35×4×44', litres: 6.16, date: '07.11' } }, 6.3) },
        { a: { nm_id: 2 }, cat: 'Костюмы', cell: cell({ dims: '5×35×3', implied: 7.9 }, 0.525) },
    ];
    const h = L.tableHTML({ cols, total: L.calc(row, null), label: (a) => String(a.nm_id), tone: (k, dir) => (i) => (i === 0 ? { attrs: ` data-hs="${dir}"`, style: '--hv:.5' } : null) });
    const n = (re) => (h.match(re) || []).length;
    assert.ok(h.includes('35×4×44') && h.includes('07.11') && h.includes('>6,2<'), 'замер: габариты, литры и дата');
    assert.ok(h.includes('45×35×4') && h.includes('5×35×3'), 'карточка: габариты');
    assert.ok(h.includes('>нет<') && h.includes('7,9') && h.includes('rnp-lg-soft'), 'без замера: объём по тарифу серым');
    assert.strictEqual(n(/rnp-byart-gstart/g), 1, 'новая группа отделена'); assert.ok(!h.includes('Костюмы'), 'строки с названиями групп нет');
    assert.ok(h.includes('ИТОГ<small>') && /3\s347/.test(h), '«ИТОГ» по сумме');
    assert.strictEqual(n(/data-hs="high"/g), 1); assert.strictEqual(n(/data-hs="low"/g), 7); assert.ok(!/lg-best|lg-worst|lg-gn/.test(h));
    for (const r of h.match(/<tr[ >].*?<\/tr>/g).slice(1)) if (!r.includes('rnp-section-hdr')) assert.strictEqual((r.match(/<td/g) || []).length, 5, 'клеток поровну');
    const sk = L.tableHTML({ cols: cols.map((c) => ({ ...c, cell: null })), skel: true });
    assert.strictEqual((sk.match(/<tr/g) || []).length, n(/<tr/g), 'каркас той же высоты'); assert.ok(sk.includes('rnp-lsk') && !sk.includes('>0<'));
    console.log('ok вид «как По артикулам»');
}
