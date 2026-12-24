/**
 * «Инструменты – Агенты»: одна страница без вкладок, тумблер отвечает сразу и возвращается, если запись не прошла,
 * канал Telegram гасится в базе, ответ на отзыв с сайта уходит на WB. Запуск: node e2e/agents.e2e.js (после npm run build)
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB, ADMIN_EMAIL } = require('./harness.js');
const obj = (b) => (typeof b === 'string' ? JSON.parse(b) : b) || {};
(async () => {
    const srv = await serve(), browser = await chromium.launch();
    try {
        await Promise.all([false, true].map(async (phone) => {
            let fail = false, sent = null, st = [['reviews', 'Ответы на отзывы'], ['ads', 'Управление рекламой']].map(([feature, title]) => ({ feature, title, agent: 'Акылай', enabled: true, blockers: [] }));
            const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone, userId: ADMIN_ID, email: ADMIN_EMAIL, latencyMs: 400,
                tables: { cabinets: [{ id: CAB, name: 'Тест', wb_token_set: true, user_id: ADMIN_ID }], telegram_channel_mutes: [],
                    review_reply_log: [{ id: 'r1', feedback_id: 'f1', cabinet_id: CAB, rating: 2, review_text: 'Мал', status: 'failed', sent_to_wb: false, created_at: new Date().toISOString() }] },
                rpcs: { is_super_admin: true, is_staff: true },
                functions: { 'cabinet-features': async (b) => { const q = obj(b); if (fail) return { ok: false }; if (q.action === 'set') st = st.map((f) => q.feature === 'all' || q.feature === f.feature ? { ...f, enabled: q.enabled } : f); return { ok: true, features: st }; },
                    'telegram-admin': async () => ({ ok: true, channels: {}, bots: [] }), 'akylai-admin': async () => ({ ok: true, cabinets: [] }), 'wb-proxy': async (b) => { const q = obj(b); if (q.action === 'feedbacks_answer') sent = q.params; return {}; } } });
            const p = env.page, on = (s) => p.$eval(s, (e) => e.getAttribute('aria-checked') === 'true');
            await p.evaluate(() => { document.getElementById('nr-splash')?.remove(); showTab('agents'); });
            const sw = '#ag-root .ag-hero [data-ag-f="reviews"]';
            await p.waitForSelector(sw); assert.ok(await on(sw), 'автоответчик включён');
            assert.strictEqual(await p.$$eval('.agents-page-tab, #agents-canvas', (l) => l.length), 0, 'лишних вкладок нет');
            await p.evaluate((s) => document.querySelector(s).click(), sw); assert.ok(!(await on(sw)), 'тумблер отвечает сразу, до ответа сервера');
            await p.waitForTimeout(700); assert.ok(!st[0].enabled && !(await on(sw)), 'записано на сервере');
            fail = true; await p.evaluate((s) => document.querySelector(s).click(), sw); assert.ok(await on(sw)); await p.waitForFunction((s) => document.querySelector(s).getAttribute('aria-checked') === 'false', sw, { timeout: 4000 }); fail = false;
            await p.waitForSelector('[data-ag-ch="sales"]'); await p.evaluate(() => document.querySelector('[data-ag-ch="sales"]').click()); assert.ok(!(await on('[data-ag-ch="sales"]')), 'канал выключен сразу');
            await p.evaluate(() => document.querySelector('[data-ag-act="invite"]').click()); await p.waitForSelector('#agents-panel input');
            await p.evaluate(() => document.querySelector('.ag-hero [data-ag-rev="none"]').click()); await p.waitForSelector('#tab-phone-reviews.active .pp-rv');
            await p.click('#pp-reviews [data-pp="edit:f1"]'); await p.fill('#pp-reviews textarea', 'Спасибо, учтём'); await p.click('#pp-reviews .pp-form [type="submit"]');
            await p.evaluate(() => document.querySelector('#pp-reviews [data-pp="st:"]').click());
            assert.ok(await p.$eval('#pp-reviews .pp-rep', (e) => e.classList.contains('pp-sent')), 'ответ показан отправленным сразу');
            await p.waitForTimeout(600); assert.deepStrictEqual(sent, { id: 'f1', text: 'Спасибо, учтём' });
            assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'ничего не вылезает вбок');
            assert.deepStrictEqual(env.errors.filter((e) => !/favicon/.test(e)), [], (phone ? 'телефон' : 'ПК'));
        }));
        console.log('e2e агенты и ответ на отзыв: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
