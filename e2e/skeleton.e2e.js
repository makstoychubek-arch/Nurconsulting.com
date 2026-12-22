/** Общие скелетоны: показ через 200 мс, блик, без размытия. Запуск: node e2e/skeleton.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ARTS = [{ nm: 1001, sa: 'a', cat: 'К1' }, { nm: 1002, sa: 'b', cat: 'К1' }, { nm: 2001, sa: 'c', cat: 'К2' }];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
    rnp_articles: ARTS.map((a, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: a.nm, seller_article: a.sa, name: a.sa, category: a.cat, is_active: true, cost_price: 1000, photo_url: null, sort_order: i })),
    rnp_daily_data: ARTS.flatMap((a, i) => Array.from({ length: 14 }, (_, d) => ({ cabinet_id: CAB, nm_id: a.nm, date: day(d), orders_count: 10 + i, orders_sum: 50000, sales_count: 6, sales_sum: 30000, ad_spend: 500, impressions: 1000, clicks: 50 }))),
};


(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20, tables, rpcs: { is_super_admin: true },
            functions: { 'wb-proxy': async () => ({}) },
        });
        const { page } = env;
        await page.route(/rnp_daily_data|rnp_articles/, async (r) => { await new Promise((x) => setTimeout(x, 3500)); r.fallback(); });
        await page.evaluate(() => { const s = document.getElementById('nr-splash'); if (s) s.remove(); showTab('rnp'); });
        await page.waitForTimeout(80);
        const early = await page.evaluate(() => { const e = document.querySelector('#tab-rnp .nrs-wrap'); return e ? getComputedStyle(e).opacity : 'none'; });
        assert.strictEqual(early, '0', 'скелетон не виден первые 200 мс: ' + early);
        await page.waitForTimeout(500);
        const r = await page.evaluate(() => {
            const w = document.querySelector('#tab-rnp .nrs-wrap'), i = document.querySelector('#tab-rnp .nrs');
            return { op: getComputedStyle(w).opacity, anim: getComputedStyle(i).animationName, dur: getComputedStyle(i).animationDuration,
                txt: /Загрузк|Загружаем|Нет данных/.test(document.getElementById('tab-rnp').innerText), n: document.querySelectorAll('#tab-rnp .nrs').length };
        });
        assert.strictEqual(r.op, '1', 'через 200 мс скелетон виден');
        assert.strictEqual(r.anim, 'nrs-sh'); assert.strictEqual(r.dur, '1.5s');
        assert.ok(r.n > 20, // строка таблицы это одна плашка с полосками
             'плашек много: ' + r.n); assert.ok(!r.txt, 'текста «Загрузка…» нет');
        // размытия загрузки нет нигде на странице
        const blur = await page.evaluate(() => [...document.querySelectorAll('.nr-skel, .nrs, [data-nrs], .rp-ld, .rv-load b')].filter((e) => /blur/.test(getComputedStyle(e).filter)).length);
        assert.strictEqual(blur, 0, 'размытых плашек: ' + blur);
        await page.waitForFunction(() => !document.querySelector('#tab-rnp .nrs-wrap'), null, { timeout: 30000 });
        console.log('ok   скелетоны: показ через 200 мс, блик 1.5 с, текста и размытия нет, после данных убираются');
        const errs = [];
        await env.page.context().close();
    } finally { await browser.close(); srv.close(); }
    console.log('e2e скелетонов: все проверки прошли');
})().catch((e) => { console.error(e); process.exit(1); });
