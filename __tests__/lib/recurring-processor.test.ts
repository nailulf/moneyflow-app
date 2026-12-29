/**
 * Unit tests for recurring-processor month-end clamping logic.
 *
 * These tests mock Date and the Supabase client so we can deterministically
 * verify that monthly/yearly recurring transactions fire on short months
 * (e.g. a 31st-of-month recurring fires on Feb 28).
 */

// Mutable mock state — tests update these before calling the processor
let mockTransactions: any[] = []
let mockInsertError: any = null
let mockReleaseError: any = null
let mockLostRace = false
let mockUpdates: Array<{ values: any; filters: any[] }> = []
let mockInsertedRows: any[] = []

jest.mock('../../lib/supabase', () => ({
  createServerComponentClient: () => ({
    from: () => {
      const state: any = { op: 'select', filters: [] }
      const run = () => {
        if (state.op === 'insert') {
          if (mockInsertError) return { data: null, error: mockInsertError }
          const rows = state.rows.map((r: any, i: number) => ({ id: `new-${i + 1}`, ...r }))
          mockInsertedRows.push(...rows)
          return { data: rows, error: null }
        }
        if (state.op === 'update') {
          mockUpdates.push({ values: state.values, filters: state.filters })
          const isRelease = mockInsertError !== null && mockUpdates.length > 1
          if (isRelease) return { data: null, error: mockReleaseError }
          return { data: mockLostRace ? [] : [{ id: 'claimed' }], error: null }
        }
        return { data: mockTransactions.slice(state.from, state.to + 1), error: null }
      }
      const q: any = {
        select: () => q,
        order: () => q,
        range: (from: number, to: number) => { state.from = from; state.to = to; return q },
        insert: (rows: any[]) => { state.op = 'insert'; state.rows = rows; return q },
        update: (values: any) => { state.op = 'update'; state.values = values; return q },
        eq: (c: string, v: any) => { state.filters.push([c, v]); return q },
        is: (c: string, v: any) => { state.filters.push([c, v]); return q },
        then: (resolve: any, reject: any) => Promise.resolve(run()).then(resolve, reject),
      }
      return q
    },
  }),
}))

import { processRecurringTransactions } from '../../lib/recurring-processor'

function makeRecurringTransaction(overrides: Record<string, any>) {
  return {
    id: 'recurring-tx-1',
    user_id: 'test-user',
    account_id: 'test-account',
    date: '2026-01-31',
    description: 'Test Recurring',
    amount: 100,
    type: 'EXPENSE',
    category_id: 'cat-1',
    merchant: null,
    notes: null,
    tags: null,
    is_recurring: true,
    recurring_frequency: 'monthly',
    recurring_end_date: null,
    last_processed_date: '2026-01-31',
    ...overrides,
  }
}

describe('Recurring Processor — month-end clamping', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockTransactions = []
    mockInsertError = null
    mockReleaseError = null
    mockLostRace = false
    mockUpdates = []
    mockInsertedRows = []
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  // ─── Monthly frequency ───────────────────────────────────────────────

  it('monthly: fires on Feb 28 for a transaction originally set on the 31st', async () => {
    // Feb 28, 2026 (non-leap year — Feb has 28 days)
    jest.setSystemTime(new Date(2026, 1, 28, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        date: '2026-01-31',
        last_processed_date: '2026-01-31',
        recurring_frequency: 'monthly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'recurring-tx-1')
    expect(processed).toBeDefined()
  })

  it('monthly: fires on Apr 30 for a transaction originally set on the 31st', async () => {
    // Apr 30, 2026 (April has 30 days)
    jest.setSystemTime(new Date(2026, 3, 30, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        date: '2026-01-31',
        last_processed_date: '2026-03-31', // Last processed in March
        recurring_frequency: 'monthly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'recurring-tx-1')
    expect(processed).toBeDefined()
  })

  it('monthly: fires on Feb 29 in a leap year for a 30th-of-month transaction', async () => {
    // Feb 29, 2028 (leap year)
    jest.setSystemTime(new Date(2028, 1, 29, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        date: '2028-01-30',
        last_processed_date: '2028-01-30',
        recurring_frequency: 'monthly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'recurring-tx-1')
    expect(processed).toBeDefined()
  })

  it('monthly: does NOT fire on Feb 27 for a 31st transaction (not last day yet)', async () => {
    // Feb 27, 2026 — not the last day of Feb
    jest.setSystemTime(new Date(2026, 1, 27, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        date: '2026-01-31',
        last_processed_date: '2026-01-31',
        recurring_frequency: 'monthly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'recurring-tx-1')
    expect(processed).toBeUndefined()
  })

  it('monthly: does NOT double-process in same month after clamped firing', async () => {
    // Feb 28, 2026 — already processed this month
    jest.setSystemTime(new Date(2026, 1, 28, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        date: '2026-01-31',
        last_processed_date: '2026-02-28', // Already processed this Feb
        recurring_frequency: 'monthly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'recurring-tx-1')
    expect(processed).toBeUndefined()
  })

  it('monthly: still fires on exact day in 31-day months', async () => {
    // Mar 31, 2026
    jest.setSystemTime(new Date(2026, 2, 31, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        date: '2026-01-31',
        last_processed_date: '2026-02-28',
        recurring_frequency: 'monthly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'recurring-tx-1')
    expect(processed).toBeDefined()
  })

  // ─── Yearly frequency ────────────────────────────────────────────────

  it('yearly: fires on Feb 28 in non-leap year for a Feb 29 transaction', async () => {
    // Feb 28, 2027 (non-leap year)
    jest.setSystemTime(new Date(2027, 1, 28, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        id: 'yearly-tx-1',
        date: '2024-02-29', // Created in a leap year
        last_processed_date: '2026-02-28',
        recurring_frequency: 'yearly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'yearly-tx-1')
    expect(processed).toBeDefined()
  })

  it('yearly: fires on Feb 29 in a leap year for a Feb 29 transaction', async () => {
    // Feb 29, 2028 (leap year)
    jest.setSystemTime(new Date(2028, 1, 29, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        id: 'yearly-tx-1',
        date: '2024-02-29',
        last_processed_date: '2027-02-28',
        recurring_frequency: 'yearly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'yearly-tx-1')
    expect(processed).toBeDefined()
  })

  it('yearly: does NOT fire in wrong month', async () => {
    // Mar 28, 2027 — wrong month for a Feb 29 yearly
    jest.setSystemTime(new Date(2027, 2, 28, 12, 0, 0))

    mockTransactions = [
      makeRecurringTransaction({
        id: 'yearly-tx-1',
        date: '2024-02-29',
        last_processed_date: '2027-02-28',
        recurring_frequency: 'yearly',
      }),
    ]

    const result = await processRecurringTransactions()
    const processed = result.processedTransactions.find(t => t.originalId === 'yearly-tx-1')
    expect(processed).toBeUndefined()
  })

  // ─── Concurrency, catch-up and failure ───────────────────────────────

  const monthEnd = () => {
    jest.setSystemTime(new Date(2026, 1, 28, 12, 0, 0))
    mockTransactions = [makeRecurringTransaction({ last_processed_date: '2026-01-31' })]
  }

  it('claims the template only from the state it read, before inserting', async () => {
    monthEnd()
    await processRecurringTransactions()
    expect(mockUpdates).toHaveLength(1)
    expect(mockUpdates[0].values).toEqual({ last_processed_date: '2026-02-28' })
    expect(mockUpdates[0].filters).toContainEqual(['last_processed_date', '2026-01-31'])
    expect(mockInsertedRows).toHaveLength(1)
  })

  it('creates nothing when another run already claimed the template', async () => {
    monthEnd()
    mockLostRace = true
    const result = await processRecurringTransactions()
    expect(mockInsertedRows).toHaveLength(0)
    expect(result.processedTransactions).toHaveLength(0)
    expect(result.errors).toHaveLength(0)
  })

  it('creates missed runs, each on the date it was due', async () => {
    jest.setSystemTime(new Date(Date.UTC(2026, 2, 5, 2)))
    mockTransactions = [makeRecurringTransaction({
      date: '2026-01-10', recurring_frequency: 'daily', last_processed_date: '2026-03-02T00:00:00+00:00',
    })]
    await processRecurringTransactions()
    expect(mockInsertedRows.map((r) => r.date)).toEqual(['2026-03-03', '2026-03-04', '2026-03-05'])
  })

  it('processes templates beyond the first page', async () => {
    monthEnd()
    mockTransactions = Array.from({ length: 1201 }, (_, i) => makeRecurringTransaction({ id: `t${i}` }))
    const result = await processRecurringTransactions()
    expect(new Set(result.processedTransactions.map((p) => p.originalId)).size).toBe(1201)
  })

  it('releases the claim when the insert fails, so the next run retries', async () => {
    monthEnd()
    mockInsertError = { message: 'insert failed' }
    const result = await processRecurringTransactions()
    expect(mockUpdates[1].values).toEqual({ last_processed_date: '2026-01-31' })
    expect(result.processedTransactions).toHaveLength(0)
    expect(result.errors).toEqual([{ transactionId: 'recurring-tx-1', error: 'insert failed' }])
  })

  it('logs a critical error if the claim cannot be released', async () => {
    monthEnd()
    mockInsertError = { message: 'insert failed' }
    mockReleaseError = { message: 'release failed' }
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    await processRecurringTransactions()
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('[CRITICAL]'), expect.any(Object))
    spy.mockRestore()
  })
})
