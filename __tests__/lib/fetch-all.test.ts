import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { computeAccountBalance } from '@/lib/account-balance'

/** PostgREST stand-in: never returns more than 1000 rows, whatever is asked for. */
const table = (rows: number[]) => async (from: number, to: number) => ({
  data: rows.slice(from, Math.min(to + 1, from + 1000)),
  error: null,
})

describe('fetchAllRows', () => {
  it.each([0, 1, 499, 500, 501, 1000, 1200])('returns each of %i rows exactly once', async (n) => {
    const rows = Array.from({ length: n }, (_, i) => i)
    expect((await fetchAllRows(table(rows))).data).toEqual(rows)
  })

  it('returns no partial data when a later page fails', async () => {
    const error = { message: 'boom' }
    const r = await fetchAllRows(async (from) =>
      from === 0 ? { data: Array(500).fill(1), error: null } : { data: null, error },
    )
    expect(r).toEqual({ data: null, error })
  })
})

it('gives the right balance for an account with more than 1000 transactions', async () => {
  const txns = Array.from({ length: 1200 }, (_, i) => ({
    id: i, amount: 1000, type: 'EXPENSE' as const, date: '2026-01-01', account_id: 'A', to_account_id: null, currency: 'IDR',
  }))
  const { data } = await fetchAllRows(async (from, to) => ({
    data: txns.slice(from, Math.min(to + 1, from + 1000)),
    error: null,
  }))
  expect(computeAccountBalance({ accountId: 'A', opening: 0, transactions: data! })).toBe(-1_200_000)
})
