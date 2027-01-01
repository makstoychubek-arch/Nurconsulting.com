/* node nr-guide_test.js: объяснение есть у каждой страницы меню, тексты короткие, окно собирается */
const a = require('assert'), fs = require('fs'), G = require('./nr-guide.js'); require('./nr-adbal.js');
const nav = fs.readFileSync(__dirname + '/nr-nav.js', 'utf8'), names = ['Дашборд', 'РНП – Общий', 'РНП – По артикулам', 'РНП – Логистика'];
const fx = nav.slice(nav.indexOf('FIXED_T = {')); for (const m of fx.slice(0, fx.indexOf('};')).matchAll(/\['([^']+)', '([^']+)'\]/g)) names.push(m[1] + ' – ' + m[2]);
const gt = nav.slice(nav.indexOf('GOODS_T = {')); for (const m of gt.slice(0, gt.indexOf('}')).matchAll(/: '([^']+)'/g)) names.push('Товары – ' + m[1]);
for (const [s, l] of [['Продвижение', 'Кампании|Акции|Раздачи|Контент'], ['Логистика', 'Задачи|Расходы|Штрафы'], ['Аналитика', 'ABC|Сезонность|Цены']]) for (const x of l.split('|')) { a.ok(nav.includes("label: '" + x + "'"), x); names.push(s + ' – ' + x); }
for (const n of names) if (!n.startsWith('Настройки')) a.strictEqual(G.find(n), n, 'нет объяснения: ' + n);
a.strictEqual(G.find('Настройки – Оплата'), 'Настройки'); a.strictEqual(G.find('РНП – Свитер'), 'РНП – Артикул'); a.strictEqual(G.find('Продвижение – Кампания'), 'Продвижение – Кампании'); a.strictEqual(G.find(''), 'Дашборд');
for (const k of Object.keys(G.GUIDES)) { const h = G.html(k); a.strictEqual((h.match(/class="nrlg-sl"/g) || []).length, G.GUIDES[k].length); a.ok(!/undefined|NaN|—/.test(h), k); for (const s of G.GUIDES[k]) a.ok(s.say.length < 330 && [1, 2, 3].includes(s.who) && fs.existsSync(__dirname + '/assets/guide/G' + s.who + '.webp'), k + ': ' + s.t); }
a.strictEqual(G.GUIDES['РНП – Логистика'].length, 7);
console.log('nr-guide: все проверки прошли, страниц ' + names.length);
