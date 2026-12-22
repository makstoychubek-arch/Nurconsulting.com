// Прогрев вкладок: по очереди, раз в 10 минут, чужая ошибка не мешает, скрытая вкладка не прогревается.
const assert = require('assert');
const W = require('./nr-warm.js');
(async () => {
    const log = []; let live = 0;
    const job = (n, bad) => async (sb, cab) => { live++; assert.strictEqual(live, 1, 'работы не идут одновременно'); await new Promise((r) => setTimeout(r, 5)); live--; log.push(n + cab); if (bad) throw new Error('x'); };
    W.add('a', job('a', true)); W.add('b', job('b'), () => false); W.add('c', job('c'));
    let cab = '1'; const warn = console.warn; console.warn = () => {};
    W.start(() => ({ sb: {}, cab }));
    await W.run(); assert.deepStrictEqual(log, ['a1', 'c1']);
    await W.run(); assert.deepStrictEqual(log, ['a1', 'c1'], 'повтор раньше 10 минут не идёт');
    cab = '2'; await W.run(); assert.deepStrictEqual(log, ['a1', 'c1', 'a2', 'c2']);
    console.warn = warn; console.log('nr-warm_test: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
