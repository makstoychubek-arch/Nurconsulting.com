/** Автоаудит телефона (390): по каждой вкладке ищет горизонтальную прокрутку, вылезающее за экран, мелкие кнопки, битые картинки, ошибки консоли. node e2e/mobile-audit.js */
const { serve, openApp, chromium, ADMIN_ID, CAB } = require('./harness.js');
const day = (n) => new Date(Date.now() + 6 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
const ARTS = [{ nm: 1001, sa: 'костюм_оверсайз_бежевый_длинное_название', cat: 'Костюмы' }, { nm: 1002, sa: 'b', cat: 'Костюмы' }, { nm: 2001, sa: 'свитер_ айвори', cat: 'Свитеры' }];
const W = +process.env.W || 390, THEME = process.env.THEME || '';
(async () => {
    const srv = await serve();
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    const tables = {
        spaces: [{ id: 's0', user_id: ADMIN_ID, email: 'makstoychubek@gmail.com', status: 'active', tariff_plan: 'vip', is_super_admin: true, first_name: 'M', last_name: 'T', full_name: 'M T' }],
        cabinets: [{ id: CAB, name: 'Длинное название кабинета ИП', wb_token_set: true, user_id: ADMIN_ID }],
        rnp_articles: ARTS.map((a, i) => ({ id: 'a' + i, cabinet_id: CAB, nm_id: a.nm, seller_article: a.sa, name: a.sa, card_title: 'Костюм оверсайз женский домашний', category: a.cat, is_active: true, cost_price: 1000, photo_url: null, sort_order: i, imt_id: 7 })),
        rnp_daily_data: ARTS.flatMap((a, i) => Array.from({ length: 28 }, (_, d) => ({ cabinet_id: CAB, nm_id: a.nm, date: day(d), orders_count: 10 + i, orders_sum: 5000000, sales_count: 6, sales_sum: 3000000, ad_spend: 500, impressions: 1000, clicks: 50 }))),
    };
    const env = await openApp(browser, 'http://127.0.0.1:' + srv.address().port, { phone: true, functions: { 'wb-proxy': async () => ({}) }, userId: ADMIN_ID, email: 'makstoychubek@gmail.com', latencyMs: 10, tables, rpcs: { is_super_admin: true } });
    const { page, errors } = env;
    await page.setViewportSize({ width: W, height: 844 });
    if (THEME) { await page.evaluate((t) => { applyTheme(t); }, THEME); }
    await page.evaluate(() => { const s = document.getElementById('nr-splash'); if (s) s.remove(); });
    await page.waitForTimeout(1500);
    const tabs = await page.evaluate(() => [...document.querySelectorAll('.tab-content')].map((e) => e.id.replace(/^tab-/, '')));
    const out = [];
    for (const t of tabs) {
        try { await page.evaluate((n) => showTab(n), t); } catch (e) { out.push({ tab: t, err: 'showTab: ' + e.message }); continue; }
        await page.waitForTimeout(700);
        const r = await page.evaluate((t) => {
            const vw = innerWidth, root = document.getElementById('tab-' + t);
            if (!root || getComputedStyle(root).display === 'none') return { hidden: true };
            const vis = (e) => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0 && +s.opacity > 0; };
            const inScroller = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
            const label = (e) => (e.id ? '#' + e.id : '') + '.' + String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).trim().split(/\s+/).slice(0, 2).join('.') + ' «' + (e.textContent || '').trim().slice(0, 24) + '»';
            const rgba = (c) => { const m = c.match(/[\d.]+/g); if (m && /^color\(srgb/.test(c)) { m[0] = m[0] * 255; m[1] = m[1] * 255; m[2] = m[2] * 255; } return m ? { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] } : null; };
            const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
            const bgOf = (e) => { let acc = null; for (let p = e; p; p = p.parentElement) { const c = rgba(getComputedStyle(p).backgroundColor); if (!c || c.a === 0) continue; if (getComputedStyle(p).backgroundImage !== 'none') return null; if (c.a >= 0.98) return c; } return { r: 255, g: 255, b: 255, a: 1, dflt: true }; };
            const lowc = [];
            const over = [], small = [], clip = [], img = [];
            root.querySelectorAll('*').forEach((e) => {
                if (!vis(e)) return;
                const b = e.getBoundingClientRect();
                if ((b.right > vw + 2 || b.left < -2) && !inScroller(e) && !e.closest('svg') && getComputedStyle(e).position !== 'fixed') over.push(label(e) + ' ' + Math.round(b.left) + '..' + Math.round(b.right));
                if (e.matches('button,a[href],[role=button],input:not([type=hidden]),select') && (b.height < 28 || b.width < 28) && !inScroller(e)) small.push(label(e) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
                if (e.matches('button,.btn,th,label') && e.children.length === 0 && e.scrollWidth > e.clientWidth + 2 && /hidden/.test(getComputedStyle(e).overflow) && getComputedStyle(e).textOverflow !== 'ellipsis') clip.push(label(e));
                if (e.children.length === 0 && (e.textContent || '').trim().length > 1 && !e.closest('svg,canvas,[disabled],.skeleton,[class*=blur]')) { const st = getComputedStyle(e), fg = rgba(st.color), bg = bgOf(e); if (fg && bg && !bg.dflt && fg.a > 0.9 && +st.opacity === 1 && st.filter === 'none') { const l1 = lum(fg), l2 = lum(bg), cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); if (cr < 3) lowc.push(label(e) + ' ' + cr.toFixed(1)); } }
                if (e.tagName === 'IMG' && e.complete && e.naturalWidth === 0 && e.src) img.push(e.src.slice(-40));
            });
            return { scrollX: document.documentElement.scrollWidth > vw + 1 ? document.documentElement.scrollWidth : 0, over: [...new Set(over)].slice(0, 6), small: [...new Set(small)].slice(0, 6), clip: [...new Set(clip)].slice(0, 4), img: img.slice(0, 3), lowc: [...new Set(lowc)].slice(0, 6) };
        }, t);
        out.push(Object.assign({ tab: t }, r));
    }
    let n = 0;
    for (const r of out) {
        if (r.hidden) continue;
        const bad = r.err || r.scrollX || (r.over && r.over.length) || (r.small && r.small.length) || (r.clip && r.clip.length) || (r.img && r.img.length) || (r.lowc && r.lowc.length);
        if (!bad) continue;
        console.log('\n== ' + r.tab); if (r.err) console.log(r.err);
        if (r.scrollX) { console.log('  ГОРИЗОНТАЛЬНАЯ ПРОКРУТКА ' + r.scrollX); n++; }
        (r.over || []).forEach((x) => { console.log('  вылезает: ' + x); n++; });
        (r.small || []).forEach((x) => { console.log('  мелкая цель: ' + x); n++; });
        (r.clip || []).forEach((x) => { console.log('  обрезан текст: ' + x); n++; });
        (r.lowc || []).forEach((x) => { console.log('  слабый контраст: ' + x); n++; });
        (r.img || []).forEach((x) => { console.log('  битая картинка: ' + x); n++; });
    }
    const errs = (errors || []).filter((e) => !/favicon|Failed to load resource|net::ERR/i.test(String(e)));
    errs.slice(0, 15).forEach((e) => console.log('консоль: ' + String(e).slice(0, 160)));
    console.log('\nвкладок: ' + tabs.length + ', находок: ' + n + ', ошибок консоли: ' + errs.length);
    await browser.close(); srv.close();
})();
