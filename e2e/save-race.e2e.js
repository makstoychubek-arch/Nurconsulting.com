/**
 * Правки не теряются: «Планирование» при смене кабинета и после F5.
 * Запуск: node e2e/save-race.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, ADMIN_EMAIL, CAB } = require('./harness.js');
(async () => {
    const srv = await serve(), browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const { page } = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            userId: ADMIN_ID, email: ADMIN_EMAIL, rpcs: { is_super_admin: true },
            tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: ADMIN_EMAIL, status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'М' }], cabinets: [{ id: CAB, name: 'К', wb_token_set: true, user_id: ADMIN_ID }] },
        });
        await page.waitForFunction(() => window.NrPlanning);
        await page.evaluate(() => {
            // база в памяти: записи складываем, ответ приходит через 150 мс
            window.__w = []; window.__sheet = {}; let id = 0;
            window.__db = { from: (t) => { let op = 'get', body = null, one = false; const eq = {}, q = {};
                ['select', 'order', 'range', 'gte', 'lte', 'limit', 'in'].forEach((m) => { q[m] = () => q; });
                q.eq = (k, v) => { eq[k] = v; return q; }; q.maybeSingle = q.single = () => { one = true; return q; };
                ['insert', 'update', 'upsert', 'delete'].forEach((m) => { q[m] = (b) => { op = m; body = b; window.__w.push({ t, op, eq, body: JSON.parse(JSON.stringify(b || null)) }); return q; }; });
                q.then = (ok, no) => new Promise((r) => setTimeout(r, 150)).then(() => {
                    if (t === 'rnp_plan_sheet') { if (op === 'upsert') { window.__sheet[body.cabinet_id] = JSON.parse(JSON.stringify(body)); return { data: null, error: null }; } return { data: window.__sheet[eq.cabinet_id] || null, error: null }; }
                    if (op === 'insert') return { data: { id: 'n' + (++id) }, error: null };
                    return { data: one ? null : [], error: null };
                }).then(ok, no); return q; } };
        });

        // «Планирование»: ввели комментарий и сразу сменили кабинет
        const plan = await page.evaluate(async () => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms)); localStorage.setItem('nr_plan_view', 'sales');
            const box = document.createElement('div'); document.body.appendChild(box);
            const open = (cab) => { const h = document.createElement('div'); box.innerHTML = ''; box.appendChild(h); window.NrPlanning.open({ db: window.__db, cabinetId: cab, host: h, articles: [] }); };
            const type = (v) => { const i = box.querySelector('.ps-in[data-k="comment"]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
            const shown = () => [...box.querySelectorAll('.ps-in[data-k="comment"]')].map((x) => x.value).filter(Boolean).join();
            open('А'); await wait(400); if (!box.querySelector('.ps-in')) { box.querySelector('[data-ps-add]').click(); await wait(1200); }
            type('первая'); await wait(1200); type('вторая'); await wait(20);
            open('Б'); await wait(1200); const leak = shown(); const inBase = JSON.stringify(window.__sheet['А']);
            open('А'); await wait(600); const back = shown();
            // правка осталась только в памяти браузера (F5 до отправки): база старее, но правка главнее
            const old = JSON.parse(JSON.stringify(window.__sheet['А'])); type('третья'); await wait(1200); window.__sheet['А'] = old;
            const k = 'nr_plansheet_А', mem = localStorage.getItem(k); open('Б'); await wait(300); localStorage.setItem(k, mem); localStorage.setItem('nr_plansheet_dirty_А', String(Date.now()));
            open('А'); await wait(700); const f5 = shown(), f5base = JSON.stringify(window.__sheet['А']); window.NrPlanning.drop();
            return { leak, inBase, back, f5, f5base };
        });
        assert.strictEqual(plan.leak, '', 'план кабинета А не попал в Б'); assert.ok(/вторая/.test(plan.inBase), 'правка перед сменой кабинета дошла до базы'); assert.strictEqual(plan.back, 'вторая');
        console.log('ok   «Планирование»: правка перед сменой кабинета сохранена в своём кабинете');
        assert.strictEqual(plan.f5, 'третья'); assert.ok(/третья/.test(plan.f5base)); console.log('ok   «Планирование»: несохранённое до F5 досылается, а не затирается');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
