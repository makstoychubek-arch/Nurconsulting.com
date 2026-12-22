/** Дашборд: реклама Ozon берётся по выбранному кабинету (раньше была 0, пока не открыли РНП). Запуск: node e2e/dash-oz-ads.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
(async () => {
    const srv = await serve(), br = await chromium.launch();
    const days = Array.from({ length: 5 }, (_, i) => ({ cabinet_id: CAB, d: '2026-12-0' + (i + 1), wb: {}, oz: { ad_charged: 100 }, cost_wb: 0, cost_oz: 0 }));
    const { page } = await openApp(br, 'http://127.0.0.1:' + srv.address().port, { userId: ADMIN_ID, email: 'a@b.c', latencyMs: 20, rpcs: { is_super_admin: true, ozon_rnp_articles: [], ozon_finance_daily: [{ date: '2026-12-01', ad_charged: 70 }] },
        tables: { dash_fin_daily: days, spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'a@b.c', status: 'active', tariff_plan: 'vip', is_super_admin: true }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }] } });
    const bad = []; page.on('request', (r) => { if (/rpc\/ozon_/.test(r.url()) && /"p_cabinet":null/.test(r.postData() || '')) bad.push(r.url()); });
    await page.waitForFunction(() => window.NrDashMp && window.supabase);
    const get = (from) => page.evaluate(([c, f]) => { localStorage.setItem('nr_rub_kgs_v1', '1'); window.NrDashMp.mode(); return window.NrDashMp.ads(c, f, '2026-12-05', { spend: 0, byDay: {} }); }, [CAB, from]);
    await page.evaluate(() => window.NrMp && window.NrMp.set && window.NrMp.set('all'));
    const a = await get('2026-12-01');
    assert.strictEqual(a.spend, 500, 'готовые цифры по дням ' + JSON.stringify(a)); assert.strictEqual(a.byDay['2026-12-03'], 100);
    const b = await get('2026-11-01'); assert.strictEqual(b.spend, 70, 'период шире таблицы: отчёт ' + JSON.stringify(b));
    await page.evaluate(() => loadFromDB()); await page.waitForTimeout(1500);
    assert.deepStrictEqual(bad, [], 'запросы Ozon без кабинета');
    console.log('dash-oz-ads: ok'); await br.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
