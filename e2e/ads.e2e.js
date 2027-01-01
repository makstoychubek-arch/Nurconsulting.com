/**
 * РК на заглушке: открытие одной волной запросов, мгновенные кнопки «Пауза/Запуск», кэш прошлой модели при повторном открытии.
 * Запуск: npm run test:e2e. Путь к Chromium можно задать через PW_CHROMIUM.
 */
const assert = require('assert');
const { tapMs, serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');

const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const CAMPS = [[39497221, 'СРС Пиджаки оверсайз', 9], [39497232, 'СРС Костюм оверсайз', 9], [39497335, 'СРС Свитера', 9], [40489986, 'Поиск оверсайз черный', 11]];
const tables = {
    spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
    cabinets: [{ id: CAB, name: 'Zevina 1', wb_token_set: true, user_id: ADMIN_ID, adv_token_valid: true, adv_daily_budget_cap: 60000 }],
    advertising_campaigns: CAMPS.map(([id, n, st], i) => ({ cabinet_id: CAB, campaign_id: id, campaign_name: n, status: st, type: 9, budget_total: i === 0 ? 120 : 4500, created_at: '2026-09-01T00:00:00Z' })),
    advertising_daily_stats: CAMPS.flatMap(([id], i) => Array.from({ length: 14 }, (_, d) => ({ cabinet_id: CAB, campaign_id: id, stat_date: day(d), spend: 800 + i * 120 + d * 7, sum_price: 6000 + i * 900, clicks: 90 + d, atbs: 20, orders: 8 + (i % 3), views: 4000, shks: 6, data: {} }))),
    adv_campaigns: [], rnp_articles: [], wb_stocks: [],
    adv_shelves: [{ cabinet_id: CAB, advert_id: CAMPS[0][0], enabled: true, interval_min: 10, dry_run_until: new Date(Date.now() + 864e5).toISOString(), excluded_total: 0, keep_phrases: [] }],
};
const SERVER_DELAY = 700;

async function open(browser, base) {
    const env = await openApp(browser, base, {
        userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 150, tables, rpcs: { is_super_admin: true },
        functions: { 'wb-proxy': async () => { await new Promise((r) => setTimeout(r, SERVER_DELAY)); return { confirmedStatus: 11 }; } },
    });
    env.t0 = Date.now();
    await env.page.evaluate(() => showTab('advertising'));
    await env.page.waitForFunction(() => window.AdsHQ && window.AdsHQ.getModelReady && window.AdsHQ.getModelReady(), null, { timeout: 15000 });
    // список «как в макете»: управление кампанией (режим, баланс) раскрывается по нажатию на строку
    await env.page.waitForFunction(() => document.querySelector('.adm-row:not(.skel) .adm-r'), null, { timeout: 15000 });
    await env.page.evaluate(() => { const r = document.querySelector('.adm-row[data-key$=":39497221"] .adm-r') || document.querySelector('.adm-row:not(.skel) .adm-r'); if (r) r.click(); });
    await env.page.locator('.ads-sl').first().waitFor({ state: 'attached' });
    return env;
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('РК открывается одной волной запросов, а не четырьмя подряд', async ({ calls }) => {
    const at = (t) => calls.filter((c) => c.kind === 'read' && c.table === t).map((c) => c.at);
    // wb_stocks дашборд читает и сам при старте приложения; считаем только волну РК (от первого запроса adv_campaigns).
    const wave = Math.min(...at('adv_campaigns')) - 50;
    const times = ['adv_campaigns', 'wb_stocks', 'adv_start_schedule'].map((t) => Math.min(...at(t).filter((x) => x >= wave)));
    const spread = Math.max(...times) - Math.min(...times);
    assert.ok(spread < 120, 'таблицы РК запрошены с разницей ' + spread + ' мс (раньше около 330)');
});

test('жёсткое обновление: с первого кадра каркас нового списка, старой таблицы нет', async ({ page }) => {
    await page.goto(new URL('/space', page.url()).href, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('#adv-pulse', { state: 'attached', timeout: 5000 });
    const st = await page.evaluate(() => { const p = document.getElementById('adv-pulse'), w = document.getElementById('ads-hq-camps-wrap'); return { pulse: !!p && p.querySelectorAll('.adm-row').length, hd: !!(p && p.querySelector('.adm-hd')), sw: !!(p && p.querySelector('.adm-sw')), old: w ? getComputedStyle(w).display : 'none' }; });
    assert.ok(st.pulse >= 6 && st.hd && st.sw, 'каркас нового списка в разметке: ' + JSON.stringify(st));
    assert.strictEqual(st.old, 'none', 'старая таблица кампаний скрыта с первого кадра');
    const kp = await page.evaluate(() => ({ k: document.querySelectorAll('#ads-hq-kpis > div').length, q: document.querySelectorAll('#nr-adq > .aq').length, cols: getComputedStyle(document.querySelector('.adm-hd')).gridTemplateColumns.split(' ').length, kids: [...document.querySelectorAll('.adm-hd > *')].filter((e) => e.offsetWidth || getComputedStyle(e).display !== 'none').length }));
    assert.ok(kp.k === 8 && kp.q === 2, 'восемь итогов, график и сигналы стоят с первого кадра: ' + JSON.stringify(kp));
    assert.strictEqual(kp.cols, kp.kids, 'колонок в сетке столько же, сколько видимых ячеек шапки: ' + JSON.stringify(kp));
    const bar = await page.evaluate(() => ({ nw: !!document.querySelector('#adv-view-ads .ads-hq-filters #adp2-new'), tabs: document.querySelectorAll('#adv-view-ads .adp2-tab').length, gear: !!document.querySelector('#adv-view-ads .ads-hq-bulk > #adp2-gear'), search: !!document.querySelector('#adv-view-ads .ads-hq-bulk > #ads-hq-search-wrap') }));
    assert.ok(bar.nw && bar.tabs === 2 && bar.gear && bar.search, 'панель «Новая РК / Кампании / Товары / поиск / шестерёнка» стоит в разметке с первого кадра: ' + JSON.stringify(bar));
});

test('блок «Реклама Ozon» и шапка телефона берут прошлый вид из памяти с первого кадра', async ({ page }) => {
    // память кладём до загрузки страницы: прежняя страница ещё жива и могла бы её переписать
    await page.addInitScript(() => { localStorage.setItem('nr_mp', 'all'); localStorage.setItem('nr_adoz_last', '<div class="aoz-h"><b>РЕКЛАМА OZON</b></div><div class="aoz-card aoz-empty">проверка</div>'); localStorage.setItem('nr_adoz_h', '129'); });
    await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const el = document.getElementById('adv-view-ozon'); window.__oz0 = el ? { txt: /проверка/.test(el.textContent), mh: el.style.minHeight, mp: document.documentElement.getAttribute('data-mp') } : null; }); });
    await page.goto(new URL('/space', page.url()).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__oz0 !== undefined, null, { timeout: 5000 });
    const st = await page.evaluate(() => window.__oz0);
    assert.ok(st && st.txt && st.mh === '129px' && st.mp === 'all', 'блок Ozon стоит в первом кадре из памяти: ' + JSON.stringify(st));
});

test('«Полки»: в «Пульте» у кампании метка с чисткой и ползунок на «A», вопрос не повторяется', async ({ page }) => {
    const wb = String(CAMPS[0][0]);
    await page.waitForFunction((w) => { const e = document.querySelector('.shv-slot[data-shv-adv="' + w + '"]'); return e && /Полки/.test(e.innerText); }, wb, { timeout: 4000 });
    const pos = await page.evaluate((w) => { const r = document.querySelector('.adp2-row[data-key$=":' + w + '"] .adp2-sl'); return r ? r.className : ''; }, wb);
    // «A» теперь только у автопилота; «Полки» показывает метка под названием, ползунок на «1» (включена)
    assert.ok(/\bp1\b/.test(pos), 'у кампании с чисткой полок ползунок на «1», «A» не горит: ' + pos);
});

test('«Полки»: возвращённая фраза попадает в журнал и больше не предлагается к возврату', async ({ page }) => {
    const wb = String(CAMPS[0][0]), log = [{ id: 1, nm_id: 5, phrase: 'куртка', action: 'exclude', impressions: 1, created_at: new Date(Date.now() - 6e5).toISOString() }];
    await page.route(/\/rest\/v1\/adv_shelves_log/, (r) => {
        const q = r.request(); if (q.method() === 'GET') return r.fulfill({ json: log });
        log.unshift({ id: 2, created_at: new Date().toISOString(), ...JSON.parse(q.postData()) }); return r.fulfill({ status: 201, body: '' });
    });
    await page.route(/functions\/v1\/wb-proxy/, (r) => (/adv_cluster_minus/.test(r.request().postData() || '') ? r.fulfill({ json: { ok: true } }) : r.fallback()));
    const slot = '.shv-slot[data-shv-adv="' + wb + '"] [data-shv-open]';
    await page.waitForSelector(slot, { state: 'attached' });
    const show = () => page.evaluate((s) => document.querySelector(s).click(), slot);
    await show(); await page.click('#shv-detail [data-undo]');
    await page.waitForFunction(() => /Возвращена/.test(document.querySelector('#shv-detail').innerText), null, { timeout: 5000 });
    await page.waitForTimeout(300);
    assert.ok(log[0].action === 'restore' && log[0].phrase === 'куртка' && log[0].nm_id === 5, 'возврат записан в журнал: ' + JSON.stringify(log[0]));
    await page.waitForTimeout(2200); await show();
    await page.waitForFunction(() => /возвращена/.test(document.querySelector('#shv-detail .shv-log').innerText), null, { timeout: 5000 });
    assert.strictEqual(await page.locator('#shv-detail [data-undo]').count(), 0, 'кнопки «Вернуть» у возвращённой фразы нет');
});

test('«Пауза» по кампании: статус на экране меняется сразу, WB догоняет в фоне', async ({ page, calls }) => {
    // в режиме «Только активные» поставленная на паузу строка уходит из списка; проверяем статус в полном списке
    await page.evaluate(() => document.querySelector('.adm-sw.on')?.click());
    await page.waitForTimeout(200);
    const sel = '.ads-sl:not(.p0) .ads-sl-b[data-pos="0"]';
    const wb = await page.locator(sel).first().evaluate((el) => el.closest('.ads-sl').dataset.wb);
    const t0 = Date.now();
    await page.evaluate((s) => document.querySelector(s).click(), sel);
    await page.waitForFunction((w) => document.querySelector('.ads-sl.p0[data-wb="' + w + '"]'), wb, { timeout: 300 });
    assert.ok(Date.now() - t0 < 300, 'экран обновился за ' + (Date.now() - t0) + ' мс, а WB отвечает ' + SERVER_DELAY + ' мс');
    await page.waitForTimeout(SERVER_DELAY + 500);
    assert.ok(calls.some((c) => c.kind === 'fn' && c.name === 'wb-proxy'), 'команда ушла в WB');
});

test('ползунок 0 / 1 / A: «A» помечает кампанию автопилотом сразу, «1» снимает', async ({ page, calls }) => {
    const sel = '.ads-sl.p1 .ads-sl-b[data-pos="2"]';
    const wb = await page.locator(sel).first().evaluate((el) => el.closest('.ads-sl').dataset.wb);
    const t0 = Date.now();
    await page.evaluate((s) => document.querySelector(s).click(), sel);
    await page.waitForFunction((w) => document.querySelector('.ads-sl.p2[data-wb="' + w + '"]'), wb, { timeout: 300 });
    assert.ok(Date.now() - t0 < 300, 'ползунок переехал за ' + (Date.now() - t0) + ' мс');
    await page.waitForTimeout(600);
    assert.ok(calls.some((c) => c.table === 'ad_autopilot_campaigns'), 'пометка ушла в базу');
});

// Звезда («Автопилот») в «Пульте» убрана с экрана по просьбе владельца, проверка про неё удалена
test('Пульт: обновление и фоновая подгрузка ставок не пересоздают строки (без «трясёт»)', async ({ page }) => {
    // Раньше render() целиком стирал #adv-pulse через innerHTML при каждой перерисовке AdsHQ,
    // а patchRow() подменял строку через replaceWith — ползунки теряли фокус и мигали на каждое обновление.
    await page.waitForFunction(() => document.querySelectorAll('#adv-pulse .adm-row:not(.skel)').length >= 3, null, { timeout: 5000 });
    await page.evaluate(() => {
        window.__tagged = [];
        document.querySelectorAll('#adv-pulse .adm-row, #adv-pulse .adp2-sl button').forEach((el, i) => {
            el.__identityTag = 'keep-' + i;
            window.__tagged.push(el);
        });
    });
    await page.evaluate(() => document.getElementById('ads-hq-reload')?.click());
    await page.waitForTimeout(SERVER_DELAY + 700);
    const survived = await page.evaluate(() =>
        window.__tagged.every((el) => el.isConnected && el.__identityTag));
    assert.ok(survived, 'строки/ползунки Пульта пережили «Обновить» без пересоздания DOM-узлов');
});

test('Окно кампании: открывается сразу, есть блоки макета, ESC закрывает, страница не уезжает вбок', async ({ page }) => {
    await page.waitForFunction(() => document.querySelectorAll('#adv-pulse .adm-r').length >= 3, null, { timeout: 5000 });
    const ms = await tapMs(page, '#adv-pulse .adm-det [data-pact="open"]', '.adp2-body.cw .cw-hd');
    assert.ok(ms < 300, 'окно открылось за ' + ms + ' мс');
    const has = await page.evaluate(() => ['.cw-grid2', '.cw-zones', '.cw-prod', '.cw-x'].every((s) => document.querySelector('.adp2-body.cw ' + s)));
    assert.ok(has, 'в окне есть блоки бюджета, зон и товаров');
    const over = await page.evaluate(() => { const b = document.querySelector('.adp2-body.cw'); return b.scrollWidth - b.clientWidth; });
    assert.ok(over <= 1, 'окно не выпирает вбок: ' + over);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.adp2-body.cw'), null, { timeout: 300 });
});

test('Карточка кампании: окно по центру с размытым фоном, на телефоне 360 по центру, закрытие крестиком и по фону', async ({ page }) => {
    await page.waitForSelector('.adm-mo:popover-open', { timeout: 3000 });
    const d = await page.evaluate(() => { const m = document.querySelector('.adm-mo'), r = m.getBoundingClientRect(), bd = getComputedStyle(m, '::backdrop'); return { cx: Math.round(r.left + r.width / 2), vw: innerWidth, w: Math.round(r.width), blur: bd.backdropFilter || bd.webkitBackdropFilter, sw: m.scrollWidth - m.clientWidth }; });
    assert.ok(Math.abs(d.cx - d.vw / 2) <= 2, 'окно по центру: ' + JSON.stringify(d));
    assert.ok(/blur\(8px\)/.test(d.blur), 'фон за окном размыт: ' + d.blur);
    assert.ok(d.sw <= 1, 'окно не выпирает вбок');
    await page.locator('.adm-mo .adm-cls').click();
    await page.waitForFunction(() => !document.querySelector('.adm-mo'), null, { timeout: 300 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => document.querySelector('.adm-row:not(.skel) .adm-r').click());
    await page.waitForSelector('.adm-mo:popover-open', { timeout: 3000 });
    const ph = await page.evaluate(() => { const r = document.querySelector('.adm-mo').getBoundingClientRect(); return { w: Math.round(r.width), cx: Math.round(r.left + r.width / 2), top: Math.round(r.top), h: Math.round(r.height) }; });
    assert.ok(ph.w <= 362 && Math.abs(ph.cx - 195) <= 2 && ph.top >= 40, 'на телефоне окно 360 по центру ниже строки состояния: ' + JSON.stringify(ph));
});

test('Дашборд на телефоне: новый компактный вид берёт цифры из блоков дашборда', async ({ page }) => {
    await page.setViewportSize({ width: 424, height: 900 });
    await page.evaluate(() => showTab('dashboard'));
    await page.waitForFunction(() => document.getElementById('tab-dashboard').classList.contains('nmd-on'), null, { timeout: 3000 });
    await page.evaluate(() => {
        const set = (s, t) => { const e = document.querySelector(s); if (e) { e.textContent = t; e.classList.remove('nr-skel'); } };
        set('#m-orders-sum', '6 275 018 ₽'); set('#m-orders-count', '1 229 шт'); set('#pnl-profit', '317 975 ₽');
    });
    await page.waitForFunction(() => /317 975/.test(document.getElementById('nr-md').innerText), null, { timeout: 2000 });
    assert.ok(await page.evaluate(() => !document.querySelector('#nr-md .nmd-hero')), 'верхней карточки заказов нет: заказы теперь в блоке #nr-ob');
    const hiddenOld = await page.evaluate(() => getComputedStyle(document.getElementById('dash-pnl')).display);
    assert.strictEqual(hiddenOld, 'none', 'старые блоки скрыты на телефоне');
});

test('Пульт: у каждой РК виден баланс, по нажатию открывается пополнение и сумма уходит в WB', async ({ page, calls }) => {
    await page.waitForFunction(() => document.querySelectorAll('#adv-pulse .adp2-bal').length >= 1, null, { timeout: 5000 });
    const bals = await page.evaluate(() => [...document.querySelectorAll('#adv-pulse .adp2-bal b')].map((b) => b.textContent.trim()));
    assert.ok(bals.every((t) => /сом|—/.test(t)), 'в каждой строке есть баланс в сомах: ' + bals.join(', '));
    const ms = await tapMs(page, '#adv-pulse .adp2-bal', '.adp2-md #adp2-dep');
    assert.ok(ms < 300, 'окно пополнения открылось за ' + ms + ' мс');
    await page.locator('.adp2-pre button[data-sum="2000"]').click();
    const before = await page.locator('#adv-pulse .adp2-bal b').first().textContent();
    await page.locator('#adp2-dep').click();
    await page.waitForFunction((b) => document.querySelector('#adv-pulse .adp2-bal b').textContent.trim() !== b.trim(), before, { timeout: 300 });
    await page.waitForTimeout(SERVER_DELAY + 400);
    const dep = calls.filter((c) => c.kind === 'fn' && c.name === 'wb-proxy' && c.body && c.body.action === 'advert_deposit');
    assert.strictEqual(dep.length, 1, 'пополнение ушло в WB один раз');
    assert.strictEqual(dep[0].body.params.sum, 2000, 'сумма 2000 ₽');
});

test('Дашборд на телефоне: число с барабанами цифр (NrWow) читается как число, а не скелет', async ({ page }) => {
    // Раньше textContent барабана — «0123456789…» на каждый разряд; компактный вид считал это мусором
    // и вечно держал серый скелет («мутно»), потом писал «Нет данных».
    await page.setViewportSize({ width: 424, height: 900 });
    await page.evaluate(() => showTab('dashboard'));
    await page.waitForFunction(() => document.getElementById('tab-dashboard').classList.contains('nmd-on'), null, { timeout: 3000 });
    await page.evaluate(() => {
        const host = document.getElementById('pnl-profit');
        host.classList.remove('nr-skel');
        window.NrWow.tickHost(host, '0', '1 200 000');
        const o = document.getElementById('m-orders-sum'); if (o) { o.classList.remove('nr-skel'); o.textContent = '6 000 000'; }
    });
    await page.waitForTimeout(800);
    const dbg = await page.evaluate(() => ({ md: document.getElementById('nr-md').innerText.slice(0, 120), host: document.getElementById('pnl-profit').outerHTML.slice(0, 200) }));
    assert.ok(/1 200 000/.test(dbg.md) && !/NaN/.test(dbg.md), JSON.stringify(dbg));
});

test('повторное открытие вкладки показывает прошлые цифры сразу', async ({ page }) => {
    await page.evaluate(() => showTab('dashboard'));
    await page.waitForTimeout(300);
    const ms = await page.evaluate(() => new Promise((done) => { const t0 = performance.now(); showTab('advertising'); const look = () => (document.querySelectorAll('.ads-sl').length ? done(performance.now() - t0) : performance.now() - t0 > 2000 ? done(2000) : requestAnimationFrame(look)); look(); }));
    assert.ok(ms < 200, 'список виден через ' + ms + ' мс');
});

test('после жёсткого обновления РК сразу показывает прошлые цифры из памяти браузера', async ({ page }) => {
    await page.evaluate(() => showTab('advertising'));
    await page.waitForFunction(() => document.querySelectorAll('.ads-sl').length > 0, null, { timeout: 8000 });
    await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => !!localStorage.getItem('nr_ads_hq_v1')), 'снимок РК сохранён');
    await page.goto(new URL('/space', page.url()).href);
    await page.waitForFunction(() => typeof showTab === 'function' && typeof cabinetsLoaded !== 'undefined' && cabinetsLoaded, null, { timeout: 15000 });
    const t0 = Date.now();
    await page.evaluate(() => showTab('advertising'));
    await page.waitForFunction(() => document.querySelectorAll('.ads-sl').length > 0, null, { timeout: 400 });
    assert.ok(Date.now() - t0 < 400, 'список виден через ' + (Date.now() - t0) + ' мс');
});

test('Окна из окна кампании открываются поверх него: выбор товара и уведомление', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelectorAll('#adv-pulse .adm-r').length >= 3, null, { timeout: 5000 });
    await page.locator('#adv-pulse .adm-det [data-pact="open"]').first().click();
    // на телефоне блок товаров свёрнут: раскрываем нажатием на строку «Товары»
    await page.waitForSelector('.adp2-body.cw .cw-prod .cw-ch', { timeout: 2000 });
    await page.click('.adp2-body.cw .cw-prod .cw-ch');
    await page.waitForSelector('.adp2-body.cw [data-pact="addp"]', { timeout: 2000 });
    await page.locator('.adp2-body.cw [data-pact="addp"]').first().scrollIntoViewIfNeeded();
    await page.click('.adp2-body.cw [data-pact="addp"]');
    await page.waitForSelector('.adp2-ov', { timeout: 2000 });
    const top1 = await page.evaluate(() => { const o = document.querySelector('.adp2-ov'); const r = o.querySelector('.adp2-md').getBoundingClientRect(); return o.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 20)); });
    assert.ok(top1, 'окно выбора товара должно быть поверх окна кампании');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.NrUi.toast('success', 'Проверка уведомления', ''));
    await page.waitForSelector('.nru-toast', { timeout: 1000 });
    const top2 = await page.evaluate(() => { const t = document.querySelector('.nru-toast'); const r = t.getBoundingClientRect(); return t.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
    assert.ok(top2, 'уведомление должно быть видно поверх окна кампании');
});

test('Ползунок режима «0 / 1» не отключает чистку «Полок» и список ключей', async ({ page }) => {
    const wb = CAMPS[0][0];
    await page.waitForFunction((w) => window.AdvShelves && window.AdvShelves.has(document.querySelector('.adp2-row') ? document.querySelector('.adp2-row').dataset.key.split(':')[0] : '', w), wb, { timeout: 6000 });
    const key = await page.evaluate((w) => [...document.querySelectorAll('.adp2-row')].map((r) => r.dataset.key).find((k) => k.split(':')[1] === String(w)), wb);
    for (const pos of [1, 0, 1]) {
        await page.evaluate(({ k, p }) => { const cab = k.split(':')[0], w = k.split(':')[1]; window.AdsHQ.setCampPos(cab, Number(w), p); }, { k: key, p: pos });
        await page.waitForTimeout(300);
    }
    const still = await page.evaluate((k) => window.AdvShelves.has(k.split(':')[0], k.split(':')[1]), key);
    assert.ok(still, 'чистка «Полок» осталась включённой после нажатий «1», «0», «1»');
});

(async () => {
    const srv = await serve();
    const base = 'http://127.0.0.1:' + srv.address().port;
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    let failed = 0;
    for (const t of tests) {
        let env;
        try { env = await open(browser, base); await t.fn(env); console.log('ok   ' + t.name); }
        catch (e) { failed++; console.log('FAIL ' + t.name + '\n     ' + String(e.message || e).split('\n').slice(0,14).join('\n     ')); }
        if (env) await env.ctx.close();
    }
    await browser.close();
    srv.close();
    if (failed) { console.log(failed + ' из ' + tests.length + ' не прошли'); process.exit(1); }
    console.log('e2e РК: все ' + tests.length + ' проверок прошли');
})();
