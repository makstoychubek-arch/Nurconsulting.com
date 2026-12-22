/** РНП «Общий»: недельное списание рекламы WB раскладывается по дням и не вычитается второй раз. */
const assert = require('assert');
const src = require('fs').readFileSync(__dirname + '/rnp-module.js', 'utf8');
const i = src.indexOf('    function _spreadAdv('), body = src.slice(i, src.indexOf('\n    }\n', i) + 6);
const spread = new Function(body + 'return _spreadAdv;')();
const mk = (o) => Object.fromEntries(Object.entries(o).map(([d, [s, a]]) => [d, { ad_spend: s, ded_adv: a }]));
const sum = (r, f) => Object.values(r).reduce((a, x) => a + (f(x) || 0), 0);

// закрытая неделя 14–20 декабря 2026 (пн–вс)
let r = spread(mk({ '2026-12-14': [38402, 0], '2026-12-15': [33055, 0], '2026-12-16': [33330, 0], '2026-12-17': [30312, 0], '2026-12-18': [32608, 0], '2026-12-19': [45156, 0], '2026-12-20': [52986, 255295], '2026-12-21': [48969, 0], '2026-12-22': [10, 0] }), '2026-12-22');
const wk = Object.fromEntries(Object.entries(r).filter(([d]) => d <= '2026-12-20'));
assert.ok(Math.abs(sum(wk, x => x.adv_day) - 255295) < 0.01, 'сумма недели ровно как в финотчёте');
assert.ok(wk['2026-12-14'].adv_day > 30000 && wk['2026-12-20'].adv_day < 60000, 'по дням, а не одной суммой');
assert.strictEqual(r['2026-12-21'].adv_day, 48969, 'неделя ещё не закрыта: дневной расход кампаний');
// статистики почти нет: поровну
r = spread(mk({ '2026-12-07': [0, 0], '2026-12-08': [0, 0], '2026-12-13': [100, 9000] }), '2026-12-22');
assert.deepStrictEqual(Object.values(r).map(x => x.adv_day), [3000, 3000, 3000]);
// два списания за неделю (стык месяцев)
r = spread(mk({ '2026-11-30': [30, 0], '2026-12-01': [30, 40], '2026-12-06': [40, 60] }), '2026-12-22');
assert.deepStrictEqual(Object.values(r).map(x => x.adv_day), [30, 30, 40]);
assert.ok(/m\.deduction_sum - advLump \+ m\.ad_charged/.test(src), 'недельная сумма из прибыли убрана, вместо неё доля дня');
console.log('rnp-adv-days_test: ok');
