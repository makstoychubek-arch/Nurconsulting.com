// Журнал баланса Ozon раз в час (владелец, 2 декабря 2026): записываем, сколько на балансе и из чего он состоит, и считаем разницу к прошлому снимку,
// чтобы увидеть, когда и что именно списывает с баланса. Чистые функции без сети, проверяются тестом.

/** Разворачивает вложенный ответ /v1/finance/balance в плоский список «путь → число» (только числа; value у денежных полей берётся как сумма). */
export function flatten(o: unknown, prefix = '', out: Record<string, number> = {}): Record<string, number> {
    if (o == null) return out;
    if (typeof o === 'number' && Number.isFinite(o)) { out[prefix || 'value'] = o; return out; }
    if (Array.isArray(o)) {
        o.forEach((x, i) => {
            const key = x && typeof x === 'object' && !Array.isArray(x) ? String((x as Record<string, unknown>).name ?? (x as Record<string, unknown>).type ?? (x as Record<string, unknown>).code ?? i) : String(i);
            flatten(x, prefix ? prefix + '.' + key : key, out);
        });
        return out;
    }
    if (typeof o === 'object') {
        const r = o as Record<string, unknown>;
        // денежное поле Ozon: {value: 123.4, currency_code: 'RUB'}: берём число под именем самого поля
        if ('value' in r && typeof r.value === 'number' && ('currency_code' in r || Object.keys(r).length <= 2)) { out[prefix || 'value'] = r.value; return out; }
        for (const k of Object.keys(r)) {
            if (k === 'currency_code' || k === 'period') continue;
            flatten(r[k], prefix ? prefix + '.' + k : k, out);
        }
    }
    return out;
}

/** Что изменилось между двумя снимками: только ненулевые разницы (округление до копеек), по убыванию модуля. */
export function diffFlat(prev: Record<string, number> | null | undefined, cur: Record<string, number>): { key: string; prev: number; cur: number; delta: number }[] {
    const p = prev || {};
    const keys = new Set([...Object.keys(p), ...Object.keys(cur)]);
    const rows: { key: string; prev: number; cur: number; delta: number }[] = [];
    for (const k of keys) {
        const a = Number(p[k] ?? 0), b = Number(cur[k] ?? 0), d = Math.round((b - a) * 100) / 100;
        if (d !== 0) rows.push({ key: k, prev: a, cur: b, delta: d });
    }
    return rows.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
}
