import type { SupabaseClient } from '@supabase/supabase-js'
import { syncSnapshotWithPlan } from '@/lib/budget-snapshot-sync'

function fakeAdmin(failOn?: string) {
  const calls: Array<{ table: string; op: string; args: unknown[] }> = []
  const from = (table: string) => {
    let failed = false
    const q: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown) => ok({ error: failed ? { message: 'denied' } : null }),
    }
    for (const op of ['update', 'upsert', 'delete', 'eq', 'not']) {
      q[op] = (...args: unknown[]) => {
        calls.push({ table, op, args })
        if (`${table}.${op}` === failOn) failed = true
        return q
      }
    }
    return q
  }
  return { client: { from } as unknown as SupabaseClient, calls }
}

const PLAN = {
  total_amount: 3_000_000,
  currency: 'IDR',
  budget_plan_categories: [{ category_id: 'rent', allocated_amount: 3_000_000 }],
}

describe('syncSnapshotWithPlan', () => {
  it('copies the edited total and categories, and removes dropped categories', async () => {
    const { client, calls } = fakeAdmin()
    await syncSnapshotWithPlan(client, 'snap', PLAN)

    expect(calls).toContainEqual({
      table: 'budget_snapshots', op: 'update', args: [{ total_amount: 3_000_000, currency: 'IDR' }],
    })
    expect(calls).toContainEqual({
      table: 'budget_snapshot_categories', op: 'upsert',
      args: [
        [{ snapshot_id: 'snap', category_id: 'rent', allocated_amount: 3_000_000 }],
        { onConflict: 'snapshot_id,category_id' },
      ],
    })
    expect(calls).toContainEqual({
      table: 'budget_snapshot_categories', op: 'not', args: ['category_id', 'in', '(rent)'],
    })
    // Every update/delete is scoped to this one snapshot.
    expect(calls.filter((c) => c.op === 'eq').map((c) => c.args)).toEqual([['id', 'snap'], ['snapshot_id', 'snap']])
  })

  it('clears all categories when the plan has none', async () => {
    const { client, calls } = fakeAdmin()
    await syncSnapshotWithPlan(client, 'snap', { ...PLAN, budget_plan_categories: [] })
    expect(calls.map((c) => c.op)).toEqual(['update', 'eq', 'delete', 'eq'])
  })

  it.each(['budget_snapshots.update', 'budget_snapshot_categories.upsert', 'budget_snapshot_categories.delete'])(
    'reports a failed write instead of ignoring it (%s)',
    async (op) => {
      await expect(syncSnapshotWithPlan(fakeAdmin(op).client, 'snap', PLAN)).rejects.toThrow('denied')
    },
  )
})
