import { dueDates, MAX_CATCH_UP_DAYS } from '@/lib/recurring-schedule'

const t = (over: object) => ({ date: '2026-01-26', recurring_frequency: 'monthly', ...over })

it('is due on the day itself, and not before', () => {
  expect(dueDates(t({ last_processed_date: '2026-02-26' }), '2026-03-25')).toEqual([])
  expect(dueDates(t({ last_processed_date: '2026-02-26' }), '2026-03-26')).toEqual(['2026-03-26'])
})

it('catches up a monthly bill whose day was missed', () => {
  expect(dueDates(t({ last_processed_date: '2026-02-26' }), '2026-03-29')).toEqual(['2026-03-26'])
})

it('catches up a missed weekly run on its own weekday', () => {
  expect(dueDates(t({ recurring_frequency: 'weekly', last_processed_date: '2026-02-02' }), '2026-02-11')).toEqual(['2026-02-09'])
})

it('is not due on the day it was created', () => {
  expect(dueDates(t({ recurring_frequency: 'daily' }), '2026-01-26')).toEqual([])
})

it('stops at the end date but still fills runs missed before it', () => {
  expect(dueDates(
    t({ recurring_frequency: 'daily', last_processed_date: '2026-02-01', recurring_end_date: '2026-02-03' }), '2026-02-10',
  )).toEqual(['2026-02-02', '2026-02-03'])
})

it('does not flood the ledger after a long outage', () => {
  const dates = dueDates(t({ recurring_frequency: 'daily', last_processed_date: '2026-01-26' }), '2026-12-01')
  expect(dates).toHaveLength(MAX_CATCH_UP_DAYS)
  expect(dates.at(-1)).toBe('2026-12-01')
})

it('does not fill in the time before a template was edited or resumed', () => {
  const template = t({ recurring_frequency: 'daily', last_processed_date: '2026-02-01', updated_at: '2026-02-20T09:00:00Z' })
  expect(dueDates(template, '2026-02-21')).toEqual(['2026-02-20', '2026-02-21'])
})
