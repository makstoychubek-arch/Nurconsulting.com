/* Маркировка: сборка цветов из строк базы. Запуск: node nr-marking_test.js */
const assert = require('assert');
const { _group, _sections, _seasonOf, _compose } = require('./nr-marking.js');
const r = (sort, grp, name, variant, size, x) => Object.assign({ sort, grp, name, variant, size, gtin: '1' + sort }, x);
const it = _group([r(5, 'Свитер', 'с1', 'бордо', '50-56'), r(1, 'Костюм', 'к1', 'чёрный', '36'), r(4, 'Свитер', 'с1', 'бордо', '40-48', { nm_id: 7 }), r(2, 'Костюм', 'к1', 'чёрный', '38', { gtin: null }), r(9, 'Костюм', 'к2', 'синий', '36')]);
assert.deepStrictEqual(it.map((x) => [x.g, x.r.name, x.s.map((s) => s.size).join()]), [['Костюм', 'к1', '36,38'], ['Костюм', 'к2', '36'], ['Свитер', 'с1', '40-48,50-56']], 'порядок как в таблице, группа вместе');
assert.strictEqual(it[2].r.nm_id, 7, 'артикул WB берём из любой строки цвета');
const g = (name, ...n) => ({ name, items: n.map((nm_id) => ({ nm_id })) }), x = (nm_id, gr) => ({ g: gr, r: { nm_id }, s: [] });
assert.deepStrictEqual(_sections([x(1, 'К'), x(null, 'П'), x(2, 'С'), x(3, 'К'), x(1, 'К')], [g('Свитера', 2, 9), g('Костюмы', 3, 1), g('Пусто', 8)]),
    [{ name: 'Свитера', idx: [2] }, { name: 'Костюмы', idx: [3, 0, 4] }, { name: 'П · нет в РНП', idx: [1] }], 'связки и порядок РНП, несвязанные в конце');
assert.deepStrictEqual(_sections([x(1, 'К')], []), [{ name: 'К', idx: [0] }], 'без РНП группы таблицы');
assert.deepStrictEqual(['Костюм-рубашка', 'Кимоно принт', 'Сингапур короткий', 'Сингапур длинный', 'Свитер', 'Пиджак овал', 'Костюм гипюр', 'Новое'].map((k) => _seasonOf({ g: k })), ['Лето', 'Лето', 'Лето', 'Лето', 'Зима', 'Весна', 'Лето', 'Всесезонные'], 'в «Лето» четыре модели и гипюр');
assert.strictEqual(_compose('Вискоза 50%, полиэстер 28% , нейлон 5%спандекс 17%'), 'Вискоза 50%, полиэстер 28%, нейлон 5%, спандекс 17%', 'состав одним видом');
console.log('nr-marking: ok');
