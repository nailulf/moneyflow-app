import { createServerComponentClient } from '@/lib/supabase'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { dueDates } from '@/lib/recurring-schedule'

export interface ProcessingResult {
  success: boolean
  processedCount: number
  processedTransactions: Array<{
    originalId: string
    newTransactionId: string
    nextDate: string
  }>
  errors: Array<{
    transactionId: string
    error: string
  }>
}

export function buildGeneratedTransaction(
  template: {
    user_id: string; account_id: string | null; to_account_id?: string | null
    type: 'INCOME' | 'EXPENSE' | 'TRANSFER'; amount: number; description: string
    category_id: string | null; merchant: string | null; notes: string | null
    tags: string[] | null; currency?: string | null
  },
  todayISO: string // YYYY-MM-DD
) {
  return {
    user_id: template.user_id,
    account_id: template.account_id,
    to_account_id: template.to_account_id ?? null, // FIX: was dropped
    date: todayISO,
    description: template.description,
    amount: template.amount,
    type: template.type,
    category_id: template.category_id,
    merchant: template.merchant,
    notes: template.notes,
    tags: template.tags,
    currency: template.currency ?? 'IDR', // FIX: was dropped
    is_recurring: false,
  }
}

/**
 * Create every recurring transaction that is due, including recent missed runs.
 *
 * Safe to run concurrently: a run first claims the template by moving
 * `last_processed_date` from the value it read (compare-and-swap), and only the run
 * that wins inserts. Doing it in this order means a crash in between skips a
 * transaction rather than charging it twice.
 */
export async function processRecurringTransactions(): Promise<ProcessingResult> {
  const supabase = createServerComponentClient()
  const today = new Date().toISOString().slice(0, 10)

  const { data: templates, error: fetchError } = await fetchAllRows((from, to) => supabase
    .from('transactions')
    .select('*')
    .eq('is_recurring', true)
    .order('id')
    .range(from, to))
  if (fetchError) {
    throw new Error(`Failed to fetch recurring transactions: ${fetchError.message}`)
  }

  const processedTransactions: ProcessingResult['processedTransactions'] = []
  const errors: ProcessingResult['errors'] = []

  for (const template of templates) {
    try {
      const dates = dueDates(template, today)
      if (dates.length === 0) continue
      const processedUpTo = dates[dates.length - 1]

      const claim = supabase
        .from('transactions')
        .update({ last_processed_date: processedUpTo })
        .eq('id', template.id)
        .eq('is_recurring', true)
      const { data: claimed, error: claimError } = await (template.last_processed_date
        ? claim.eq('last_processed_date', template.last_processed_date)
        : claim.is('last_processed_date', null)
      ).select('id')
      if (claimError) throw new Error(claimError.message)
      if (!claimed || claimed.length === 0) continue // another run has it

      // One insert statement: either every due date is created or none is.
      const { data: created, error: insertError } = await supabase
        .from('transactions')
        .insert(dates.map((date) => buildGeneratedTransaction(template, date)))
        .select('id, date')

      if (insertError) {
        const { error: releaseError } = await supabase
          .from('transactions')
          .update({ last_processed_date: template.last_processed_date })
          .eq('id', template.id)
          .eq('last_processed_date', processedUpTo)
        if (releaseError) {
          console.error(`[CRITICAL] Recurring ${template.id} was skipped for ${dates.join(', ')}. Manual entry needed.`, releaseError)
        }
        throw new Error(insertError.message)
      }

      for (const row of created ?? []) {
        processedTransactions.push({ originalId: template.id, newTransactionId: row.id, nextDate: row.date })
      }
    } catch (error) {
      console.error(`Error processing recurring transaction ${template.id}:`, error)
      errors.push({ transactionId: template.id, error: error instanceof Error ? error.message : 'Unknown error' })
    }
  }

  return {
    success: true,
    processedCount: processedTransactions.length,
    processedTransactions,
    errors
  }
}
