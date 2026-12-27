/** Missed runs older than this are not created, so an old template can't flood the ledger. */
export const MAX_CATCH_UP_DAYS = 35

export interface RecurringTemplate {
  date: string
  recurring_frequency?: string | null
  recurring_end_date?: string | null
  last_processed_date?: string | null
  updated_at?: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000
const day = (value: string) => new Date(value).toISOString().slice(0, 10)
const shift = (date: string, days: number) => day(new Date(Date.parse(date) + days * DAY_MS).toISOString())
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS)

/** Day of month the template falls on in `date`'s month (the 31st becomes Feb 28). */
function clampedDay(anchor: string, date: string): number {
  const [year, month] = date.split('-').map(Number)
  return Math.min(Number(anchor.slice(8)), new Date(Date.UTC(year, month, 0)).getUTCDate())
}

/**
 * Dates (YYYY-MM-DD, UTC) on which a recurring transaction is due but not yet
 * created, oldest first, up to and including `today`.
 */
export function dueDates(template: RecurringTemplate, today: string): string[] {
  const anchor = day(template.date)
  const end = template.recurring_end_date ? day(template.recurring_end_date) : null
  const frequency = template.recurring_frequency || 'monthly'

  let previous = template.last_processed_date ? day(template.last_processed_date) : anchor
  const start = [
    previous,
    anchor,
    shift(today, -MAX_CATCH_UP_DAYS),
    // Editing or resuming a template applies from now on: don't fill in the time before.
    ...(template.updated_at ? [shift(day(template.updated_at), -1)] : []),
  ].sort().at(-1)!

  const due: string[] = []
  for (let date = shift(start, 1); date <= today && (!end || date <= end); date = shift(date, 1)) {
    const onDay = Number(date.slice(8)) === clampedDay(anchor, date)
    const isDue =
      frequency === 'daily' ? true
      : frequency === 'weekly' ? daysBetween(anchor, date) % 7 === 0 && daysBetween(previous, date) >= 6
      : frequency === 'monthly' ? onDay && date.slice(0, 7) !== previous.slice(0, 7)
      : frequency === 'yearly' ? onDay && date.slice(5, 7) === anchor.slice(5, 7) && date.slice(0, 4) !== previous.slice(0, 4)
      : false
    if (!isDue) continue
    due.push(date)
    previous = date
  }
  return due
}
