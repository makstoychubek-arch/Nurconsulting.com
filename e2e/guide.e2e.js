/** Девушка объясняет каждую страницу: кнопка видна и нажимается, окно в цветах темы и помещается, деньги рекламы и список списаний.
 * Запуск: node e2e/guide.e2e.js (RP_PHONE=1 телефон, TH=ios светлая тема, SHOT=папка для снимков) */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const phone = !!process.env.RP_PHONE, th = process.env.TH || 'neon', shot = process.env.SHOT;
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), up = (n, num, s) => ({ updTime: day(n) + 'T12:00:00+03:00', updNum: num, updSum: s, paymentType: 'Баланс', advertId: 1 });
const money = { balance: { data: { balance: 0, net: 744483, bonus: 0, currency: 'KGS' } }, spend: { data: [up(0, 0, 1200), up(2, 3, 9000), up(5, 3, 9000), up(6, 2, 70000), up(12, 2, 1000), up(13, 1, 500), up(30, 1, 500)] }, payments: { data: [] } };
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), bad = [];
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: 'admin@example.com', latencyMs: 20, rpcs: { is_super_admin: true },
            tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'admin@example.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }] },
            functions: { 'wb-proxy': async (b) => (b && b.action === 'advert_money' ? money : {}) } });
        const errs = []; page.on('pageerror', (e) => errs.push(e.message));
        await page.evaluate((t) => { localStorage.setItem('nr_theme', t); document.documentElement.setAttribute('data-theme', t); }, th);
        const look = async (name) => {
            const sel = name === 'Дашборд' && phone ? '.ng-p' : '.header-page-title .ng-b';
            const hit = await page.evaluate((s) => { const b = document.querySelector(s), r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!e || !b.contains(e)) return false; b.click(); return true; }, sel);
            if (!hit) return bad.push(name + ': кнопка закрыта или не видна'); await page.waitForTimeout(120);
            const r = await page.evaluate((th) => {
                const o = document.getElementById('nrlg-ov'); if (!o) return null; const d = o.querySelector('.nrlg-dlg'), b = d.getBoundingClientRect(), lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m[0]; };
                const cut = [...o.querySelectorAll('.nrlg-sl')].filter((s) => s.scrollWidth > s.clientWidth + 1).length, scr = [...o.querySelectorAll('.nrlg-sl')].filter((s) => s.scrollHeight > s.clientHeight + 1).length;
                return { sub: o.querySelector('.nrlg-sub').textContent, fits: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, text: (th === 'ios' ? Math.max : Math.min)(...[...o.querySelectorAll('.nrlg-st b, .nrlg-bub p, .nrlg-cr b, .nrlg-cr span')].map((x) => lum(getComputedStyle(x).color))), cut, scr, img: [...o.querySelectorAll('img')].every((i) => !i.complete || i.naturalWidth > 0), top: o.contains(document.elementFromPoint(innerWidth / 2, 20)) };
            }, th);
            if (!r) return bad.push(name + ': окно не открылось');
            if (name.split(' – ').pop() !== r.sub) bad.push(name + ': объясняет «' + r.sub + '»');
            if (!r.fits || r.cut || r.scr || !r.img || !r.top) bad.push(name + ': ' + JSON.stringify(r));
            if (th === 'ios' ? r.text > 90 : r.text < 170) bad.push(name + ': текст не под тему ' + r.text);
            await page.keyboard.press('Escape'); if (await page.evaluate(() => !!document.getElementById('nrlg-ov'))) bad.push(name + ': Esc не закрыл');
        };
        const go = [['Дашборд', "showTab('dashboard')"], ['РНП – Общий', "NrNav.go('rnp','rnp')"], ['РНП – План/факт', "showTab('rnp-planfact')"], ['РНП – Планирование', "showTab('rnp-planning')"], ['РНП – Финансовый отчёт', "showTab('rnp-finrep')"], ['Товары – Цены', "NrNav.go('rnp','prices')"],
            ['Товары – Маркировка', "NrNav.go('rnp','gtin')"], ['Товары – Сезоны', "NrNav.go('rnp','seasons')"], ['Товары – Заказ на производство', "NrNav.go('rnp','orders')"], ['Товары – План запусков', "NrNav.go('rnp','launch')"], ['Товары – Топ-50', "NrNav.go('rnp','top')"],
            ['Продвижение – Акции', "NrNav.go('advertising','promo')"], ['Продвижение – Раздачи', "NrNav.go('advertising','give')"], ['Продвижение – Контент', "NrNav.go('advertising','content')"], ['Логистика – Задачи', "NrNav.go('goods-groups','tasks')"], ['Логистика – Расходы', "NrNav.go('goods-groups','exp')"],
            ['Логистика – Штрафы', "showTab('phone-fines')"], ['Инструменты – А/Б тесты', "showTab('ab-testing')"], ['Инструменты – Отзывы', "showTab('phone-reviews')"], ['Инструменты – Агенты', "showTab('agents')"], ['Аналитика – ABC', "NrNav.go('analytics','abc')"], ['Настройки', "showTab('settings')"], ['Продвижение – Кампании', "NrNav.go('advertising','ads')"]];
        for (const [n, js] of go) { await page.evaluate(js); await page.waitForTimeout(350); await look(n); }
        // деньги рекламы
        await page.waitForFunction(() => !document.querySelector('#nr-adb .nrs'), null, { timeout: 8000 });
        const t = await page.evaluate(() => document.getElementById('nr-adb').innerText.replace(/\s+/g, ' ')); assert.ok(/744 483 сом/.test(t) && /1 200/.test(t) && /18 000/.test(t), t);
        if (shot) await page.screenshot({ path: shot + '/adb.png' });
        await page.click('[data-adb]'); await page.waitForTimeout(400); assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.adb-l li').length), 3, 'копится и два документа, обрезанный не показан');
        if (shot) await page.screenshot({ path: shot + '/list.png' });
        await page.click('.pp .adb-g'); await page.waitForTimeout(400);
        for (let i = 0; i < 5; i++) { if (shot) await page.screenshot({ path: shot + '/s' + i + '.png' }); if (i === 3) assert.ok(/70 000|71 000/.test(await page.evaluate(() => document.querySelector('.ng-w').innerText)), 'неделя из настоящих списаний'); await page.evaluate(() => document.querySelector('.nrlg-go').click()); await page.waitForTimeout(600); }
        assert.ok(!(await page.evaluate(() => document.getElementById('nrlg-ov'))), '«Понятно» закрывает');
        assert.deepStrictEqual(errs, []); assert.deepStrictEqual(bad, []);
        console.log('ok: объяснения ' + go.length + ' страниц, деньги рекламы (' + (phone ? 'телефон' : 'ПК') + ', ' + th + ')');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
