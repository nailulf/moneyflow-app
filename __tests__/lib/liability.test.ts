import { isLiabilityBalance, statedBalance } from '@/lib/liability'
import { calculateNetWorth, categorizeAccounts } from '@/lib/net-worth-utils'
import { splitAccounts } from '@/lib/home-utils'
import { computeAccountBalance } from '@/lib/account-balance'
import { sanitizeAccountPayload } from '@/lib/account-payload'

const acc = (type: string, balance: number) => ({ id: type, name: type, type, currency: 'IDR', balance }) as never

it('reads a typed debt as money owed', () => {
  expect(statedBalance('MORTGAGE', 500)).toBe(-500)
  expect(statedBalance('CREDIT_CARD', -500)).toBe(-500)
  expect(statedBalance('BANK', 500)).toBe(500)
  expect(sanitizeAccountPayload({ name: 'KPR', type: 'MORTGAGE', balance: 500 })).toMatchObject({ data: { balance: -500 } })
})

it('paying a mortgage reduces the debt and leaves net worth unchanged', () => {
  const pay = [{ type: 'TRANSFER' as const, amount: 5, date: '2026-01-01', account_id: 'BANK', to_account_id: 'MORTGAGE', currency: 'IDR' }]
  const bank = computeAccountBalance({ accountId: 'BANK', opening: 100, transactions: pay })
  const mortgage = computeAccountBalance({ accountId: 'MORTGAGE', opening: statedBalance('MORTGAGE', 500), transactions: pay })
  expect([bank, mortgage]).toEqual([95, -495])
  expect(calculateNetWorth([acc('BANK', bank), acc('MORTGAGE', mortgage)])).toBe(-400)
})

it('counts an overpaid card as an asset everywhere', () => {
  const accounts = [acc('BANK', 100), acc('CREDIT_CARD', 20)]
  expect(calculateNetWorth(accounts)).toBe(120)
  expect(splitAccounts(accounts)).toMatchObject({ assetsTotal: 120, liabilitiesTotal: 0 })
  expect(categorizeAccounts(accounts).map((c) => c.total)).toEqual(expect.arrayContaining([20]))
})

it('keeps a settled card among liabilities', () => {
  expect(isLiabilityBalance('CREDIT_CARD', 0)).toBe(true)
  expect(isLiabilityBalance('BANK', 0)).toBe(false)
  expect(isLiabilityBalance('BANK', -1)).toBe(true)
})
