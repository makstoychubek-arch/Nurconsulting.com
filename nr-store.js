/* Память браузера не переполняется: если для нового кэша нет места, убираем самые давние снимки и пишем ещё раз.
   Чистим только то, что сайт сам пересоздаст с сервера (список CACHE). Настройки, черновики, планы и вход не трогаем никогда.
   Подключается в <head> до остальных модулей. */
(function (root) {
    'use strict';
    var CACHE = /^(nr_fin_v1_|nr_gpl_v1_|nr_leaks_v1_|nr_oz_(?!bal_|pay_)|nr_rng_v1_|nr_rnp_(core|logi|gh|photos|meas)_v\d+_|nr_rnp_pr_|nr_promo_v1_|nr_ru_(?!snap_)|nr_rp_(?!prefs_)|nr_season_raw_|nr_stk_(oz|sz)_|nr_an_(abc|season|price)_|nr_ads_hq_v1$|nr_aq_(?!m$)|nr_supplies_list_|rnp_shell_)/;
    var SEEN = 'nr_store_seen', seen = null, timer = 0, raw = null, last = 0;

    function isCache(k) { return CACHE.test(k); }
    function full(e) { return !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014); }
    function load(st) { if (!seen) { try { seen = JSON.parse(st.getItem(SEEN) || '{}') || {}; } catch (e) { seen = {}; } } return seen; }
    /** Что убрать, чтобы освободить need знаков: сначала чужие кабинеты и давние записи, при равенстве самые большие. */
    function victims(items, need, cab) {
        var sorted = items.slice().sort(function (a, b) {
            var am = cab && a.k.indexOf(cab) >= 0 ? 1 : 0, bm = cab && b.k.indexOf(cab) >= 0 ? 1 : 0;
            return a.t - b.t || am - bm || b.n - a.n;
        });
        var out = [], got = 0;
        for (var i = 0; i < sorted.length && got < need; i++) { out.push(sorted[i].k); got += sorted[i].n; }
        return out;
    }
    function touch(st, k) {
        last = Math.max(Date.now(), last + 1); load(st)[k] = last; // строго по порядку записи
        if (timer) return;
        timer = root.setTimeout(function () {
            timer = 0; Object.keys(seen).forEach(function (x) { if (st.getItem(x) == null) delete seen[x]; });
            try { raw.call(st, SEEN, JSON.stringify(seen)); } catch (e) { /* в следующий раз */ }
        }, 3000);
    }
    function free(st, key, need) {
        var s = load(st), items = [], cab = '';
        try { cab = st.getItem('selected_cabinet_id') || ''; } catch (e) { cab = ''; }
        for (var i = 0; i < st.length; i++) { var k = st.key(i); if (k && k !== key && isCache(k)) items.push({ k: k, t: s[k] || 0, n: k.length + (st.getItem(k) || '').length }); }
        var del = victims(items, need, cab);
        del.forEach(function (x) { st.removeItem(x); delete s[x]; });
        return del.length;
    }
    function install(w) {
        var P = w.Storage && w.Storage.prototype; if (!P || raw) return;
        raw = P.setItem;
        P.setItem = function (k, v) {
            k = String(k);
            var local = false; try { local = this === w.localStorage; } catch (e) { local = false; }
            if (!local) return raw.apply(this, arguments);
            try { raw.call(this, k, v); } catch (e) {
                if (!full(e)) throw e;
                // с запасом, чтобы не чистить на каждой записи; если и этого мало, второй раз убираем всё, что можно
                var n = String(v).length;
                if (!free(this, k, Math.max(4e5, n * 2))) throw e;
                try { raw.call(this, k, v); } catch (e2) { if (!full(e2) || !free(this, k, Infinity)) throw e2; raw.call(this, k, v); }
            }
            if (isCache(k)) touch(this, k);
        };
    }
    var API = { isCache: isCache, victims: victims };
    // сборщик тоже объявляет module, поэтому в браузере включаемся по наличию document
    if (root.document) { root.NrStore = API; try { install(root); } catch (e) { /* память недоступна */ } }
    if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
