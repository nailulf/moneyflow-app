import type { SupabaseClient } from '@supabase/supabase-js'

interface References {
  account_id?: string | null
  to_account_id?: string | null
  category_id?: string | null
}

/** Whether every account and category the transactions point at belongs to the user. */
export async function ownsReferences(
  supabase: SupabaseClient,
  userId: string,
  transactions: References[]
): Promise<boolean> {
  const distinct = (ids: Array<string | null | undefined>) => [...new Set(ids.filter((id): id is string => !!id))]
  const owned = async (table: 'accounts' | 'categories', ids: string[]) => {
    if (ids.length === 0) return true
    const { count, error } = await supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .in('id', ids)
    if (error) throw new Error(`Failed to check ${table}: ${error.message}`)
    return count === ids.length
  }
  const [accounts, categories] = await Promise.all([
    owned('accounts', distinct(transactions.flatMap((t) => [t.account_id, t.to_account_id]))),
    owned('categories', distinct(transactions.map((t) => t.category_id))),
  ])
  return accounts && categories
}
