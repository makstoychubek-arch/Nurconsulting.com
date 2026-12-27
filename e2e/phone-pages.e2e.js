/**
 * Телефон: кнопки «Штрафы / А/Б / Отзывы / Цены» и страницы «Штрафы», «Отзывы».
 * Запуск: node e2e/phone-pages.e2e.js (нужен свежий npm run build). Снимки: /tmp/phone-pages-*.png.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const dayAgo = (n) => new Date(Date.now() + 6 * 36e5 - n * 864e5).toISOString().slice(0, 10);
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            phone: true, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20,
            tables: {
                spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }],
                cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }],
                raw_finance_report: [
                    { rrd_id: 11, rr_dt: dayAgo(0), supplier_oper_name: 'Штраф', bonus_type_name: 'Занижение габаритов упаковки', penalty: 523, sa_name: 'свитер-бордо', cabinet_id: CAB },
                    { rrd_id: 12, rr_dt: dayAgo(1), supplier_oper_name: 'Штраф', bonus_type_name: 'Платное хранение возвратов', penalty: 52, sa_name: 'костюм', cabinet_id: CAB },
                    { rrd_id: 13, rr_dt: dayAgo(1), supplier_oper_name: 'Хранение', storage_fee: 5210, cabinet_id: CAB },
                ],
                ozon_operations_daily: [{ d: dayAgo(0), op_type: 'NON_ITEM:93', op_name: 'DefectFineErrors', amount: -640, cnt: 1, cabinet_id: CAB }],
                review_reply_log: [{ feedback_id: 'a', rating: 5, review_text: 'Очень довольна', reply_text: 'Спасибо!', status: 'published', sent_to_wb: true, buyer_name: 'Анна', product_name: 'Костюм', created_at: dayAgo(0) + 'T10:00:00Z', cabinet_id: CAB }, { feedback_id: 'oz:1', rating: 4, review_text: 'Рукава короткие', reply_text: 'Нам жаль', status: 'published', sent_to_wb: true, product_name: 'Свитер', created_at: dayAgo(0) + 'T11:00:00Z', cabinet_id: CAB }],
                wb_restock_questions: [{ question_id: 'q', question_text: 'Есть размер 48?', wb_answer: 'Да, есть', status: 'answered', product: 'Костюм', created_at: dayAgo(0) + 'T09:00:00Z', cabinet_id: CAB }],
            },
            rpcs: { is_super_admin: true },
            functions: { 'ozon-reviews': async (b) => (b.action === 'list' ? { ok: true, reviews: [{ id: '2', sku: 7, text: 'Мягкий свитер', rating: 5, published_at: dayAgo(0) + 'T12:00:00Z', product_name: 'Свитер' }] } : { ok: true }) },
        });
        const { page } = env;
        await page.waitForSelector('#nr-tiles .nmd-tile', { timeout: 15000 });
        const labels = await page.$$eval('#nr-tiles .nmd-tile span', (a) => a.map((x) => x.textContent));
        assert.deepStrictEqual(labels, ['Штрафы', 'А/Б', 'Отзывы', 'Цены'], 'кнопки: ' + labels);
        await page.waitForFunction(() => document.querySelector('#nr-tiles [data-nmd="go:phone-fines"] em.pp-badge'), { timeout: 8000 });
        const badge = await page.$eval('#nr-tiles [data-nmd="go:phone-fines"] em.pp-badge', (e) => e.textContent);
        assert.ok(Number(badge) >= 1, 'красная точка на «Штрафах»: ' + badge);
        console.log('ok   кнопки и красная точка: ' + labels.join(', ') + ' / ' + badge);
        await page.click('#nr-tiles [data-nmd="go:phone-fines"]');
        await page.waitForSelector('#tab-phone-fines.active #pp-fines .pp-it', { timeout: 8000 });
        const t = await page.$eval('#page-title', (e) => e.textContent.trim());
        assert.strictEqual(t, 'Логистика – Штрафы', 'заголовок: ' + t);
        const active = await page.$$eval('.tab-content.active', (a) => a.map((x) => x.id));
        assert.deepStrictEqual(active, ['tab-phone-fines'], 'одна вкладка: ' + active);
        const f = await page.evaluate(() => ({ items: document.querySelectorAll('#pp-fines .pp-it').length, fresh: document.querySelectorAll('#pp-fines .pp-it.pp-new').length, mp: getComputedStyle(document.querySelector('.nr-mp')).display }));
        assert.ok(f.items >= 2 && f.fresh >= 1, 'штрафы и «новое»: ' + JSON.stringify(f));
        await page.screenshot({ path: '/tmp/phone-pages-fines.png' });
        await page.waitForTimeout(2200);
        const gone = await page.$eval('#nr-tiles [data-nmd="go:phone-fines"]', (e) => !e.querySelector('em.pp-badge'));
        assert.ok(gone, 'после захода красная точка пропала');
        await page.click('#pp-fines [data-pp="ftab:other"]');
        const other = await page.$$eval('#pp-fines .pp-it', (a) => a.length);
        assert.ok(other >= 1, 'прочие удержания: ' + other);
        console.log('ok   страница «Штрафы»: ' + JSON.stringify(f));
        await page.evaluate(() => showTab('dashboard'));
        await page.waitForTimeout(300);
        await page.click('#nr-tiles [data-nmd="go:phone-reviews"]');
        await page.waitForSelector('#tab-phone-reviews.active #pp-reviews .pp-rv', { timeout: 8000 });
        const r = await page.evaluate(() => ({ title: document.querySelector('#page-title').textContent.trim(), reply: !!document.querySelector('#pp-reviews .pp-rep') }));
        assert.strictEqual(r.title, 'Инструменты – Отзывы'); assert.ok(r.reply, 'ответ Акылай виден');
        const texts = () => page.$$eval('#pp-reviews .pp-txt', (a) => a.map((x) => x.textContent));
        await page.evaluate(() => { NrMp.avail = () => ({ wb: true, ozon: true }); NrMp.set('ozon'); });
        await page.waitForTimeout(500);
        assert.ok((await texts()).includes('Рукава короткие') && !(await texts()).includes('Очень довольна'), 'на Ozon только отзывы Ozon: ' + await texts());
        await page.evaluate(() => NrMp.set('wb')); await page.waitForTimeout(300);
        assert.deepStrictEqual(await texts(), ['Очень довольна'], 'на WB только отзывы WB');
        await page.click('#pp-reviews [data-pp="rtab:que"]');
        const q = await page.$$eval('#pp-reviews .pp-rv', (a) => a.length);
        assert.strictEqual(q, 1, 'вопросы');
        await page.screenshot({ path: '/tmp/phone-pages-reviews.png' });
        console.log('ok   страницы «Отзывы» и «Вопросы»');
        console.log('e2e страниц телефона: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
