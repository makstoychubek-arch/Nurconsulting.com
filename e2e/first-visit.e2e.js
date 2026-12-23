/**
 * Новое устройство и медленный или упавший сервер: дашборд дожидается списка кабинетов и показывает цифры сам,
 * без обновления страницы, а сбой не выдаётся за «Нет данных».
 * Запуск: node e2e/first-visit.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }],
};
const READY = () => { const o = document.getElementById('nr-ob'); return window.currentCabinetId && o && !o.classList.contains('nrob-loading') && !o.classList.contains('nr-failed'); };
const LIE = /Нет данных за этот период/;
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        await Promise.all([false, true].map(async (phone) => {
            const tag = phone ? 'телефон: ' : 'ПК: ';
            const { page, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
            let slow = 0, down = null;
            await page.route(/\/rest\/v1\//, async (r) => {
                const u = r.request().url();
                if (down && down.test(u)) return r.fulfill({ status: 500, json: { message: 'сбой' } });
                if (slow && /\/cabinets\?/.test(u)) await new Promise((x) => setTimeout(x, slow));
                return r.fallback();
            });
            // Память чистим и на старте новой страницы: запросы старой успевали дописать цифры уже после очистки, и блок показывал их вместо «Не удалось загрузить»
            await page.addInitScript(() => { if (sessionStorage.getItem('fresh')) { sessionStorage.removeItem('fresh'); Object.keys(localStorage).filter((k) => !/^sb-|^nr_welcome/.test(k)).forEach((k) => localStorage.removeItem(k)); } });
            const fresh = async () => {
                await page.evaluate(async () => {
                    sessionStorage.setItem('fresh', '1');
                    Object.keys(localStorage).filter((k) => !/^sb-|^nr_welcome/.test(k)).forEach((k) => localStorage.removeItem(k));
                    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
                    for (const d of (indexedDB.databases ? await indexedDB.databases() : [])) indexedDB.deleteDatabase(d.name);
                });
                await page.reload(); await page.waitForFunction(() => typeof showTab === 'function');
            };
            slow = 4000; await fresh();
            await page.waitForFunction(READY, null, { timeout: 15000 });
            console.log('ok   ' + tag + 'кабинеты пришли через 4 с: блок «Заказы» наполнился сам');

            slow = 0; down = /\/cabinets\?/; await fresh();
            await page.waitForSelector('#nr-ob.nr-failed > .nr-fail', { timeout: 20000 });
            down = null;
            await page.waitForFunction(READY, null, { timeout: 15000 });
            console.log('ok   ' + tag + 'список кабинетов не прочитался: сайт повторил сам');

            // Одна часть не ответила: ни блок заказов, ни «Финансы» не показывают неполный итог и не запоминают его
            down = /rpc\/ozon_|rnp_settings/; await fresh();
            await page.waitForSelector('#nr-ob.nr-failed > .nr-fail', { timeout: 20000 });
            await page.waitForFunction(() => window.NrFin, null, { timeout: 5000 });
            assert.strictEqual(await page.evaluate(async (c) => { try { await NrFin.load(c, '2026-11-01', '2026-11-28'); return 'итог'; } catch (e) { return 'сбой'; } }, CAB), 'сбой', tag + 'Финансы без части данных');
            assert.deepStrictEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => /^nr_fin_last_/.test(k))), [], tag + 'неполный итог не запомнен');
            down = null;
            console.log('ok   ' + tag + 'сбой Ozon или настроек: неполного итога нет');
            const m = await page.evaluate(() => {
                const f = (w, o) => { const r = NrDashMp._merge('dashboard_summary', w, o); return r.error ? 'сбой' : r.data.cur.orders_count; }, d = (n) => ({ data: { cur: { orders_count: n } }, error: null });
                return [f(d(5), d(3)), f(d(5), { data: null, error: { code: '57014' } }), f({ data: null, error: { message: '503' } }, d(3)), f(d(5), { data: null, error: { code: '42501' } })];
            });
            assert.deepStrictEqual(m, [8, 'сбой', 'сбой', 5], tag + '«Вместе»: без ответа одной площадки итога нет');
            if (phone) {
                down = /rpc\/(ozon_)?dashboard_summary/; await fresh();
                await page.waitForSelector('#nr-md.nr-failed > .nr-fail', { timeout: 20000 });
                await page.waitForTimeout(11000);
                assert.ok(!LIE.test(await page.locator('#nr-md').innerText()), 'сбой выдан за «Нет данных»');
                if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
                console.log('ok   ' + tag + 'сбой сводки: «Повторить», а не «Нет данных»');
            }
            assert.deepStrictEqual(errors.filter((e) => !/ipapi/.test(String(e))), [], tag + 'ошибок нет');
        }));
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
