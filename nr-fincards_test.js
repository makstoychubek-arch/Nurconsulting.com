/* Крупные карточки дашборда: реализация − услуги − налоги и затраты = прибыль, «Вместе» = WB + Ozon. Запуск: node nr-fincards_test.js */
const a = require('assert'), { view, group } = require('./nr-fincards.js');
const wb = { real: 1000, comm: 200, logi: 100, pen: 10, other: 20, ad: 70, tax: 20, net: 580, cost: 300, profit: 280 };
const oz = { real: 500, comm: 100, logi: 60, pen: 0, other: 30, ad: 10, tax: 10, net: 290, cost: 400, profit: -110 };
[wb, oz].forEach((x) => { const g = group(x); a.strictEqual(g.real - g.serv - g.exp, g.profit); a.strictEqual(g.comm + g.logi + g.ad + g.rest, g.serv); });
const all = view({ wb, oz, hasOz: true }, 'all');
a.deepStrictEqual(all.cards.map((c) => c.v), [1500, 600, 730, 170]); a.deepStrictEqual(all.cards[3].rows.map((r) => r[1]), ['280', '−110']);
a.deepStrictEqual(all.minis.map((c) => c.v), [300, 160, 80, 60]);
a.strictEqual(view({ wb, oz, hasOz: false }, 'all').cards[0].rows[0][0], 'К выводу', 'Ozon нет: вид одной площадки');
const o = view({ wb, oz, hasOz: true }, 'ozon'); a.strictEqual(o.cards[3].v, -110); a.strictEqual(o.cards[3].tone, 'neg'); a.strictEqual(view({ wb: {}, oz: {} }, 'wb').cards[1].chip, '—');
console.log('nr-fincards: все проверки прошли');
