/**
 * «Раздачи»: опоздавший ответ прежнего кабинета не попадает на экран и в память нового; две быстрые правки подряд сохраняются обе.
 * Запуск: node e2e/giveaway-race.e2e.js (после npm run build)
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
        await page.waitForFunction(() => window.NrGiveawaySets);
        const r = await page.evaluate(async () => {
            const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), saved = [];
            // база: у кабинета «А» список приходит через 120 мс, остальное через 500; у «Б» список через 60, остальное через 700
            const db = { from: (t) => { let cab = '', patch = null; const q = {}; ['select', 'is', 'order', 'limit', 'range', 'maybeSingle'].forEach((m) => { q[m] = () => q; });
                q.eq = (k, v) => { if (k === 'cabinet_id') cab = v; return q; }; q.update = (p) => { patch = p; return q; };
                q.then = (ok, no) => { if (patch) saved.push(patch); const slow = cab === 'А' ? (t === 'giveaway_sets' ? 400 : 100) : (t === 'giveaway_sets' ? 60 : 700);
                    return wait(slow).then(() => ({ data: t === 'giveaway_sets' ? [{ id: 's' + cab, cabinet_id: cab, name: 'Раздача ' + cab, articles: [], schedule: { blocks: [] }, settings: {} }] : t === 'giveaway_set_rows' ? [] : null, error: null })).then(ok, no); };
                return q; } };
            const host = document.createElement('div'); document.body.appendChild(host); const G = window.NrGiveawaySets; G._reset();
            G.show({ host, supabase: db, cabinetId: 'А' }); await wait(20); G.show({ host, supabase: db, cabinetId: 'Б' }); await wait(1100);
            const text = host.innerText, mem = Object.keys(localStorage).filter((k) => /Б/.test(k)).map((k) => localStorage.getItem(k)).join('');
            localStorage.setItem('x', '1'); [...host.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent === 'Раздача Б').click(); await wait(100);
            G._saveSet({ schedule: { blocks: [] } }); G._saveSet({ calc: [] }); await wait(700);
            return { text, mem, saved };
        });
        assert.ok(/Раздача Б/.test(r.text) && !/Раздача А/.test(r.text), 'на экране только новый кабинет: ' + r.text.slice(0, 200));
        assert.ok(!/Раздача А/.test(r.mem), 'в память нового кабинета чужие раздачи не записаны');
        console.log('ok   опоздавший ответ прежнего кабинета не попадает в новый');
        const all = Object.assign({}, ...r.saved); assert.ok(all.schedule && all.calc, 'сохранены обе правки: ' + JSON.stringify(r.saved));
        console.log('ok   две быстрые правки подряд сохранены обе');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
