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
