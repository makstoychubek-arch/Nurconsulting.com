/** РНП: реклама WB вычитается из прибыли в день списания, а по артикулам делится по расходу кампаний за ту же неделю. */
const assert = require('assert');
const src = require('fs').readFileSync(__dirname + '/rnp-module.js', 'utf8');
const cut = (a) => { const i = src.indexOf(a); assert.ok(i > 0, a); return src.slice(i, src.indexOf('\n    }\n', i) + 6); };
const split = new Function(src.match(/ {4}const _monday = .*\n/)[0] + cut('    function _splitAdv(') + 'return _splitAdv;')();
const st = (d, nm, spend) => ({ d, nm, spend }), sum = (o) => Object.values(o).reduce((a, x) => a + x, 0), near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, m + ': ' + a + ' ≠ ' + b);

// закрытая неделя 14–20 декабря 2026 (пн–вс): 3 к 1 по расходу, соседняя неделя не влияет
let r = split({ '2026-12-14': { ded_adv: 0 }, '2026-12-20': { ded_adv: 800 } }, [st('2026-12-14', 1, 500), st('2026-12-16', 2, 200), st('2026-12-20', 1, 100), st('2026-12-21', 2, 9999), st('2026-12-13', 2, 9999)]);
assert.strictEqual(r['2026-12-14'].adv_nm, undefined, 'в обычный день списания нет');
near(r['2026-12-20'].adv_nm[1], 600, 'доля первого артикула'); near(sum(r['2026-12-20'].adv_nm), 800, 'доли складываются ровно в списание');
// стык месяцев: два списания за неделю, доли те же
r = split({ '2026-12-01': { ded_adv: 40 }, '2026-12-06': { ded_adv: 60 } }, [st('2026-11-30', 1, 50), st('2026-12-05', 2, 50)]);
near(r['2026-12-01'].adv_nm[1], 20, 'первое списание'); near(r['2026-12-06'].adv_nm[2], 30, 'второе списание');
// статистики почти нет: на артикулы не угадываем
r = split({ '2026-12-06': { ded_adv: 9000 } }, [st('2026-12-02', 1, 100)]);
assert.deepStrictEqual(r['2026-12-06'].adv_nm, {});
assert.ok(!/adSpend|_spreadAdv/.test(src), 'дневной расход кампаний в прибыль не идёт');
assert.ok(/key: 'ad_spend', +label: 'Расход'/.test(src), 'дневной расход стоит в «Показателях РК»');
console.log('rnp-adv-days_test: ok');
