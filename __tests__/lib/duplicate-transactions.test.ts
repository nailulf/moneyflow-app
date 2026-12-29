import { dateRange, matchDuplicates } from '@/lib/duplicate-transactions'

const coffee = { date: '2026-03-01', amount: 25000, merchant: 'Kopi Kenangan' }

it('matches regardless of sign, time of day, case and punctuation', () => {
  expect(matchDuplicates([{ id: 'a', ...coffee }], [
    { date: '2026-03-01T00:00:00.000Z', amount: -25000, merchant: 'KOPI  kenangan.' },
  ])).toEqual(['a'])
})

it('only treats as many rows as are already recorded as duplicates', () => {
  expect(matchDuplicates([{ id: 'a', ...coffee }], [coffee, coffee])).toEqual(['a', null])
})

it('does not match across accounts, days or amounts', () => {
  const existing = [{ id: 'a', ...coffee, account_id: 'x' }]
  expect(matchDuplicates(existing, [
    { ...coffee, account_id: 'y' },
    { ...coffee, account_id: 'x', date: '2026-03-02' },
    { ...coffee, account_id: 'x', amount: 25001 },
  ])).toEqual([null, null, null])
})

it('spans the first to last day', () => {
  expect(dateRange([{ date: '2026-03-05' }, { date: '2026-02-01' }])).toEqual({ min: '2026-02-01', max: '2026-03-05' })
  expect(dateRange([])).toBeNull()
})
