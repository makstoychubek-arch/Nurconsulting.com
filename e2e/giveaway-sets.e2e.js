/**
 * Раздачи карточками (макет «Раздачи в спейсе», 30 ноября 2026): список, создание, три листа, «Готово» создаёт строки, настройки.
 * Запуск: node e2e/giveaway-sets.e2e.js
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const today = () => { const d = new Date(Date.now() + 3 * 3600e3); return String(d.getUTCDate()).padStart(2, '0') + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.' + d.getUTCFullYear(); };
const baseTables = (sets) => ({
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'admin@example.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'ИП МАРС', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [{ id: 1, cabinet_id: CAB, nm_id: 1939974887, name: 'Пижама 3в1 шоколадный', is_active: true, cost_price: 680, logistics_unit: 130, photo_url: '' }, { id: 2, cabinet_id: CAB, nm_id: 1939871819, name: 'Пижама 2в1 шоколадный', is_active: true, cost_price: 380, logistics_unit: 100, photo_url: '' }],
    giveaway_sheets: [], giveaways: [], giveaway_sets: sets, giveaway_set_rows: [],
});

(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const url = 'http://127.0.0.1:' + srv.address().port;
        // 1. Кабинет без раздач: карточка «Раздач пока нет» с кнопкой
        const env = await openApp(browser, url, { userId: ADMIN_ID, email: 'admin@example.com', latencyMs: 20, rpcs: { is_super_admin: true }, tables: baseTables([]), functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        await page.evaluate(() => showTab('advertising'));
        await page.waitForSelector('#nr-ads-tabs [data-av="give"]', { state: 'attached', timeout: 10000 });
        await page.evaluate(() => NrNav.go('advertising', 'give'));
        await page.waitForSelector('#nr-ads-give .gs-empty', { timeout: 6000 });
        assert.ok(/Раздач пока нет/.test(await page.textContent('#nr-ads-give .gs-empty')));
        console.log('ok   кабинет без раздач: «Раздач пока нет» и кнопка создания');
        // смена кабинета при открытых «Раздачах» сразу грузит раздачи нового кабинета
        const reads = () => env.calls.filter((c) => c.kind === 'read' && c.table === 'giveaway_sets').length;
        const r0 = reads();
        await page.evaluate(() => { currentCabinetId = 'dddddddd-0000-0000-0000-000000000009'; document.dispatchEvent(new CustomEvent('cabinet-changed', { detail: { cabinetId: currentCabinetId } })); });
        assert.ok(await until(() => reads() > r0), 'после смены кабинета раздачи нового кабинета запрошены');
        await page.evaluate((id) => { currentCabinetId = id; document.dispatchEvent(new CustomEvent('cabinet-changed', { detail: { cabinetId: id } })); }, CAB);
        await page.waitForSelector('#nr-ads-give .gs-empty', { timeout: 6000 });
        console.log('ok   смена кабинета обновляет раздачи');
        // 2. Создание: выбор артикулов, количество, цена, комиссия 25% по умолчанию
        await page.click('#nr-ads-give .gs-empty [data-act="new"]');
        await page.waitForSelector('.gs-modal .gs-art', { timeout: 6000 });
        assert.strictEqual(await page.locator('.gs-modal .gs-art').count(), 2);
        await page.click('.gs-modal [data-pick="1939871819"]');
        const comm = await page.inputValue('.gs-modal [data-vc="1939871819"]'); assert.strictEqual(comm, '25', 'комиссия по умолчанию 25%');
        await page.fill('.gs-modal [data-vp="1939871819"]', '1700'); await page.fill('.gs-modal [data-vq="1939871819"]', '460');
        await page.fill('.gs-modal [data-cname]', 'Пижамы тест'); await page.press('.gs-modal [data-cname]', 'Tab');
        await page.click('.gs-modal [data-act="create"]');
        await page.waitForSelector('#nr-ads-give .gs-tabs', { timeout: 6000 });
        assert.strictEqual((await page.textContent('#page-title')).trim(), 'Пижамы тест', 'название раздачи в заголовке страницы');
        assert.ok(await until(() => env.calls.some((c) => c.kind === 'write' && c.table === 'giveaway_sets' && c.method === 'POST')), 'раздача записана в базу');
        console.log('ok   создание раздачи: артикул, цена, комиссия 25%, название');
        // 3. График: цифры по дням, «Готово» создаёт строки
        const tt = today();
        await page.fill('#nr-ads-give .gs-num[data-d="' + tt + '"]', '5'); await page.press('#nr-ads-give .gs-num[data-d="' + tt + '"]', 'Tab');
        await page.waitForSelector('#nr-ads-give [data-act="done"]:not([disabled])', { timeout: 6000 });
        assert.ok(/\+5/.test(await page.textContent('#nr-ads-give .gs-bar2')), 'видно «Будет: +5»');
        const writesBefore = env.calls.filter((c) => c.kind === 'write' && c.table === 'giveaway_set_rows').length;
        await page.click('#nr-ads-give [data-act="done"]');
        assert.ok(await until(() => env.calls.filter((c) => c.kind === 'write' && c.table === 'giveaway_set_rows').length > writesBefore), 'строки записаны');
        await page.click('#nr-ads-give [data-tab="rows"]');
        await page.waitForSelector('#nr-ads-give .gs-rt tbody tr[data-r]', { timeout: 6000 });
        assert.strictEqual(await page.locator('#nr-ads-give .gs-rt tbody tr[data-r]').count(), 5, '5 строк ровно по графику');
        assert.strictEqual(await page.locator('#nr-ads-give .gs-rt thead th').count(), 26, 'все колонки листа');
        assert.ok(await page.locator('#nr-ads-give .gs-dp.no.on').count() === 1 && await page.locator('#nr-ads-give [data-act="approve"]').count() === 1, 'сегодняшний день красный и есть кнопка «Согласовать день»');
        assert.strictEqual(await page.locator('#nr-ads-give [data-q], #nr-ads-give [data-act="addrow"]').count(), 0, 'постоянной строки поиска и «Добавить строку» нет');
        assert.ok(/Занято/.test(await page.textContent('#nr-ads-give .gs-day1')) && await page.locator('#nr-ads-give .gs-strip').count() === 0, 'показатели в одной строке с днём, больших карточек нет');
        // «Согласовать день» пишет план дня и для Алины (alina_settings.dayPlan), плашка становится «согласован»
        await page.click('#nr-ads-give [data-act="approve"]');
        assert.ok(await until(() => env.calls.some((c) => c.kind === 'write' && c.table === 'alina_settings')), 'план дня записан в настройки Алины');
        assert.ok(/план согласован/.test(await page.textContent('#nr-ads-give .gs-day')) && await page.locator('#nr-ads-give .gs-dp.ok.on').count() === 1, 'день стал зелёным: плашка «план согласован»');
        // Ctrl+F открывает поиск по всей таблице, Esc закрывает
        await page.click('#nr-ads-give [data-tab="rows"]'); await page.waitForTimeout(200);
        await page.keyboard.press('Control+f'); await page.waitForSelector('#nr-ads-give .gs-find input', { timeout: 3000 });
        await page.fill('#nr-ads-give .gs-find input', 'шоколад'); await page.waitForTimeout(200);
        assert.ok(/найдено/.test(await page.textContent('#nr-ads-give .gs-find')), 'поиск показывает число найденного');
        await page.keyboard.press('Escape'); await page.waitForTimeout(200);
        assert.strictEqual(await page.locator('#nr-ads-give .gs-find').count(), 0, 'Esc закрывает поиск');
        // каркас: вкладки внизу на одном месте на всех листах, день и даты закреплены при прокрутке строк
        const tabY = async () => Math.round(await page.evaluate(() => document.querySelector('#nr-ads-give .gs-tabs').getBoundingClientRect().top));
        const yRows = await tabY();
        await page.click('#nr-ads-give [data-tab="calc"]'); await page.waitForTimeout(300);
        assert.strictEqual(await tabY(), yRows, 'вкладки не сдвигаются при переходе Раздачи → Калькулятор');
        await page.click('#nr-ads-give [data-tab="graph"]'); await page.waitForTimeout(300);
        assert.strictEqual(await tabY(), yRows, 'вкладки не сдвигаются на графике');
        await page.click('#nr-ads-give [data-tab="rows"]'); await page.waitForTimeout(300);
        const dayY0 = await page.evaluate(() => { const rw = document.querySelector('#nr-ads-give .gs-rows'); rw.scrollTop = 200; return Math.round(document.querySelector('#nr-ads-give .gs-day').getBoundingClientRect().top); });
        await page.waitForTimeout(100);
        assert.strictEqual(Math.round(await page.evaluate(() => document.querySelector('#nr-ads-give .gs-day').getBoundingClientRect().top)), dayY0, 'строка дня закреплена при прокрутке строк');
        console.log('ok   «Готово» создаёт строки ровно по графику, все 26 колонок, плашка дня');
        // 4. Калькулятор: формулы листа
        await page.click('#nr-ads-give [data-tab="calc"]');
        await page.waitForSelector('#nr-ads-give .gs-ct tbody tr', { timeout: 6000 });
        const cells = await page.evaluate(() => [...document.querySelectorAll('#nr-ads-give .gs-ct tbody tr:first-child td')].map((t) => (t.querySelector('input') ? t.querySelector('input').value : t.textContent.trim())));
        const clean = cells.map((x) => String(x).replace(/\s| /g, ''));
        assert.strictEqual(clean[2], '1700'); assert.strictEqual(clean[4], '1496', 'цена с СПП'); assert.strictEqual(clean[6], '425', 'комиссия ₽'); assert.strictEqual(clean[11], '1175', 'получаем за шт');
        console.log('ok   калькулятор: формулы как в листе (1496, 425, 1175)');
        // 5. Настройки: ссылка на Google сохраняется
        await page.click('#nr-ads-give [data-act="settings"]');
        await page.fill('.gs-modal [data-set="google_url"]', 'https://docs.google.com/spreadsheets/d/abc/edit'); await page.press('.gs-modal [data-set="google_url"]', 'Tab');
        assert.ok(await until(() => env.calls.some((c) => c.kind === 'write' && c.table === 'giveaway_sets' && c.method === 'PATCH')), 'настройки записаны');
        await page.click('.gs-modal [data-act="close"]');
        console.log('ok   настройки раздачи: ссылка на Google сохраняется');
        // 6. Обновление страницы: та же раздача, тот же лист и день сразу (без списка и без пустых мест), строки из кэша
        await page.click('#nr-ads-give [data-tab="rows"]');
        await page.waitForSelector('#nr-ads-give .gs-rt tbody tr[data-r]', { timeout: 6000 });
        await page.waitForTimeout(700);
        const first = await page.evaluate((cab) => {
            const host = document.getElementById('nr-ads-give');
            window.NrGiveawaySets._reset();
            const p = window.NrGiveawaySets.show({ host, supabase: supabase, cabinetId: cab });
            // сразу после вызова, до ответа сервера
            return { name: !!host.querySelector('.gs-tabs'), rows: host.querySelectorAll('.gs-rt tbody tr[data-r]').length, list: !!host.querySelector('.gs-grid'), tab: (host.querySelector('.gs-tab.on') || {}).textContent };
        }, CAB);
        assert.ok(first.name && !first.list, 'после обновления сразу открыта та же раздача, а не список');
        assert.strictEqual(first.tab, 'Раздачи', 'тот же лист');
        assert.strictEqual(first.rows, 5, 'строки показаны сразу из кэша');
        console.log('ok   после обновления: та же раздача, тот же лист, строки сразу из кэша');
        // 7. База не приняла правку: на экран и в память устройства возвращается прежнее значение, человек видит отказ
        const v7 = await page.evaluate((c) => { const set = JSON.parse(localStorage.getItem('nr_gs_' + c)).sets[0]; return { id: set.id, model: set.articles[0].name, set: { ...set, cabinet_id: c } }; }, CAB);
        await page.route(/\/rest\/v1\/giveaway_set(s|_rows)/, (r) => {
            const q = r.request();
            if (q.method() !== 'GET') return r.fulfill({ status: 400, json: { message: 'отказ базы' } });
            return r.fulfill({ json: /giveaway_set_rows/.test(q.url()) ? [{ id: 'r1', set_id: v7.id, pos: 1, data: { model: v7.model, kind: 'БЛОГЕР', order_date: tt, tg_link: '@prezhnii' } }] : [v7.set] });
        });
        await page.waitForTimeout(2500); // сайт несколько секунд помнит ответ на тот же запрос
        await page.evaluate((cab) => { window.NrGiveawaySets._reset(); return window.NrGiveawaySets.show({ host: document.getElementById('nr-ads-give'), supabase, cabinetId: cab }); }, CAB);
        // Раздача могла открыться сама (сайт помнит место), тогда карточки списка нет
        await page.waitForSelector('#nr-ads-give :is([data-open], [data-tab="rows"])'); if (await page.locator('#nr-ads-give [data-open]').count()) await page.click('#nr-ads-give [data-open]');
        await page.click('#nr-ads-give [data-tab="rows"]');
        await page.waitForSelector('#nr-ads-give tr[data-r="r1"]', { timeout: 6000 }).catch(async (e) => { console.log((await page.evaluate(() => document.getElementById('nr-ads-give').innerText)).slice(0, 900)); throw e; });
        const cell = page.locator('#nr-ads-give tr[data-r="r1"] input[data-k="tg_link"]');
        await cell.fill('@nepisano'); await cell.press('Tab');
        assert.ok(await until(async () => (await cell.inputValue()) === '@prezhnii'), 'строка вернулась к прежнему');
        assert.ok(await until(() => page.evaluate(() => /Строка не сохранилась/.test(document.body.innerText))), 'отказ виден');
        await page.click('#nr-ads-give [data-tab="graph"]');
        const day = '#nr-ads-give .gs-num[data-d="' + tt + '"]';
        await page.fill(day, '9'); await page.press(day, 'Tab');
        assert.ok(await until(async () => (await page.inputValue(day)) === '5'), 'график вернулся к 5');
        assert.ok(await page.evaluate((c) => !/:9[,}]/.test(JSON.stringify(JSON.parse(localStorage.getItem('nr_gs_' + c)).sets[0].schedule)), CAB), 'в памяти устройства тоже 5');
        console.log('ok   отказ базы возвращает прежние строку и график');
        // Окно раздачи закрывает весь экран: шапка и меню под фоном, окно по центру
        for (const w of [390, 1400]) {
            await page.setViewportSize({ width: w, height: 844 }); await page.click('#nr-ads-give [data-act="settings"]');
            const v = await page.evaluate(() => { const r = document.querySelector('.gs-veil').getBoundingClientRect(), m = document.querySelector('.gs-modal').getBoundingClientRect(); return { full: r.x === 0 && r.y === 0 && r.width === innerWidth && r.height === innerHeight, top: document.elementFromPoint(innerWidth / 2, 6).className, low: document.elementFromPoint(innerWidth / 2, innerHeight - 4).className, mid: Math.abs(m.left + m.width / 2 - innerWidth / 2) < 9 }; });
            assert.deepStrictEqual(v, { full: true, top: 'gs-veil on', low: 'gs-veil on', mid: true }, 'окно на ширине ' + w + ': ' + JSON.stringify(v));
            await page.keyboard.press('Escape'); assert.strictEqual(await page.locator('.gs-veil').count(), 0, 'Esc закрывает');
        }
        await page.setViewportSize({ width: 1280, height: 900 });
        console.log('ok   окно раздачи закрывает весь экран на телефоне и ПК');
        // Набор подряд: Tab ведёт в следующую клетку графика, а пришедшие данные не стирают набранное
        await page.unrouteAll({ behavior: 'ignoreErrors' });
        const where = () => page.evaluate(() => { const x = document.activeElement; return x && x.classList.contains('gs-num') ? x.dataset.d : (x && x.tagName) || ''; });
        const next = await page.evaluate((q) => { const l = [...document.querySelectorAll('#nr-ads-give .gs-num')]; return l[l.indexOf(document.querySelector(q)) + 1].dataset.d; }, day);
        await page.click(day); await page.keyboard.press('Control+A'); await page.keyboard.type('7'); await page.keyboard.press('Tab'); await page.waitForTimeout(80);
        assert.strictEqual(await where(), next, 'после Tab курсор в следующей клетке');
        await page.keyboard.type('4');
        const base = await page.evaluate((c) => JSON.parse(localStorage.getItem('nr_gs_' + c)).sets, CAB);
        await page.route(/rest\/v1\/giveaway_sets/, (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(base) }) : r.fallback()));
        await page.evaluate((c) => NrGiveawaySets.show({ host: document.getElementById('nr-ads-give'), supabase, cabinetId: c }), CAB); await page.waitForTimeout(500);
        const nx = '#nr-ads-give .gs-num[data-d="' + next + '"]';
        assert.strictEqual(await where(), next, 'курсор остался'); assert.strictEqual(await page.inputValue(nx), '4', 'набранное не стёрто');
        await page.keyboard.press('Tab'); await page.waitForTimeout(80);
        assert.strictEqual(await page.inputValue(nx), '4', 'и сохранено');
        console.log('ok   набор в графике подряд: курсор и набранное на месте');
        assert.deepStrictEqual(env.errors.filter((e) => !/404|400|favicon/.test(e)), [], 'в консоли нет ошибок');
        console.log('e2e «Раздачи карточками»: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
