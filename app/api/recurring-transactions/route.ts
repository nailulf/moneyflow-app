import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { processRecurringTransactions } from '@/lib/recurring-processor'
import { checkCronAuth } from '@/lib/cron-auth'
import { dueDates } from '@/lib/recurring-schedule'

// This endpoint processes recurring transactions and generates new ones
// It should be called by a cron job (GitHub Actions) on a daily basis
export async function POST(request: NextRequest) {
  try {
    // Verify the request is from an authorized source (cron job) — constant-time
    const authError = checkCronAuth(request)
    if (authError) return authError

    // Check if we're in build time
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('Supabase environment variables not configured')
      return NextResponse.json({
        error: 'Database configuration error',
        details: 'Supabase environment variables not configured'
      }, { status: 500 })
    }

    console.log('Processing recurring transactions...')
    const result = await processRecurringTransactions()
    console.log(`Processed ${result.processedCount} recurring transactions`)

    return NextResponse.json({
      ...result,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    console.error('API Error:', error)
    // Do not leak stack traces or internal error messages to the client
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// GET endpoint for manual testing and status checking.
// Requires an authenticated user — only returns their own recurring transactions.
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const test = searchParams.get('test')

    if (test === 'true') {
      const supabase = await createClient()
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }

      const now = new Date()
      now.setHours(12, 0, 0, 0)

      const { data: recurringTransactions, error } = await supabase
        .from('transactions')
        .select('id, description, date, amount, type, last_processed_date, recurring_frequency, recurring_end_date, updated_at')
        .eq('user_id', user.id)
        .eq('is_recurring', true)
      
      if (error) {
        return NextResponse.json({ error: 'Failed to fetch recurring transactions' }, { status: 500 })
      }

      // Filter transactions that would be processed today
      const today = new Date().toISOString().slice(0, 10)
      const todaysTransactions = (recurringTransactions ?? []).filter((t) => dueDates(t, today).length > 0)

      return NextResponse.json({
        recurringTransactions: todaysTransactions,
        currentDay: now.getDate(),
        currentMonth: now.getMonth() + 1,
        currentYear: now.getFullYear(),
        timestamp: new Date().toISOString()
      })
    }

    return NextResponse.json({ 
      message: 'Recurring transactions processor',
      usage: 'POST to process recurring transactions, GET with ?test=true to see pending transactions'
    })
  } catch (error) {
    console.error('API Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
