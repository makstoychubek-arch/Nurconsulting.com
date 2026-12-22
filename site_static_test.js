// Служебные файлы сайта: robots, sitemap, 404, политика и оферта, мета-теги, мониторинг, безопасные заголовки.
const fs = require('fs');
const assert = require('assert');
const read = (f) => fs.readFileSync(f, 'utf8');

assert.ok(/Sitemap: https:\/\/nurcon\.kg\/sitemap\.xml/.test(read('robots.txt')));
assert.ok(/Disallow: \/space/.test(read('robots.txt')), 'приложение не индексируем');
const sm = read('sitemap.xml');
for (const p of ['/consulting', '/login', '/privacy', '/terms']) assert.ok(sm.includes(`<loc>https://nurcon.kg${p}</loc>`), 'sitemap: ' + p);
for (const f of ['404.html', 'privacy.html', 'terms.html']) assert.ok(fs.existsSync(f), f);
assert.ok(/noindex/.test(read('404.html')), '404 не индексируем');
assert.ok(/ИНН/.test(read('privacy.html')) && /проверен юристом/.test(read('terms.html')), 'юридические тексты помечены как требующие проверки');

for (const f of ['login.html']) {
    const h = read(f);
    for (const t of ['og:title', 'og:description', 'og:image', 'twitter:card', 'rel="canonical"', 'name="description"']) assert.ok(h.includes(t), f + ': ' + t);
}
assert.ok(fs.existsSync('img/og.png'), 'картинка для ссылок');
for (const f of ['login.html', 'dashboard.html']) assert.ok(read(f).includes('/nr-monitor.js'), f + ': монитор ошибок');

const v = JSON.parse(read('vercel.json'));
const csp = v.headers[0].headers.find((h) => h.key === 'Content-Security-Policy');
assert.ok(csp && /frame-ancestors 'self'/.test(csp.value) && !/script-src/.test(csp.value), 'CSP без script-src: не ломает сайт');
assert.ok(v.rewrites.some((r) => r.source === '/privacy') && v.rewrites.some((r) => r.source === '/terms'));

// монитор не должен падать и ограничен по числу сообщений
// Общие файлы из корня подключены с версией по содержимому, иначе к новой странице подходит старая копия из памяти браузера
for (const f of ['dashboard.html', 'login.html', 'consulting.html', 'reset-password.html', 'gate.html']) for (const m of read(f).matchAll(/src="\/([\w-]+\.js)(\?v=([0-9a-f]+))?"/g))
    assert.strictEqual(m[3], require('crypto').createHash('sha256').update(read(m[1])).digest('hex').slice(0, 10), f + ': версия ' + m[1] + ' (запустите npm run build)');
const src = read('nr-monitor.js');
assert.ok(/MAX = 5/.test(src) && /sendBeacon/.test(src));

// Два лендинга на одном домене: / (NR Space) и /consulting (Nur Consulting), с переключателем между ними
const cons = read('consulting.html');
assert.ok(cons.includes('rel="canonical" href="https://nurcon.kg/consulting"') && cons.includes('og:title'), 'consulting: мета-теги');
assert.ok(cons.includes('instagram.com/___nurbolot'), 'consulting: Instagram Нурболота');
assert.ok(cons.includes('wa.me/996502446688') && !cons.includes('/login?tab=register'), 'consulting: главная кнопка WhatsApp');
assert.ok(!/\d+\s?(млн|лет)/.test(cons), 'consulting: без выдуманных цифр');
assert.ok(v.rewrites.some((r) => r.source === '/consulting' && r.destination === '/consulting.html'));
assert.ok(read('scripts/build-assets.js').includes("'consulting.html'") && read('tailwind.config.build.js').includes('consulting.html'), 'consulting.html в сборке стилей');
console.log('site_static_test: ok');
