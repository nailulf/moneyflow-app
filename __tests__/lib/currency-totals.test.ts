import { convertTransactionsToBase } from '@/lib/transactions-in-base'
import { withInvestmentFx } from '@/lib/investment-fx'
import { summarize } from '@/lib/transaction-filters'

jest.mock('@/lib/exchange-rate', () => ({ getExchangeRate: async () => 16000 }))

it('totals a USD expense in rupiah', () => {
  const txns = [
    { type: 'EXPENSE', amount: 100, currency: 'USD' },
    { type: 'EXPENSE', amount: 50000, currency: 'IDR' },
  ] as never[]
  expect(summarize(convertTransactionsToBase(txns, { USD: 16000 }, 'IDR')).expense).toBe(1_650_000)
})

it('leaves amounts alone until rates have loaded', () => {
  const txns = [{ amount: 100, currency: 'USD' }]
  expect(convertTransactionsToBase(txns, undefined, 'IDR')).toEqual(txns)
})

it('converts foreign holdings and sale cash inside an investment account', async () => {
  const tables: Record<string, unknown[]> = {
    portfolio_holdings: [
      { account_id: 'inv', currency: 'USD', current_value: 200 },
      { account_id: 'inv', currency: 'IDR', current_value: 1000 },
    ],
    investment_transactions: [{ account_id: 'inv', currency: 'USD', total_amount: 10 }],
  }
  const supabase = {
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'in', 'eq', 'order']) q[m] = () => q
      q.range = async (from: number) => ({ data: from === 0 ? tables[table] : [], error: null })
      return q
    },
  }
  const [inv, bank] = await withInvestmentFx(supabase as never, [
    { id: 'inv', type: 'INVESTMENT', currency: 'IDR', balance: 1210 }, // what the DB trigger stores
    { id: 'bank', type: 'BANK', currency: 'IDR', balance: 5 },
  ])
  expect(inv.balance).toBe(1000 + 210 * 16000)
  expect(bank.balance).toBe(5)
})
