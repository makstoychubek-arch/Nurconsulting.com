import assert from 'node:assert/strict';
import { adaptAdvert, advertToV2 } from './wb-advert-v3.ts';
import { parseAdvState } from './adv-state.ts';
const A = 'https://advert-api.wildberries.ru', uni = { advertId: 1, status: 9, settings: { name: 'Полки', paymentType: 'cpm', placements: ['combined'] }, nms: [{ nmId: 5, subject: { id: 1, name: 'Костюмы' }, bids: [{ type: 'combined', value: 65000 }] }], timestamps: { created: '2026-01-01T10:00:00+03:00' }, currency: 'KGS', restrictions: { canChangeNms: true } };
const man = { ...uni, advertId: 2, status: 11, settings: { name: 'Поиск', paymentType: 'cpc', placements: ['search'] }, nms: [{ nmId: 6, bids: [{ type: 'search', value: 500 }] }] };
const u = advertToV2(uni), m = advertToV2(man);
assert.equal(u.bid_type, 'unified'); assert.deepEqual(u.settings.placements, { search: true, recommendations: true }); assert.deepEqual(u.nm_settings[0].bids_kopecks, { search: 65000, recommendations: 65000 });
assert.equal(m.bid_type, 'manual'); assert.deepEqual(m.settings, { name: 'Поиск', payment_type: 'cpc', placements: { search: true, recommendations: false } }); assert.deepEqual(m.nm_settings[0].bids_kopecks, { search: 500, recommendations: 0 });
assert.deepEqual(parseAdvState(m).zones, { search: true, recommendations: false });
const calls: any[] = [], send = (pages: any[]) => async (url: string, init: any) => { calls.push([url, init]); const b = pages.shift(); return new Response(JSON.stringify(b), { status: b.error ? 429 : 200 }); };
// все страницы, пока next не пустой
let r: any = await adaptAdvert(A + '/api/advert/v2/adverts?statuses=-1%2C9%2C11', { headers: { Authorization: 'x' } }, send([{ adverts: [uni], next: 'abc' }, { adverts: [man], next: '' }]));
assert.deepEqual((await r.json()).adverts.map((a: any) => a.id), [1, 2]); assert.deepEqual(calls.map((c) => c[0]), [A + '/api/advert/v3/adverts?statuses=9%2C11', A + '/api/advert/v3/adverts?statuses=9%2C11&next=abc']); assert.equal(calls[1][1].headers.Authorization, 'x');
// по номеру: без других условий, статус отбираем сами
calls.length = 0; r = await adaptAdvert(A + '/api/advert/v2/adverts?statuses=9&ids=1,2', {}, send([{ adverts: [uni, man], next: '' }]));
assert.deepEqual((await r.json()).adverts.map((a: any) => a.id), [1]); assert.equal(calls[0][0], A + '/api/advert/v3/adverts?advertIds=1,2');
r = await adaptAdvert(A + '/api/advert/v2/adverts?ids=1', {}, send([{ error: 1 }])); assert.equal(r.status, 429, 'ошибка WB доходит до функции');
// остаток денег
calls.length = 0; r = await adaptAdvert(A + '/adv/v1/budget?id=7', { headers: { Authorization: 'x' } }, send([{ adverts: [{ advertId: 7, currency: 'KGS', total: 1200 }] }]));
assert.equal((await r.json()).total, 1200); assert.equal(calls[0][1].method, 'POST'); assert.equal(calls[0][1].body, '{"advertIds":[7]}'); assert.equal(calls[0][1].headers.get('Authorization'), 'x');
assert.equal(await adaptAdvert(A + '/adv/v1/budget/deposit?id=7', {}, send([])), null); assert.equal(await adaptAdvert('https://example.com/adv/v1/budget?id=7', {}, send([])), null);
const { parseMinBids } = await import('./wb-advert-bids.ts');
assert.deepEqual(parseMinBids({ bids: [{ nm_id: 5, bids: [{ type: 'search', value: 155, currency: 'KGS' }] }] }, 'search'), [{ nm_id: 5, placement: 'search', bid_kopecks: 155 }]);
console.log('wb-advert-v3_test: ok');
