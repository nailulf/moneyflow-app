/**
 * Convert transaction amounts into `base` using a `{ CURRENCY: rate }` map, so they
 * can be added together. Rows whose rate has not loaded keep their own currency.
 */
export function convertTransactionsToBase<T extends { amount: number; currency?: string | null }>(
  transactions: T[],
  rates: Record<string, number> | undefined,
  base: string
): T[] {
  return transactions.map((t) => {
    const currency = (t.currency ?? base).toUpperCase()
    const rate = currency === base ? undefined : rates?.[currency]
    return rate === undefined ? t : { ...t, amount: t.amount * rate, currency: base }
  })
}
