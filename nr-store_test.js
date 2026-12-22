const assert = require('assert');
const S = require('./nr-store.js');
const C = '21cffafa-0000';
['nr_fin_v1_' + C + '_2026-12-01_2026-12-21', 'nr_oz_ozon_finance_daily_' + C + '_{}', 'nr_rnp_core_v1_x', 'nr_rnp_photos_v3_' + C, 'nr_ru_' + C, 'nr_rp_' + C, 'nr_an_abc_' + C].forEach((k) => assert.ok(S.isCache(k), k + ' это кэш'));
// то, что нельзя восстановить с сервера, не чистим никогда
['sb-x-auth-token', 'selected_cabinet_id', 'nr_plansheet_' + C, 'nr_ru_snap_' + C + '_wb', 'nr_rp_prefs_' + C, 'nr_oz_bal_v3_' + C, 'nr_season_ov_' + C, 'nr_rnp_heat_v1', 'nr_rnp_sel_' + C, 'nr_seo_' + C, 'nr_marking_' + C, 'nr_pins', 'nr_an_shut', 'nr_gs_rows_1', 'nr_leaks_thr_' + C, 'nr_promo_min_' + C, 'nr_glass'].forEach((k) => assert.ok(!S.isCache(k), k + ' не трогаем'));
const it = [{ k: 'nr_fin_v1_new', t: 9, n: 100 }, { k: 'nr_fin_v1_' + C, t: 1, n: 500 }, { k: 'nr_fin_v1_other', t: 1, n: 50 }, { k: 'nr_fin_v1_mid', t: 5, n: 100 }];
assert.deepStrictEqual(S.victims(it, 60, C), ['nr_fin_v1_other', 'nr_fin_v1_' + C], 'сначала давнее чужих кабинетов');
assert.strictEqual(S.victims(it, Infinity, C).length, 4);
assert.deepStrictEqual(S.victims([], 10, ''), []);
console.log('nr-store: ok');
