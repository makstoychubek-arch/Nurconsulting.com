/**
 * Телефон, дашборд: карточка «Долг ФФ» (nr-motion.js, ffCard) берёт цифры из #ff-sum, кнопки с теми же data-ff, что на ПК.
 * Запуск: node e2e/ff-phone.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID }],
};
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 30, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
        const { page } = env; const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => { document.getElementById('nr-splash')?.remove(); document.getElementById('nr-snow')?.remove(); const set = (s, t) => { const e = document.querySelector(s); if (e) { e.textContent = t; e.classList.remove('nr-skel'); } }; set('#m-orders-sum', '6 275 018 ₽'); set('#pnl-profit', '317 975 ₽'); });
        await page.waitForFunction(() => document.querySelector('#nr-md .nmd-card'), null, { timeout: 8000 });
        const h0 = await page.evaluate(() => Math.round(document.querySelector('#nr-md .nmd-ffc').getBoundingClientRect().height));
        assert.ok(await page.evaluate(() => document.querySelector('#nr-md .nmd-ffc').classList.contains('nmd-ffsk')), 'пока у ФФ нет цифры, карточка-заглушка на месте');
        await page.evaluate(() => { document.getElementById('ff-sum').innerHTML = '<div class="pnl-title">Долг ФФ</div><div class="pnl-big ff-pay">1 370 037 <small class="ff-un">сом</small></div><div class="ff-som">1 600 000 ₽</div><div class="ff-btns"><button type="button" data-ff="openpay">Оплата</button><button type="button" class="p" data-ff="openextra">Услуги</button></div>'; });
        await page.waitForSelector('#nr-md .nmd-ffc:not(.nmd-ffsk)', { timeout: 4000 });
        const h1 = await page.evaluate(() => Math.round(document.querySelector('#nr-md .nmd-ffc').getBoundingClientRect().height));
        assert.ok(Math.abs(h1 - h0) <= 2, 'высота карточки не меняется после прихода цифр: ' + h0 + ' → ' + h1);
        const t = await page.evaluate(() => { const c = document.querySelector('#nr-md .nmd-ffc'); return { txt: c.textContent.replace(/\s+/g, ' '), open: c.getAttribute('data-ff'), btn: [...c.querySelectorAll('button')].map((b) => b.getAttribute('data-ff')), w: c.getBoundingClientRect().width }; });
        assert.ok(/Долг ФФ/.test(t.txt) && /1 370 037/.test(t.txt) && /сом/.test(t.txt) && /1 600 000 ₽/.test(t.txt), 'цифры карточки: ' + t.txt);
        assert.strictEqual(t.open, 'open');
        assert.deepStrictEqual(t.btn, ['openpay', 'openextra']);
        assert.ok(t.w > 300, 'карточка во всю ширину: ' + t.w);
        if (process.env.SHOT) { await page.evaluate(() => document.querySelector('#nr-md .nmd-ffc').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOT }); }
        // Внесли оплату по ошибке и сразу удалили, не закрывая окно: запись уходит из базы (раньше уходил временный номер, и база отказывала)
        const db = []; let bad = 0;
        await page.route(/\/rest\/v1\/ff_ledger/, async (r) => {
            const q = r.request(), u = new URL(q.url());
            if (q.method() === 'POST') { await new Promise((ok) => setTimeout(ok, 700)); const x = Object.assign({ id: 'real-' + (db.length + 1) }, JSON.parse(q.postData())); db.push(x); return r.fulfill({ status: 201, json: { id: x.id } }); }
            if (q.method() === 'DELETE') { const id = u.searchParams.get('id').slice(3), i = db.findIndex((x) => x.id === id); if (i < 0) { bad++; return r.fulfill({ status: 400, json: { message: 'invalid input syntax for type uuid' } }); } db.splice(i, 1); return r.fulfill({ status: 204, body: '' }); }
            return r.fulfill({ json: db });
        });
        const confirmDel = async () => { await page.click('#ffm-ov [data-ff="lgdel"]'); await page.locator('.nru-dlg button').last().click(); };
        for (const wait of [1500, 0]) { // запись уже сохранилась; ещё сохраняется
            await page.evaluate((c) => { Object.assign(NrFF._S, { db: supabase, cab: c, from: activeDateFrom, to: activeDateTo }); NrFF.openModal(); }, CAB);
            await page.fill('#ffl-amt', '500'); await page.selectOption('#ffl-cur', 'rub'); await page.click('#ffm-ov [data-ff="lgadd"]');
            assert.strictEqual(await page.inputValue('#ffl-amt'), '', 'после записи поле чистое'); await page.fill('#ffl-note', 'забор груза'); await page.fill('#ffl-date', '2026-12-01');
            await page.waitForSelector('#ffm-ov [data-ff="lgdel"]'); await page.waitForTimeout(wait);
            await confirmDel(); await page.waitForTimeout(1500);
            assert.deepStrictEqual([await page.inputValue('#ffl-note'), await page.inputValue('#ffl-date')], ['забор груза', '2026-12-01'], 'набранное не пропало, пока обновлялись цифры');
            assert.deepStrictEqual([db.length, bad, await page.locator('#ffm-ov [data-ff="lgdel"]').count()], [0, 0, 0], 'запись удалена из базы и с экрана, пауза ' + wait);
            await page.click('#ffm-ov [data-ff="ffclose"]');
        }
        assert.deepStrictEqual(errs, [], 'нет ошибок страницы: ' + errs.join('|'));
        console.log('e2e телефон: карточка «Долг ФФ» в дашборде, все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
