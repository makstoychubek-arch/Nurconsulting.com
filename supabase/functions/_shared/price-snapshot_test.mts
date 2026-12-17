import assert from 'node:assert';
import { parseGoods, chunk } from './price-snapshot.ts';
const rows = parseGoods({ data: { listGoods: [
    { nmID: 1, discount: 20, sizes: [{ price: 1000, discountedPrice: 800 }] },
    { nmID: 2, discount: 10, sizes: [{ price: 500 }] },
    { nmID: 3, sizes: [{ price: 0 }] },
    { nmID: 0, sizes: [{ price: 5 }] },
] } });
assert.deepStrictEqual(rows, [{ nm_id: 1, price: 1000, discount: 20, discounted: 800 }, { nm_id: 2, price: 500, discount: 10, discounted: 450 }]);
assert.deepStrictEqual(parseGoods(null), []);
assert.deepStrictEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
console.log('price-snapshot: все проверки прошли');
