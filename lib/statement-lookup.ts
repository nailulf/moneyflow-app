import type { SupabaseClient } from '@supabase/supabase-js'

// An import in progress has a statement row but no transactions yet; leave it alone.
const ABANDONED_AFTER_MS = 10 * 60 * 1000

/**
 * Id of the statement already imported from this file, or null.
 *
 * A failed import can leave a statement with no transactions behind, which would
 * block every retry as a "duplicate". Such leftovers are removed here.
 */
export async function findImportedStatement(
  supabase: SupabaseClient,
  userId: string,
  checksum: string
): Promise<string | null> {
  const { data: statement, error } = await supabase
    .from('statements')
    .select('id, created_at')
    .eq('user_id', userId)
    .eq('file_checksum', checksum)
    .maybeSingle()
  if (error) console.error('Error checking statement checksum:', error)
  if (!statement) return null

  if (Date.now() - new Date(statement.created_at).getTime() < ABANDONED_AFTER_MS) return statement.id

  const { count, error: countError } = await supabase
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('statement_id', statement.id)
  if (countError || count !== 0) return statement.id

  const { error: deleteError } = await supabase.from('statements').delete().eq('id', statement.id)
  return deleteError ? statement.id : null
}
