/** Товары → Маркировка: один цвет одной строкой одинаковой высоты, раскрытие, две отметки, откат при ошибке, поиск, F5. ПК и телефон. Запуск: node e2e/marking.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const EMAIL = 'makstoychubek@gmail.com';
const mk = (n, name, variant, grp, sizes, x) => sizes.map((size, i) => Object.assign({ id: `00000000-0000-4000-8000-0000000${n}${String(i).padStart(2, '0')}`, cabinet_id: CAB, gtin: '04707278' + n + String(i).padStart(2, '0'), brand: 'ZEVINA', name, variant, size, wb_barcode: '20' + n + i, grp, sort: n * 100 + i, nm_id: 5, wb_article: 'wb_' + name, composition: 'полиэстер 90%спандекс 10%', tnved: '6104130000', teksher: false, vbarkod: false }, x));
const rows = () => [...mk(100, 'костюм укор1', 'ЧЕРНЫЙ', 'Костюм', ['36', '38', '40', '42', '44', '46', '48', '50', '52', '54', '56', '58']), ...mk(200, 'свитер1', 'Бордо', 'Свитер', ['40-48', '50-56'], { note: 'На модерации, дописать % состава' }), ...mk(300, 'пиджак квад10', 'айвори', 'Пиджак', ['40', '42'], { gtin: null, wb_barcode: '', nm_id: null, wb_article: '' })];
async function run(browser, base, phone) {
    const tag = phone ? 'телефон: ' : 'ПК: ', calls = []; let fail = false;
    const { page } = await openApp(browser, base, {
        phone, userId: ADMIN_ID, email: EMAIL, latencyMs: 30,
        rpcs: { is_super_admin: true, marking_set: (b) => { if (fail) throw new Error('x'); calls.push(b); return b.p_ids.length; } },
        tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], rnp_articles: Array.from({ length: 174 }, (_, i) => i + 5).map((nm) => ({ id: 'a' + nm, cabinet_id: CAB, nm_id: nm, name: 'арт_' + nm, subject_name: 'Костюмы', imt_id: nm % 2 ? 200 : 100, card_title: nm % 2 ? 'Кимоно' : 'Рубашка', is_active: true })), rnp_daily_data: [], gtin_codes: rows() },
    });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.evaluate(() => NrNav.go('rnp', 'gtin'));
    await page.waitForSelector('.mk-nm .mk-art', { timeout: 12000 }); await page.waitForTimeout(400);
    const hs = () => page.$$eval('.mk-row', (x) => x.map((e) => Math.round(e.getBoundingClientRect().height)));
    const H = await hs(); assert.strictEqual(H.length, 3, tag + 'три цвета'); assert.strictEqual(new Set(H).size, 1, tag + 'высота одна: ' + H);
    assert.deepStrictEqual(await page.evaluate(() => { const r = document.querySelector('.mk-it[data-i="0"]'), t = (c) => r.querySelector(c).textContent; return [t('.mk-art'), t('.mk-wb'), t('.mk-own'), t('.mk-cmp .mk-cp'), t('.mk-tn .mk-cp'), t('.mk-sz b')]; }), ['wb_костюм укор1', 'WB 5', 'костюм укор1', 'Полиэстер 90%, спандекс 10%', '6104130000', '12'], tag + 'состав и ТН-ВЭД в строке, размеры цифрой');
    assert.strictEqual(await page.textContent('.mk-it[data-i="2"] .mk-sz small'), '2 без GTIN', tag + 'сказано, у скольких размеров нет GTIN');
    await page.evaluate(() => { window.__cp = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (v) => { window.__cp.push(v); return Promise.resolve(); } } }); });
    for (const c of ['.mk-art', '.mk-wb', '.mk-own', '.mk-cmp .mk-cp', '.mk-tn .mk-cp']) await page.click('.mk-it[data-i="0"] ' + c);
    assert.deepStrictEqual(await page.evaluate(() => window.__cp), ['wb_костюм укор1', '5', 'костюм укор1', 'Полиэстер 90%, спандекс 10%', '6104130000'], tag + 'нажатие копирует'); assert.strictEqual(await page.$('.mk-in'), null, tag + 'копирование не раскрывает строку');
    const em = (i, f) => page.textContent(`[data-a="${i}"][data-f="${f}"] em`);
    assert.ok(await page.$eval('[data-a="2"][data-f="teksher"]', (b) => b.disabled), tag + 'без GTIN отметки закрыты');
    await page.click('[data-a="0"][data-f="teksher"]'); assert.strictEqual(await em(0, 'teksher'), '12/12', tag + 'весь цвет отмечен сразу');
    assert.strictEqual(await page.$('.mk-in'), null, tag + 'отметка не раскрывает строку');
    await page.waitForTimeout(200); assert.strictEqual(calls[0].p_ids.length, 12); assert.strictEqual(calls[0].p_field, 'teksher'); assert.strictEqual(calls[0].p_value, true);
    await page.click('.mk-it[data-i="1"] .mk-chev'); assert.strictEqual(await page.$$eval('.mk-it[data-i="1"] .mk-ln:not(.h)', (x) => x.length), 2, tag + 'у свитера два размера'); assert.strictEqual(await page.isVisible('.mk-ln.h'), !phone, tag + 'шапка размеров только на ПК');
    assert.deepStrictEqual(await page.$$eval('.mk-it[data-i="1"] .mk-nt', (x) => x.map((e) => [e.textContent, e.scrollWidth <= e.clientWidth + 1])), [['На модерации, дописать % состава', true], ['На модерации, дописать % состава', true]], tag + 'комментарий у каждого GTIN, помещается целиком');
    await page.screenshot({ path: '/tmp/marking-note-' + (phone ? 'phone' : 'pc') + '.png' });
    await page.click('[data-s="1,1"][data-f="vbarkod"]'); assert.strictEqual(await em(1, 'vbarkod'), '1/2'); await page.waitForTimeout(250);
    fail = true; assert.strictEqual(await page.evaluate(() => { document.querySelector('[data-s="1,0"][data-f="vbarkod"]').click(); return document.querySelector('[data-a="1"][data-f="vbarkod"] em').textContent; }), '2/2', tag + 'отметка видна сразу');
    await page.waitForFunction(() => document.querySelector('[data-a="1"][data-f="vbarkod"] em').textContent === '1/2', null, { timeout: 8000 }); fail = false;
    if (phone) { await page.$eval('.mk-wrap', (w) => { w.scrollTop = w.scrollHeight; }); await page.waitForTimeout(150); const [a, b] = await page.evaluate(() => [[...document.querySelectorAll('.mk-it')].pop().getBoundingClientRect().bottom, innerHeight]); assert.ok(a < b - 80, tag + 'последняя строка не под нижней панелью: ' + a + ' из ' + b); }
    else { const c = await page.evaluate(() => { const g = (e) => { while (e && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(e).backgroundColor)) e = e.parentElement; return getComputedStyle(e).backgroundColor; }; return [g(document.querySelector('.mk-hd')), g(document.querySelector('.mk-wrap'))]; }); assert.strictEqual(c[0], c[1], tag + 'шапка таблицы того же тона, что страница'); const col = await page.evaluate(() => { const x = (s) => [...document.querySelector(s).children].flatMap((e) => e.className === 'mk-chs' ? [...e.children] : [e]).map((e) => Math.round(e.getBoundingClientRect().left)); return [x('.mk-hd').slice(1, 8), x('.mk-row').slice(1, 8)]; }); assert.deepStrictEqual(col[0], col[1], tag + 'колонки стоят под своими подписями'); }
    await page.screenshot({ path: '/tmp/marking-' + (phone ? 'phone' : 'pc') + '.png' });
    assert.strictEqual(await page.$('#rnp-gtin-pane input:not(.mk-q)'), null, tag + 'править больше нечего');
    if (!phone) {
        assert.strictEqual(await page.textContent('[data-strip="marking"] .rnp-all-btn span'), '174', tag + 'полоса: «Общее» по всем артикулам');
        assert.ok(await page.evaluate(() => document.querySelector('[data-strip="marking"] .rps-tabs').getBoundingClientRect().right <= document.querySelector('.mk-wrap').getBoundingClientRect().right + 1), tag + 'полоса прокручивается внутри страницы');
        await page.screenshot({ path: '/tmp/marking-strip.png' });
        assert.ok(await page.$('[data-strip="marking"] .rnp-all-btn.active'), tag + 'по умолчанию «Общее»');
        await page.click('[data-strip="marking"] [data-v="6"]'); assert.deepStrictEqual(await page.$$eval('.mk-it .mk-nm b', (x) => x.map((e) => e.textContent)), ['арт_6'], tag + 'у артикула без GTIN так и сказано');
        await page.click('[data-strip="marking"] .rnp-all-btn'); assert.strictEqual((await hs()).length, 3);
        assert.ok(!(await page.isVisible('.mk-q')), tag + 'поиск спрятан'); await page.keyboard.press('Control+f'); assert.ok(await page.isVisible('.mk-q'), tag + 'Ctrl+F открывает поиск');
    }
    await page.fill('.mk-q', '20200'); assert.strictEqual((await hs()).length, 1, tag + 'поиск по баркоду'); if (phone) await page.fill('.mk-q', ''); else { await page.keyboard.press('Escape'); assert.ok(!(await page.isVisible('.mk-q')), tag + 'Esc закрывает'); }
    assert.strictEqual(await page.$('.mk-f'), null, tag + 'кнопок фильтра нет');
    await page.waitForFunction(() => document.querySelector('.mk-grp').textContent === 'Кимоно2', null, { timeout: 16000 });
    assert.deepStrictEqual(await page.$$eval('.mk-grp', (x) => x.map((e) => e.textContent)), ['Кимоно2', 'Пиджак · нет в РНП1'], tag + 'список делится по связкам РНП');
    if (!phone) {
        const want = await page.evaluate(() => RNP.groupsView().map((g) => g.name + g.nms.join()));
        assert.deepStrictEqual(await page.$$eval('[data-strip="marking"] .rnp-cat-group', (x) => x.map((e) => e.querySelector('.rnp-cat-name').textContent + [...e.querySelectorAll('[data-sk="nm"]')].map((b) => b.dataset.v).join())), want, tag + 'связки и порядок те же, что в РНП'); assert.strictEqual(want.length, 2);
        await page.click('[data-strip="marking"] .rnp-cat-header[data-v="Кимоно"] .rnp-cat-name');
        assert.deepStrictEqual(await page.$$eval('.mk-grp', (x) => x.map((e) => e.textContent)), ['Кимоно2', 'GTIN не заведены86'], tag + 'видна только выбранная связка'); await page.screenshot({ path: '/tmp/marking-strip.png' });
        await page.click('[data-strip="marking"] .rnp-all-btn');
    }
    const grp = () => page.$$eval('.mk-grp', (x) => x.map((e) => e.textContent)), ss = (s) => page.click(`[data-ss="${s}"]`);
    assert.deepStrictEqual(await page.$$eval('[data-ss]', (x) => x.map((e) => e.textContent)), ['Лето', 'Осень', 'Зима', 'Весна', 'Всесезонные'], tag + 'кнопки сезонов');
    await ss('Зима'); assert.deepStrictEqual(await grp(), ['Свитер1'], tag + 'сезон показывает свои модели');
    await ss('Лето'); assert.deepStrictEqual(await grp(), []); assert.ok(/пока нет/.test(await page.textContent('.mk-list')), tag + 'пустой сезон подписан');
    await page.screenshot({ path: '/tmp/marking-season-' + (phone ? 'phone' : 'pc') + '.png' });
    if (!phone) { await page.click('[data-strip="marking"] .rnp-all-btn'); assert.strictEqual(await page.$('[data-ss][aria-pressed="true"]'), null, tag + '«Общее» снимает сезон'); assert.strictEqual((await grp()).length, 2); await ss('Лето'); }
    await ss('Лето'); assert.strictEqual((await grp()).length, 2, tag + 'повторное нажатие показывает всё'); await ss('Зима');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + 'нет сдвига вбок');
    await page.reload(); await page.waitForSelector('.mk-in', { timeout: 15000 }); assert.deepStrictEqual(await grp(), ['Свитер1'], tag + 'после F5 тот же сезон');
    assert.deepStrictEqual(errs, [], tag + errs.join('; ')); console.log('ok   ' + tag + 'маркировка');
}
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try { const b = 'http://127.0.0.1:' + srv.address().port; await Promise.all([run(browser, b, false), run(browser, b, true)]); } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
