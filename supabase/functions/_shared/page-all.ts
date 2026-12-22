// База отдаёт не больше 1000 строк за запрос, какой бы limit или range ни стоял в коде.
// Читаем до конца страницами. make() возвращает новый запрос, cols это уникальный порядок строк.
// Ответ того же вида, что у обычного запроса: { data, error }; ошибка любой страницы это ошибка всего чтения.
// deno-lint-ignore-file no-explicit-any
export const PAGE_ROWS = 1000;

export async function pageAll<T = any>(make: () => any, cols: string[] = ['id'], width = 4, maxPages = 200): Promise<{ data: T[] | null; error: any }> {
    const out: T[] = [];
    const page = async (i: number) => {
        let q = make();
        for (const c of cols) q = q.order(c, { ascending: true });
        try { return await q.range(i * PAGE_ROWS, i * PAGE_ROWS + PAGE_ROWS - 1); } catch (error) { return { data: null, error }; }
    };
    for (let from = 0, n = 1; from < maxPages; from += n, n = width) {
        for (const r of await Promise.all(Array.from({ length: n }, (_, k) => page(from + k)))) {
            if (r.error) return { data: null, error: r.error };
            const rows = (r.data || []) as T[];
            for (const row of rows) out.push(row);
            if (rows.length < PAGE_ROWS) return { data: out, error: null };
        }
    }
    return { data: null, error: new Error('слишком много строк: ' + out.length) };
}
