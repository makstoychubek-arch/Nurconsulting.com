/**
 * Настройки РНП при сбое базы: не прочитались, значит полный набор «по умолчанию» поверх настоящих не пишем;
 * настройки одного кабинета (налог, группы, токен) не попадают в другой; отказ записи не молчит.
 * Запуск: node e2e/rnp-settings-guard.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
const CAB2 = 'dddddddd-0000-0000-0000-000000000002';
const art = (cab, nm) => ({ id: 'a' + nm, cabinet_id: cab, nm_id: nm, name: 'a' + nm, category: 'К', is_active: true, cost_price: 100, sort_order: 0 });
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }],
    cabinets: [{ id: CAB, name: 'A', wb_token_set: true, user_id: ADMIN_ID }, { id: CAB2, name: 'Б', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: [art(CAB, 1001), art(CAB2, 2001)],
};
const ROW = { cabinet_id: CAB, exchange_rate: 1.1, calc_period: 14, promotion_api_token: 'секрет-А', updated_at: '2026-12-01T00:00:00Z', options: { taxOn: true, taxPct: 2, groupNames: { К: 'Пижамы' }, responsibles: ['Айгуль'] } };
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page, errors } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: ADMIN_EMAIL, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        let down = true, noArt = false; const writes = [];
        await page.route(/\/rest\/v1\/(rnp_settings|rnp_articles)/, async (r) => {
            const q = r.request(), u = q.url();
            if (/rnp_articles/.test(u)) return noArt && q.method() === 'PATCH' ? r.fulfill({ status: 500, json: { message: 'сбой' } }) : r.fallback();
            if (q.method() !== 'GET') { if (down) return r.fulfill({ status: 500, json: { message: 'сбой' } }); writes.push([].concat(JSON.parse(q.postData()))[0]); return r.fulfill({ status: 201, body: '' }); }
            if (down) return r.fulfill({ status: 500, json: { message: 'сбой' } });
            const rows = u.includes(CAB) ? [ROW] : [];
            return r.fulfill(/vnd\.pgrst\.object/.test(q.headers().accept || '') ? (rows[0] ? { json: rows[0] } : { status: 406, json: { code: 'PGRST116', details: 'The result contains 0 rows', message: 'JSON object requested' } }) : { json: rows });
        });
        const openCab = async (nm) => { await page.waitForFunction((n) => { try { return RNP.groupsView().some((g) => g.nms.includes(n)); } catch (e) { return false; } }, nm, { timeout: 20000 }); await page.waitForTimeout(700); };
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); Object.keys(localStorage).filter((k) => /^rnp_|^nr_rnp/.test(k)).forEach((k) => localStorage.removeItem(k)); });
        await page.reload(); await page.waitForFunction(() => typeof showTab === 'function' && window.NrMp);
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); NrMp.set('wb'); showTab('rnp'); });
        await openCab(1001);
        assert.strictEqual(writes.length, 0, 'настройки не прочитались: сайт сам ничего не пишет');

        await page.evaluate(() => RNP.setTaxPct('4'));
        await page.waitForFunction(() => /не записана/.test(document.body.innerText), null, { timeout: 5000 });
        down = false; await page.evaluate(() => RNP.setTaxPct('5'));
        assert.strictEqual(writes.length, 1);
        const w = writes[0];
        assert.deepStrictEqual([w.cabinet_id, w.promotion_api_token, w.exchange_rate, w.calc_period], [CAB, 'секрет-А', 1.1, 14], 'токен, курс и период остались настоящими');
        assert.deepStrictEqual([w.options.taxOn, w.options.taxPct, w.options.groupNames, w.options.responsibles], [true, 5, { К: 'Пижамы' }, ['Айгуль']], 'изменился только налог');
        console.log('ok   правка после неудачного чтения меняет только себя');

        noArt = true; await page.evaluate(() => RNP.setCost(1001, '250'));
        await page.waitForFunction(() => /введите ещё раз/.test(document.body.innerText), null, { timeout: 5000 });
        console.log('ok   отказ записи артикула виден человеку');

        writes.length = 0; await page.evaluate((c) => { const s = document.getElementById('cabinet-select-header'); s.value = c; s.dispatchEvent(new Event('change')); if (window.currentCabinetId !== c) selectCabinet(c); }, CAB2);
        await openCab(2001);
        assert.ok(writes.every((x) => x.cabinet_id === CAB2 && !x.promotion_api_token && !x.options.taxOn && !Object.keys(x.options.groupNames).length), 'настройки кабинета А не попали в Б: ' + JSON.stringify(writes));
        console.log('ok   новый кабинет получает свои настройки (' + writes.length + ' записей)');
        assert.deepStrictEqual(errors.filter((e) => !/ipapi/.test(String(e))), []);
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
