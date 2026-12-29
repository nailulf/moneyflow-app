'use client'

import { useMemo } from 'react'
import { useExchangeRates } from './useExchangeRates'
import { convertTransactionsToBase } from '@/lib/transactions-in-base'

/**
 * Transactions converted into `base` for totals and rankings. Use the originals for
 * anything that shows or edits a single transaction.
 */
export function useTransactionsInBase<T extends { amount: number; currency?: string | null }>(
  transactions: T[],
  base = 'IDR'
): T[] {
  const { data: rates } = useExchangeRates(transactions.map((t) => t.currency ?? base), base)
  return useMemo(() => convertTransactionsToBase(transactions, rates, base), [transactions, rates, base])
}
