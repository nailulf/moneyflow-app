import { apiTransactionSchema } from '@/lib/validations'
import { computeAccountBalance } from '@/lib/account-balance'

const row = {
  user_id: '11111111-1111-4111-8111-111111111111',
  account_id: '22222222-2222-4222-8222-222222222222',
  date: '2026-06-13', description: 'Imported', currency: 'IDR',
}

/** Balance of a 1,000,000 account after importing one transaction. */
const balanceAfter = (amount: number, type: 'INCOME' | 'EXPENSE') =>
  computeAccountBalance({
    accountId: row.account_id,
    opening: 1_000_000,
    transactions: [apiTransactionSchema.parse({ ...row, amount, type })] as never,
  })

describe('imported transactions move the balance the right way', () => {
  it.each([-250_000, 250_000])('an expense sent as %i is subtracted', (amount) => {
    expect(balanceAfter(amount, 'EXPENSE')).toBe(750_000)
  })
  it('income is added', () => {
    expect(balanceAfter(250_000, 'INCOME')).toBe(1_250_000)
  })
})
