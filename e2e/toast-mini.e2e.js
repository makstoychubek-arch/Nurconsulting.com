/**
 * Уведомления «Мини»: узкая плашка справа, не больше двух, одинаковые склеиваются, технические ошибки скрыты.
 * Запуск: node e2e/toast-mini.e2e.js (TM_PHONE=1 для телефона). Снимок: /tmp/toast-mini*.png.
 */
const assert = require('assert');
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const phone = !!process.env.TM_PHONE;
        const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, {
            phone, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 20,
            tables: { spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, full_name: 'M' }], cabinets: [{ id: CAB, name: 'T', wb_token_set: true, user_id: ADMIN_ID }] },
            rpcs: { is_super_admin: true },
        });
        const { page } = env;
        await page.evaluate(() => {
            NrUi.toast('success', 'Цена в очереди', '3 цвета, −5%');
            NrUi.toast('success', 'Цена в очереди', '3 цвета, −5%');   // дубль
            NrUi.toast('error', 'WB не принял цену', 'Артикул 1: цена ниже допустимой');
            NrUi.toast('info', 'Скопировано');
            NrUi.toast('error', 'Загрузка идёт дольше обычного', 'Проверьте соединение.');   // техническая, скрыта
            NrUi.toast('error', 'Таймаут запроса');
        });
        await page.waitForTimeout(400);
        const r = await page.evaluate(() => { const w = document.querySelector('.nru-wrap'), t = [...w.querySelectorAll('.nru-toast')]; const b = w.getBoundingClientRect(); return { n: t.length, titles: t.map((x) => x.querySelector('.nru-tx b').textContent), w: Math.round(t[0].getBoundingClientRect().width), right: Math.round(innerWidth - b.right), top: Math.round(b.top), spanVisible: t.map((x) => getComputedStyle(x.querySelector('.nru-tx span')).display) }; });
        assert.ok(r.n <= 2, 'не больше двух: ' + JSON.stringify(r));
        assert.ok(!r.titles.some((x) => /дольше обычного|Таймаут/.test(x)), 'технические скрыты: ' + r.titles);
        // обрыв связи на том, что человек сделал сам: отказ виден, хотя причина техническая
        for (const t of ['Цены не изменились', 'Цена не поменялась', 'Перенос не удался', 'Ozon не принял фото', 'Выключенные ключи не включились', 'Фраза не вернулась'])
            assert.ok(await page.evaluate((x) => { document.querySelectorAll('.nru-toast').forEach((n) => n.remove()); NrUi.toast('error', x, 'TypeError: Failed to fetch'); const s = [...document.querySelectorAll('.nru-toast')].map((n) => n.innerText).join(); return s.includes(x) && !/fetch/i.test(s); }, t), 'отказ виден: ' + t);
        assert.ok(r.w <= 200, 'ширина до 200 px: ' + r.w);
        assert.ok(r.right <= 20, 'справа: ' + r.right);
        if (phone) assert.ok(r.top >= 40, 'ниже зоны размытия iPhone: ' + r.top);
        console.log('ok   мини: ' + JSON.stringify(r));
        await page.screenshot({ path: '/tmp/toast-mini' + (phone ? '-phone' : '') + '.png' });
        console.log('e2e уведомлений: все проверки прошли');
    } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
