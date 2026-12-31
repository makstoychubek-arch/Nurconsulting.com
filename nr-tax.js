/* Налог: одна ставка на кабинет из «Настройки РНП → Расчёт», от суммы «К выводу», WB и Ozon одинаково, каждый день.
   Правило {p: процент, f: с какой даты, t: по какую}. Вне дат ставка 0. От вывода по дням: минусовой день (WB списал рекламу
   за неделю) уменьшает налог, поэтому сумма дней всегда равна проценту от вывода за период. */
(function (root) {
    'use strict';
    var ISO = /^\d{4}-\d{2}-\d{2}$/;
    function iso(v) { v = String(v || '').slice(0, 10); return ISO.test(v) ? v : ''; }
    function pct(v) { var n = Number(v); return isFinite(n) ? Math.min(60, Math.max(0, n)) : 0; }
    /** Настройки РНП → правило. Выключен или 0%: null. */
    function rule(o) { return o && o.taxOn === true && pct(o.taxPct) > 0 ? { p: pct(o.taxPct), f: iso(o.taxFrom), t: iso(o.taxTo) } : null; }
    /** Ставка на день, %. Число вместо правила: постоянная ставка. */
    function at(r, d) { if (!r) return 0; if (typeof r === 'number') return pct(r); d = iso(d); return (r.f && d < r.f) || (r.t && d > r.t) ? 0 : r.p; }
    /** Действует ли налог хоть в один день периода. */
    function any(r, a, b) { if (!r) return false; return typeof r === 'number' ? r > 0 : !(r.f && iso(b) < r.f) && !(r.t && iso(a) > r.t); }
    /** Средняя ставка периода: для расчётов, где дни уже сложены. */
    function avg(r, a, b) {
        if (!r || typeof r === 'number') return at(r); var s = 0, n = 0;
        for (var t = Date.parse(iso(a)), e = Date.parse(iso(b)); t <= e; t += 864e5, n++) s += at(r, new Date(t).toISOString());
        return n ? s / n : 0;
    }
    function today() { return new Date(Date.now() + 216e5).toISOString().slice(0, 10); }
    var api = { rule: rule, at: at, any: any, avg: avg, today: today, iso: iso };
    root.NrTax = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
