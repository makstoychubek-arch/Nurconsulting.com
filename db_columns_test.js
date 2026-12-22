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
console.log('db_columns: запросы сайта сходятся со столбцами базы (' + files.length + ' файлов)');
