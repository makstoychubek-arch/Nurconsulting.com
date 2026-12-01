/**
 * Роль «А/Б-менеджер» (владелец, 1 декабря 2026): видит только А/Б тесты, может создавать и менять только А/Б тесты;
 * остальные записи, как у гостя, запрещены. Запуск: node e2e/ab-manager.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium } = require('./harness.js');
const UID = '22222222-2222-2222-2222-222222222222';
const CAB = 'cccccccc-0000-0000-0000-0000000000bb';
(async () => {
    const tables = { spaces: [{ id: 's2', user_id: UID, email: 'marsi@example.test', status: 'active', tariff_plan: 'premium', is_super_admin: false }], cabinets: [], cabinet_viewers: [{ user_id: UID, cabinet_id: CAB, role: 'ab', sections: ['ab'] }] };
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { userId: UID, email: 'marsi@example.test', latencyMs: 30, tables, rpcs: { is_super_admin: false, is_staff: false, viewer_cabinets: [] }, functions: {} });
        const { page } = env;
        await page.waitForFunction(() => typeof cabinetsLoaded !== 'undefined' && cabinetsLoaded === true, null, { timeout: 15000 });
        await page.evaluate((cab) => { window.NrViewer.enable([{ id: cab, name: 'Baza', sections: ['ab'], role: 'ab' }]); }, CAB);
        await page.waitForFunction(() => document.documentElement.hasAttribute('data-abmgr'), null, { timeout: 6000 });
        const st = await page.evaluate(() => ({ tabs: [...window.NrViewer.tabs], banner: !!document.getElementById('nr-viewer-banner'), ab: window.NrViewer.ab }));
        assert.deepStrictEqual(st.tabs, ['ab-testing'], 'в меню только А/Б тесты: ' + JSON.stringify(st.tabs));
        assert.strictEqual(st.ab, true);
        // кнопка запуска теста не скрыта правилом режима просмотра
        const btn = await page.evaluate(() => { const b = document.getElementById('ab-new-btn') || document.querySelector('[onclick*="showNewTestForm"]'); return b ? getComputedStyle(b).display : 'missing'; });
        assert.notStrictEqual(btn, 'none', 'кнопка «Новый тест» не скрыта (display=' + btn + ')');
        // записи: в таблицы А/Б можно, в остальные нельзя
        const r = await page.evaluate(async () => {
            const ok = await supabase.from('ab_tests').insert({ cabinet_id: 'x', nm_id: 1 });
            const ok2 = await supabase.from('ab_test_variants').insert({ test_id: 'x' });
            const no = await supabase.from('advertising_campaigns').update({ x: 1 }).eq('id', 1);
            const no2 = await supabase.from('cabinets').update({ wb_token: 'x' }).eq('id', 1);
            return { ok: ok && ok.error && ok.error.code, ok2: ok2 && ok2.error && ok2.error.code, no: no && no.error && no.error.code, no2: no2 && no2.error && no2.error.code };
        });
        assert.notStrictEqual(r.ok, 'viewer', 'ab_tests: запись разрешена');
        assert.notStrictEqual(r.ok2, 'viewer', 'ab_test_variants: запись разрешена');
        assert.strictEqual(r.no, 'viewer', 'реклама: запись запрещена');
        assert.strictEqual(r.no2, 'viewer', 'кабинеты и токены: запись запрещена');
        console.log('e2e «А/Б-менеджер»: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
