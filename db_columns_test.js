/* Запрос к столбцу или таблице, которых нет в базе, всегда падает, а подставные данные в e2e этого не видят (22 декабря 2026: полоса фото
   в «А/Б тестах» просила `sort_order` и была пустой). Здесь сверяем запросы сайта со столбцами боевой базы (снимок `e2e/db-columns.json`).
   Новый столбец или таблица: берутся и из миграций, снимок руками править не нужно. Запуск: node db_columns_test.js */
const fs = require('fs'), path = require('path'), assert = require('assert');
const cols = JSON.parse(fs.readFileSync(path.join(__dirname, 'e2e/db-columns.json'), 'utf8'));
const SNAP = '20261222210000', dir = path.join(__dirname, 'supabase/migrations');
const fresh = fs.readdirSync(dir).filter((f) => /\.sql$/.test(f) && f.slice(0, 14) > SNAP).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const inFresh = (w) => new RegExp('\\b' + w + '\\b').test(fresh);

function check(name, s) {
    const bad = [], re = /\.from\(\s*['"](\w+)['"]\s*\)/g; let m;
    while ((m = re.exec(s))) {
        if (/storage\s*$/.test(s.slice(Math.max(0, m.index - 12), m.index))) continue;
        const t = m[1], at = name + ':' + s.slice(0, m.index).split('\n').length;
        if (!cols[t]) { if (!inFresh(t)) bad.push(at + ' нет таблицы ' + t); continue; }
        const seg = s.slice(re.lastIndex, re.lastIndex + 800).split(/;|\n\s*\n|\.from\(/)[0], need = new Set(); let a;
        const sel = /\.select\(\s*['"]([^'"]*)['"]/g, flt = /\.(?:eq|neq|gte|lte|gt|lt|in|is|order|ilike|like)\(\s*['"](\w+)['"]/g;
        while ((a = sel.exec(seg))) if (!/[(*]/.test(a[1])) a[1].split(',').forEach((c) => { c = c.trim().split(':').filter(Boolean).pop() || ''; c = c.split('->')[0].trim(); if (c) need.add(c); });
        while ((a = flt.exec(seg))) need.add(a[1]);
        need.forEach((c) => { if (!cols[t].includes(c) && !inFresh(c)) bad.push(at + ' ' + t + '.' + c); });
    }
    return bad;
}
assert.deepStrictEqual(check('x', "db.from('rnp_articles').select('nm_id,sort_order').eq('zzz', 1)"), ['x:1 rnp_articles.sort_order', 'x:1 rnp_articles.zzz'], 'проверка ловит неизвестный столбец');
const files = fs.readdirSync(__dirname).filter((f) => f === 'dashboard.html' || (/\.js$/.test(f) && !/_test\.js$/.test(f)));
const bad = files.flatMap((f) => check(f, fs.readFileSync(path.join(__dirname, f), 'utf8')));
assert.deepStrictEqual(bad, [], 'запросы к столбцам, которых нет в базе');
// Чтение страницами: без порядка страницы пересекаются и теряют строки, а rnp_daily_data по id база перебирает целиком
function pages(name, s) {
    const out = [], at = (i) => name + ':' + s.slice(0, i).split('\n').length; let m;
    const re = /\.range\(\s*(?!0\b)/g;
    while ((m = re.exec(s))) { const q = s.slice(Math.max(0, m.index - 600), m.index).split(/;|\{\s*\n/).slice(-2).join(';'); if (/\.from\(/.test(q) && !/\.order\(/.test(q)) out.push(at(m.index) + ' страницы без порядка'); }
    const by = /from\('(?:rnp_daily_data|advertising_daily_stats)'\)[^;\n]*?(?:\.order\('id'|\}, \['id'\]\))/g;
    while ((m = by.exec(s))) out.push(at(m.index) + ' порядок по id: медленно, нужны дата и артикул');
    const pa = /\bpageAll\(function \(\) \{ return [^\n]*?; \}\)/g;
    while ((m = pa.exec(s))) if (!/\.order\(/.test(m[0])) out.push(at(m.index) + ' pageAll без порядка');
    return out;
}
assert.strictEqual(pages('x', "db.from('a').select('b').range(f, f + 999);").length, 1);
assert.strictEqual(pages('x', "db.from('rnp_daily_data').select('b').order('id').range(f, f + 999);").length, 1);
assert.deepStrictEqual(files.flatMap((f) => pages(f, fs.readFileSync(path.join(__dirname, f), 'utf8'))), [], 'чтение страницами без порядка');
// Общие загрузчики сами ставят порядок: у каждой таблицы, которую через них читают, такие столбцы должны быть (22 декабря 2026 «Реклама» падала на id)
function orders(f, name) { const m = fs.readFileSync(path.join(__dirname, f), 'utf8').match(new RegExp('const ' + name + ' = (\\{.*?\\});')); return Function('return ' + m[1])(); }
const D = orders('dashboard.html', 'PAGE_ORDER'), RN = orders('rnp-module.js', '_PAGE_ORDER'), badOrd = [];
let seen = 0;
files.forEach((f) => { for (const m of fs.readFileSync(path.join(__dirname, f), 'utf8').matchAll(/(?:fetchAllRows|safeRows)\(\s*['"](\w+)['"]/g)) {
    const t = m[1], ord = f === 'rnp-module.js' ? RN[t] : D[t] || ['id']; seen++;
    if (!cols[t] && !inFresh(t)) badOrd.push(f + ' нет таблицы ' + t); else if (!ord) badOrd.push(f + ' нет порядка для ' + t);
    else ord.forEach((c) => { if (cols[t] && !cols[t].includes(c)) badOrd.push(f + ' ' + t + '.' + c); });
} });
assert.ok(seen > 20, 'вызовы загрузчиков найдены: ' + seen);
assert.deepStrictEqual(badOrd, [], 'порядок страниц по столбцам, которых нет');
console.log('db_columns: запросы сайта сходятся со столбцами базы (' + files.length + ' файлов)');
