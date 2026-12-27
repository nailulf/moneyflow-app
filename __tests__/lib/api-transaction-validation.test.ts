import { apiTransactionSchema, issueMessages, newTransactionSchema, transactionUpdateSchema } from '@/lib/validations'

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const base = { user_id: id(1), date: '2026-03-01', description: 'x', amount: 100, type: 'EXPENSE', account_id: id(2) }

it.each([
  ['garbage amount', { amount: 'abc' }],
  ['zero amount', { amount: 0 }],
  ['amount the column cannot hold', { amount: 1e20 }],
  ['unknown type', { type: 'GIFT' }],
  ['bad date', { date: 'yesterday' }],
  ['transfer without destination', { type: 'TRANSFER' }],
  ['transfer to itself', { type: 'TRANSFER', to_account_id: id(2) }],
  ['unknown frequency', { recurring_frequency: 'hourly' }],
])('rejects a %s', (_name, over) => {
  expect(newTransactionSchema.safeParse({ ...base, ...over }).success).toBe(false)
})

it('stores a negative amount as a magnitude and blank ids as null', () => {
  expect(newTransactionSchema.parse({ ...base, amount: -100, category_id: '' })).toMatchObject({ amount: 100, category_id: null })
})

it('drops fields a client may not set', () => {
  const update = transactionUpdateSchema.parse({ user_id: id(9), statement_id: id(9), is_balance_adjustment: true, description: 'y' })
  expect(update).toEqual({ description: 'y' })
})

it('leaves the currency alone on a partial edit', () => {
  expect(transactionUpdateSchema.parse({ is_recurring: false })).toEqual({ is_recurring: false })
})

it('describes validation errors instead of crashing', () => {
  const r = apiTransactionSchema.safeParse({ ...base, amount: 'abc' })
  expect(issueMessages(r.error!)[0]).toMatch(/^amount: /)
})
