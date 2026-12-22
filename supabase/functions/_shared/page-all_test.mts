import assert from 'node:assert';
import { pageAll } from './page-all.ts';

const mk = (n: number, bad = -1, seen: string[] = []) => () => {
    const q: any = {
        order: (c: string) => { seen.push(c); return q; },
        range: (f: number, t: number) => Promise.resolve(f === bad ? { data: null, error: { message: 'x' } }
            : { data: Array.from({ length: Math.max(0, Math.min(n, t + 1, f + 1000) - f) }, (_, i) => f + i), error: null }),
    };
    return q;
};
for (const n of [0, 3, 999, 1000, 1001, 5000, 13931]) assert.deepStrictEqual((await pageAll(mk(n))).data, Array.from({ length: n }, (_, i) => i), 'строк ' + n);
assert.deepStrictEqual(await pageAll(mk(5000, 2000)), { data: null, error: { message: 'x' } }); // часть данных за целое не выдаём
const seen: string[] = []; await pageAll(mk(1, -1, seen), ['nm_id', 'date']); assert.deepStrictEqual(seen, ['nm_id', 'date']);
assert.ok((await pageAll(mk(99999), ['id'], 4, 9)).error);
console.log('page-all_test: ok');
