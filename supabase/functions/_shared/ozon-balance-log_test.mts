import assert from 'node:assert/strict';
import { diffFlat, flatten } from './ozon-balance-log.ts';

const a = flatten({ total: { closing_balance: { value: 100.5, currency_code: 'RUB' }, accrued: { value: 10 } }, cashflows: { services: [{ name: 'Crossdocking', price: -30 }, { name: 'Ads', price: -5 }], period: { begin: 'x' } } });
assert.equal(a['total.closing_balance'], 100.5);
assert.equal(a['cashflows.services.Crossdocking.price'], -30);
assert.ok(!Object.keys(a).some((k) => k.includes('period')));
const b = flatten({ total: { closing_balance: { value: 90.5 }, accrued: { value: 10 } }, cashflows: { services: [{ name: 'Crossdocking', price: -60 }, { name: 'Ads', price: -5 }] } });
const d = diffFlat(a, b);
assert.equal(d.length, 2);
assert.equal(d[0].key, 'cashflows.services.Crossdocking.price');
assert.equal(d[0].delta, -30);
assert.equal(d[1].key, 'total.closing_balance');
assert.equal(diffFlat(null, { x: 1 })[0].delta, 1);
console.log('ozon-balance-log_test: ok');
