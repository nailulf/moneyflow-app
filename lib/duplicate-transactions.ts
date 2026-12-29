interface Comparable {
  date: string
  amount: number
  merchant?: string | null
  description?: string | null
  account_id?: string | null
}

const day = (value: string) => {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10)
}

/** Same account (when given), same day, same magnitude, same merchant (or description), ignoring case and punctuation. */
const keyOf = (t: Comparable) => {
  const text = (t.merchant || t.description || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return `${t.account_id ?? ''}|${day(t.date)}|${Math.abs(Number(t.amount)).toFixed(2)}|${text}`
}

/**
 * For each incoming transaction, the id of the existing one it repeats, or null.
 * Every existing row is matched at most once, so buying the same coffee twice in a
 * day is only a duplicate if both purchases are already recorded.
 */
export function matchDuplicates(
  existing: Array<Comparable & { id: string }>,
  incoming: Comparable[]
): Array<string | null> {
  const available = new Map<string, string[]>()
  for (const row of existing) {
    const key = keyOf(row)
    available.set(key, [...(available.get(key) ?? []), row.id])
  }
  return incoming.map((t) => available.get(keyOf(t))?.shift() ?? null)
}

/** First and last day covered by the transactions, for scoping the lookup. */
export function dateRange(transactions: Array<{ date: string }>): { min: string; max: string } | null {
  const days = transactions.map((t) => day(t.date)).filter(Boolean).sort()
  return days.length > 0 ? { min: days[0], max: days[days.length - 1] } : null
}
