/** Лёгкие анимации и точный каркас: двигаются только opacity/translate/scale, короче 260 мс, после себя ничего не оставляют;
 *  при обновлении страницы плашки каркаса стоят там же, где готовые блоки. Запуск: node e2e/anim.e2e.js */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB, ADMIN_EMAIL } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ARTS = [1, 2, 3, 4].map((i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: 1000 + i, seller_article: 'Сингапур-ИП-короткий-' + i, name: 'Арт ' + i, category: 'К' + (i % 2), is_active: true, cost_price: 1000, sort_order: i }));
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
    cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }], rnp_articles: ARTS,
    rnp_daily_data: ARTS.flatMap((a) => Array.from({ length: 20 }, (_, d) => ({ cabinet_id: CAB, nm_id: a.nm_id, date: day(d), orders_count: 10, orders_sum: 50000, sales_count: 6, sales_sum: 30000, ad_spend: 500, impressions: 1000, clicks: 50 })))
};
const app = (b, base, phone) => openApp(b, base, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, latencyMs: 60, tables, rpcs: { is_super_admin: true }, functions: { 'wb-proxy': async () => ({}) } });
const spy = () => { window.__a = []; const o = Element.prototype.animate; Element.prototype.animate = function (k, t) { window.__a.push({ who: this.id || this.className || this.tagName, keys: [...new Set(k.flatMap(Object.keys))], ms: t.duration }); return o.call(this, k, t); }; };
const taken = (p) => p.evaluate(() => { const a = window.__a; window.__a = []; return a; });

async function motion(b, base) {
    const { ctx, page, errors } = await app(b, base);
    await page.waitForFunction(() => !document.getElementById('nr-frame'), null, { timeout: 20000 });
    await page.waitForTimeout(800); await page.evaluate(spy);
    const all = [], step = async (sel, wait) => { await page.click(sel); await page.waitForTimeout(wait || 450); const a = await taken(page); all.push(...a); return a.map((x) => x.who).join(' '); };
    assert.match(await step('.rail-btn[data-tab="advertising"]'), /tab-advertising/, 'раздел въезжает');
    assert.match(await step('#tab-advertising .nrp-b[data-nrp="advertising:give"]'), / I .*nr-ads-give|nr-ads-give.* I/, 'таблетка переезжает, подраздел въезжает');
    await step('.rail-btn[data-tab="rnp"]:not([data-go])', 1200);
    assert.match(await step('#tab-rnp .rnp-vpill [title="План/факт"]', 700), /tab-rnp-planfact/, 'План/факт въезжает');
    await page.evaluate(() => { NrUi.confirm({ title: 'Проверка', text: 'Окно' }); }); await page.waitForTimeout(400);
    await page.keyboard.press('Escape'); await page.waitForTimeout(450); all.push(...await taken(page));
    const bad = all.filter((x) => x.ms > 260 || x.keys.some((k) => !/^(opacity|translate|scale|transform|easing|offset)$/.test(k)));
    assert.deepStrictEqual(bad, [], 'только дешёвые свойства и не дольше 260 мс');
    await page.waitForFunction(() => !document.querySelector('#nr-anim i'), null, { timeout: 3000 }).catch(() => { throw new Error('после анимаций остались тени'); });
    // фоновое обновление ничего не анимирует
    await page.evaluate(() => { document.querySelectorAll('.tab-content.active *').forEach((e, i) => { if (i < 50) e.classList.toggle('qa-x'); }); }); await page.waitForTimeout(200);
    assert.deepStrictEqual(await taken(page), [], 'без нажатия анимаций нет');
    assert.deepStrictEqual(errors, []); await ctx.close();
    console.log('ok   анимации: раздел, подраздел, таблетка, окно; дешёвые и короткие');
}

/** Плашки каркаса и настоящие блоки: у каждого подписанного места шапки, меню и таблицы есть плашка с тем же центром */
async function frame(b, base, tab, phone) {
    const { ctx, page, errors } = await app(b, base, phone);
    if (!phone) await page.setViewportSize({ width: 2000, height: 1000 });
    await page.waitForFunction(() => !document.getElementById('nr-frame'), null, { timeout: 20000 });
    await page.evaluate((t) => showTab(t), tab);
    await page.waitForFunction(() => NrFrameSnap.take(true) && ![...document.querySelectorAll('.tab-content.active .nrs-wrap')].some((e) => e.getClientRects().length), null, { timeout: 20000, polling: 500 }).catch(async () => { throw new Error(tab + ': снимок не сделан ' + await page.evaluate(() => JSON.stringify({ bars: NrFrameSnap.shot().bar.length / 6, pane: document.querySelector('.tab-content.active').id, y: pageYOffset, sk: [...document.querySelectorAll('.tab-content.active .nrs-wrap')].filter((e) => e.getClientRects().length).length }))); });
    await page.waitForTimeout(2500); await page.evaluate(() => NrFrameSnap.take(true));
    await page.addInitScript(() => { const t = setInterval(() => { const f = document.getElementById('nr-frame'); if (f && !window.__f) { window.__f = f.outerHTML; clearInterval(t); } }, 5); });
    await page.reload(); await page.waitForFunction(() => window.__f && !document.getElementById('nr-frame'), null, { timeout: 20000 }); await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
        const s = NrFrame.load(NrFrame.pane()), exact = window.__f.includes('clip-path:path('), now = NrFrameSnap.shot(), pts = [], miss = [];
        for (let i = 0; i < s.bar.length; i += 6) pts.push([s.bar[i], s.bar[i + 1] + s.bar[i + 3] / 2]);
        for (let i = 0; i < now.bar.length; i += 6) { const x = now.bar[i], y = now.bar[i + 1] + now.bar[i + 3] / 2; if (!pts.some((p) => Math.abs(p[0] - x) <= 14 && Math.abs(p[1] - y) <= 3)) miss.push([x, y]); }
        return { exact, all: now.bar.length / 6, miss: miss.length, text: /[а-яё]{3}/i.test(JSON.stringify(s)), kb: JSON.stringify(s).length / 1024 };
    });
    const name = tab + (phone ? ' телефон' : ' ПК');
    assert.ok(r.exact, name + ': каркас по снимку'); assert.ok(!r.text, name + ': в снимке нет текста'); assert.ok(r.kb < 60, name + ': снимок лёгкий, ' + r.kb);
    assert.ok(r.miss <= r.all * 0.05, name + ': мимо каркаса ' + r.miss + ' из ' + r.all);
    assert.deepStrictEqual(errors, []); await ctx.close();
    console.log('ok   каркас ' + name + ': совпало ' + (r.all - r.miss) + ' из ' + r.all);
}

(async () => {
    const srv = await serve(), b = await chromium.launch(), base = 'http://127.0.0.1:' + srv.address().port; let failed = 0;
    const jobs = [() => motion(b, base), () => frame(b, base, 'rnp'), () => frame(b, base, 'dashboard'), () => frame(b, base, 'advertising'), () => frame(b, base, 'rnp', true), () => frame(b, base, 'dashboard', true)];
    await Promise.all([0, 1, 2].map(async () => { let j; while ((j = jobs.shift())) await j().catch((e) => { failed++; console.log('FAIL ' + String(e.message).split('\n').slice(0, 8).join(' ')); }); }));
    await b.close(); srv.close(); process.exit(failed ? 1 : 0);
})();
