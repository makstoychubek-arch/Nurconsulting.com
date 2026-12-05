import assert from 'node:assert/strict';
import { decide, stepDown, stepUp } from './price-auto.ts';

const down = { on: true, step: 3, every: 7, days: 7, stock: 100, floor: 4200 };
const up = { on: true, step: 2, every: 7, stock: 40, ord: 6, ceil: 5600 };
const base = { price: 4852, stock: 150, ordersWindow: 0, ordersPerDay: 0, daysSinceChange: 30 };

assert.equal(stepDown(down, base)?.newPrice, 4706, '−3% от 4852');
assert.equal(stepDown({ ...down, on: false }, base), null, 'выключено');
assert.equal(stepDown(down, { ...base, ordersWindow: 1 }), null, 'есть заказы');
assert.equal(stepDown(down, { ...base, stock: 100 }), null, 'остаток не больше порога');
assert.equal(stepDown(down, { ...base, daysSinceChange: 3 }), null, 'не чаще, чем раз в 7 дней');
assert.equal(stepDown(down, { ...base, price: 4250 })?.newPrice, 4200, 'не ниже минимума');
assert.equal(stepDown(down, { ...base, price: 4200 }), null, 'на минимуме дальше не идём');

assert.equal(stepUp(up, { ...base, stock: 30 })?.newPrice, 4949, 'мало остатка, +2%');
assert.equal(stepUp(up, { ...base, ordersPerDay: 8 })?.newPrice, 4949, 'много заказов');
assert.equal(stepUp(up, base), null, 'остатка достаточно, заказов мало');
assert.equal(stepUp(up, { ...base, stock: 30, price: 5550 })?.newPrice, 5600, 'не выше максимума');
assert.equal(stepUp(up, { ...base, stock: 30, price: 5600 }), null, 'на максимуме');
assert.equal(stepUp({ ...up, ceil: 0 }, { ...base, stock: 30 })?.newPrice, 4949, 'ceil 0 = без потолка');

assert.equal(decide(down, up, base)?.kind, 'down');
assert.equal(decide(down, up, { ...base, stock: 30 })?.kind, 'up', 'остаток мал: понижение не подходит, работает повышение');
assert.equal(decide({ ...down, on: false }, { ...up, on: false }, base), null);
console.log('price-auto: ok');
