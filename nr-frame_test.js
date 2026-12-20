// Каркас страницы: у каждой вкладки есть каркас, он целиком в одном корне #nr-frame и уходит вместе с ним.
const assert = require('assert');
const F = require('./nr-frame.js');
Object.keys(F.KIND).forEach(function (p) {
  assert.ok(F.PAGES[F.KIND[p]], 'для вкладки ' + p + ' есть каркас');
  const h = F.html(p);
  assert.ok(h.includes('f-rail') && h.includes('f-main') && h.includes('f-sk'), p + ': меню, основной блок и плашки');
  assert.ok(!/Загрузка|<img|—/.test(h), p + ': без текста и картинок');
});
assert.strictEqual(F.kind('unknown-tab'), 'generic', 'неизвестная вкладка получает общий каркас');
const src = require('fs').readFileSync(__dirname + '/nr-frame.js', 'utf8');
assert.ok(src.includes("el.remove(); st.remove()"), 'корень и стили убираются вместе');
console.log('nr-frame: ok');
