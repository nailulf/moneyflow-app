/**
 * PostgREST silently truncates any un-ranged select at the project's "max rows"
 * setting (1000 by default). Summing such a result gives a wrong balance with no
 * error, so every query whose rows are aggregated must be read in pages.
 */

// Kept below the default 1000-row cap: a server that returns fewer rows than
// requested would otherwise be mistaken for the last page.
export const FETCH_ALL_PAGE_SIZE = 500

interface PageResult<T, E> {
  data: T[] | null
  error: E | null
}

/**
 * Read every row of a query, page by page.
 *
 * `page` must build a FRESH query per call, apply `.range(from, to)`, and use an
 * order that ends in a unique column (e.g. `.order('id')`). Without a total order
 * rows can repeat or go missing between pages.
 *
 * On error `data` is null, never a partial result.
 */
export async function fetchAllRows<T, E>(
  page: (from: number, to: number) => PromiseLike<PageResult<T, E>>
): Promise<{ data: T[]; error: null } | { data: null; error: E }> {
  const rows: T[] = []
  for (let from = 0; ; from += FETCH_ALL_PAGE_SIZE) {
    const { data, error } = await page(from, from + FETCH_ALL_PAGE_SIZE - 1)
    if (error) return { data: null, error }
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < FETCH_ALL_PAGE_SIZE) return { data: rows, error: null }
  }
}
