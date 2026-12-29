/**
 * Аналитика: реклама, ABC, сезонность: живые строки из analytics_returns, карточки считаются, прежние строки остаются при смене площадки,
 * на телефоне (390) страница не уезжает вбок.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const ABC = [{ nm_id: 1, label: 'Свитер', photo_url: 'https://x/1.jpg', revenue: 9000, orders: 30 }, { nm_id: 2, label: 'Костюм', photo_url: '', revenue: 1000, orders: 5 }];
const PRICES = [{ nm_id: 1, label: 'Свитер', photo_url: '', changed_at: new Date(Date.now() - 20 * 864e5).toISOString(), old_price: 1000, new_price: 900, before_per_day: 10, after_per_day: 13, after_days: 7 }, { nm_id: 2, label: 'Костюм', photo_url: '', changed_at: new Date(Date.now() - 4 * 864e5).toISOString(), old_price: 2000, new_price: 2188, before_per_day: 34.6, after_per_day: 34.7, before_days: 7, after_days: 3, in_site: false }];
const SEASON = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (i + 1) * 864e5); return { day: d.toISOString().slice(0, 10), orders: 10 + i, revenue: 5000 }; });
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
};

(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let failed = 0;
    const t = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); } };
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'makstoychubek@gmail.com', tables, rpcs: { is_super_admin: true, analytics_abc: ABC, analytics_prices: PRICES, analytics_season: SEASON, analytics_season_months: [{ ym: new Date().getFullYear() + '-01', sales: 40 }, { ym: (new Date().getFullYear() - 1) + '-01', sales: 20 }] }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env;
        const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 1500, height: 900 });
        await page.evaluate(() => { showTab('analytics'); });
        await page.waitForSelector('#an-abc .ab-r[data-nm]', { timeout: 15000 }); // по умолчанию «Обзор» (e2e/abc.e2e.js), здесь таблица
        await page.click('#an2-mode [data-abv="table"]');
        await t('ABC: свитер класс A, костюм B', async () => {
            await page.waitForSelector('#an-abc .an2-sheet[data-live]', { timeout: 15000, state: 'attached' });
            const k = await page.evaluate(() => [...document.querySelectorAll('#an-abc .an2-kv')].map((x) => x.textContent.trim()));
            assert.deepStrictEqual(k.slice(0, 3), ['1', '1', '0']);
            const r = await page.evaluate(() => ({ first: document.querySelector('#an-abc .an2-r:not(.an2-h) .an2-lb').textContent, photos: document.querySelectorAll('#an-abc .an2-ph img').length, cols: document.querySelectorAll('#an-abc .an2-ph > span').length }));
            assert.deepStrictEqual(r, { first: 'Класс', photos: 1, cols: 4 }, 'метрики слева, фото сверху: ' + JSON.stringify(r));
        });
        await t('ABC: выбор артикула пересчитывает итог, «Общее» сбрасывает', async () => {
            const tot = () => page.evaluate(() => document.querySelector('#an-abc .an2-r[data-sec="abc2"] .an2-tot').textContent.replace(/\s/g, ''));
            assert.strictEqual(await tot(), '10000');
            await page.click('#an2-strip .an2-sa[data-i="1"]');
            assert.strictEqual(await tot(), '1000', 'итог по выбранному');
            await page.click('#an2-strip .an2-all');
            assert.strictEqual(await tot(), '10000', 'общее вернуло всё');
            if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
        });
        await t('сезонность: четыре строки по семи дням', async () => {
            await page.waitForSelector('#an-season .an2-sheet[data-live]', { timeout: 8000, state: 'attached' });
            const n = await page.evaluate(() => document.querySelectorAll('#an-season .an2-r:not(.an2-h)').length);
            assert.strictEqual(n, 4);
        });
        await t('цены: смена и эффект +30%', async () => {
            await page.click('#an2-tabs [data-an="price"]');
            await page.waitForSelector('#an-price .an2-sheet[data-live]', { timeout: 15000 });
            const cut = await page.evaluate(() => [...document.querySelectorAll('#an-price .an2-r:not(.an2-sc) > span:not(.an2-lb)')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent));
            assert.deepStrictEqual(cut, [], 'текст в клетке не обрезан');
            const r = await page.evaluate(() => ({ k: [...document.querySelectorAll('#an-price .an2-kv')].map((x) => x.textContent.trim()), eff: [...document.querySelectorAll('#an-price .an2-r:not(.an2-h)')].pop().textContent }));
            assert.strictEqual(r.k[0], '2'); assert.ok(/30/.test(r.eff), JSON.stringify(r));
        });
        await t('ABC: широкая таблица листается внутри, название слева и «Итог» справа на месте', async () => {
            const r = await page.evaluate(() => {
                NrNav.go('analytics', 'abc');
                const sc = document.querySelector('#an-abc .an2-scroll'), t = sc.querySelector('.an2-t'); sc.style.width = '260px'; sc.scrollLeft = 40;
                const row = t.querySelector('.an2-r[data-sec]'), b = sc.getBoundingClientRect(), l = row.querySelector('.an2-lb').getBoundingClientRect(), e = row.querySelector('.an2-tot').getBoundingClientRect();
                const o = { sl: sc.scrollLeft, l: Math.round(l.left - b.left), e: Math.round(b.right - e.right) }; sc.style.width = ''; return o;
            });
            assert.strictEqual(r.sl, 40); assert.strictEqual(r.l, 0); assert.ok(r.e >= 0 && r.e <= 16, JSON.stringify(r));
        });
        await t('на 390 страница не уезжает вбок', async () => {
            await page.setViewportSize({ width: 390, height: 800 });
            await page.waitForTimeout(300);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        });
        await t('блик загрузки стоит, пока есть плашки, и уходит с готовой таблицы; «Повторить» видно на телефоне', async () => {
            const sheen = (id) => page.evaluate((i) => getComputedStyle(document.querySelector('#an-' + i + ' .an2-scroll'), '::after').content, id);
            await page.evaluate(() => NrNav.go('analytics', 'abc')); assert.strictEqual(await sheen('abc'), 'none', 'по готовым цифрам блик не идёт');
            await page.route(/rpc\/analytics_season/, (r) => r.fulfill({ status: 500, json: { message: 'x' } }));
            await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^nr_an_/.test(k)) localStorage.removeItem(k); });
            await page.waitForTimeout(2300);
            await page.evaluate(() => { const c = currentCabinetId; NrAnalytics.show({ supabase, cabinetId: 'другой' }); NrAnalytics.show({ supabase, cabinetId: c }); NrNav.go('analytics', 'season'); });
            assert.notStrictEqual(await sheen('season'), 'none', 'пока грузим, блик есть');
            await page.waitForSelector('#an-season .an2-retry');
            const b = await page.evaluate(() => { const r = document.querySelector('#an-season .an2-retry').getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth]; });
            assert.deepStrictEqual(b, [true, true], 'кнопка «Повторить» на экране'); assert.strictEqual(await sheen('season'), 'none');
        });
        await t('нет ошибок в консоли', async () => assert.deepStrictEqual(errs, []));
    } finally { await browser.close(); srv.close(); }
    if (failed) { console.log('e2e аналитики: провалено ' + failed); process.exit(1); }
    console.log('e2e аналитики: все проверки прошли');
})();
