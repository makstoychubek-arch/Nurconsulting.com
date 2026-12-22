/* Маркировка: сборка цветов из строк базы. Запуск: node nr-marking_test.js */
const assert = require('assert');
const { _group } = require('./nr-marking.js');
const r = (sort, grp, name, variant, size, x) => Object.assign({ sort, grp, name, variant, size, gtin: '1' + sort }, x);
const it = _group([r(5, 'Свитер', 'с1', 'бордо', '50-56'), r(1, 'Костюм', 'к1', 'чёрный', '36'), r(4, 'Свитер', 'с1', 'бордо', '40-48', { nm_id: 7 }), r(2, 'Костюм', 'к1', 'чёрный', '38', { gtin: null }), r(9, 'Костюм', 'к2', 'синий', '36')]);
assert.deepStrictEqual(it.map((x) => [x.g, x.r.name, x.s.map((s) => s.size).join()]), [['Костюм', 'к1', '36,38'], ['Костюм', 'к2', '36'], ['Свитер', 'с1', '40-48,50-56']], 'порядок как в таблице, группа вместе');
assert.strictEqual(it[2].r.nm_id, 7, 'артикул WB берём из любой строки цвета');
console.log('nr-marking: ok');
