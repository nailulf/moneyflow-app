import type { SupabaseClient } from '@supabase/supabase-js'

export interface SnapshotPlan {
  total_amount: number
  currency: string
  budget_plan_categories?: Array<{ category_id: string; allocated_amount: number }> | null
}

/**
 * Mirror a budget plan onto the CURRENT period's snapshot.
 *
 * Snapshots are immutable to users (RLS grants only SELECT + INSERT), so `admin`
 * must be a service-role client; with a user client these writes silently affect
 * zero rows. The caller must have verified that the snapshot and the plan belong
 * to the authenticated user, and must never pass a past period's snapshot.
 */
export async function syncSnapshotWithPlan(
  admin: SupabaseClient,
  snapshotId: string,
  plan: SnapshotPlan
): Promise<void> {
  const check = (step: string, error: { message: string } | null) => {
    if (error) throw new Error(`Snapshot sync failed (${step}): ${error.message}`)
  }

  const { error: totalError } = await admin
    .from('budget_snapshots')
    .update({ total_amount: plan.total_amount, currency: plan.currency })
    .eq('id', snapshotId)
  check('total', totalError)

  const categories = plan.budget_plan_categories ?? []
  if (categories.length > 0) {
    const { error } = await admin.from('budget_snapshot_categories').upsert(
      categories.map((c) => ({
        snapshot_id: snapshotId,
        category_id: c.category_id,
        allocated_amount: c.allocated_amount,
      })),
      { onConflict: 'snapshot_id,category_id' }
    )
    check('categories', error)
  }

  // Drop categories that are no longer in the plan.
  let removal = admin.from('budget_snapshot_categories').delete().eq('snapshot_id', snapshotId)
  if (categories.length > 0) {
    removal = removal.not('category_id', 'in', `(${categories.map((c) => c.category_id).join(',')})`)
  }
  const { error: removeError } = await removal
  check('removed categories', removeError)
}
