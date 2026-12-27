import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { getExchangeRate } from '@/lib/exchange-rate'

/**
 * An INVESTMENT account's stored balance is a DB-trigger sum of its holdings and
 * uninvested sale cash that ignores their currencies: a USD 200 holding adds 200
 * to an IDR account. Returns the accounts with those foreign parts converted at
 * the current rate; other accounts pass through unchanged.
 */
export async function withInvestmentFx<
  A extends { id: string; type: string; balance: number; currency: string | null }
>(supabase: SupabaseClient<Database>, accounts: A[]): Promise<A[]> {
  const ids = accounts.filter((a) => a.type === 'INVESTMENT').map((a) => a.id)
  if (ids.length === 0) return accounts

  const [holdings, sales] = await Promise.all([
    fetchAllRows((from, to) => supabase
      .from('portfolio_holdings')
      .select('account_id, currency, current_value')
      .in('account_id', ids)
      .order('id')
      .range(from, to)),
    fetchAllRows((from, to) => supabase
      .from('investment_transactions')
      .select('account_id, currency, total_amount')
      .in('account_id', ids)
      .eq('type', 'SELL')
      .eq('proceeds_to_cash', true)
      .order('id')
      .range(from, to)),
  ])
  const error = holdings.error ?? sales.error
  if (error) throw new Error(`Failed to load investment positions: ${error.message}`)

  const parts = [
    ...(holdings.data ?? []).map((h) => ({ accountId: h.account_id, currency: h.currency, amount: Number(h.current_value) })),
    ...(sales.data ?? []).map((s) => ({ accountId: s.account_id, currency: s.currency, amount: Number(s.total_amount) })),
  ]

  return Promise.all(accounts.map(async (account) => {
    const target = account.currency || 'IDR'
    const foreign = parts.filter((p) => p.accountId === account.id && p.currency !== target)
    if (foreign.length === 0) return account
    let balance = Number(account.balance)
    for (const p of foreign) balance += p.amount * ((await getExchangeRate(p.currency, target)) - 1)
    return { ...account, balance }
  }))
}
