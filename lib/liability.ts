/**
 * Sign convention: a liability's balance is NEGATIVE while money is owed.
 * Payments (transfers in) then move it toward zero, spending moves it further
 * below, and an overpaid card goes positive. Net worth is a plain signed sum.
 */
const LIABILITY_TYPES = new Set(['CREDIT_CARD', 'MORTGAGE'])

export const isLiabilityType = (type: string): boolean => LIABILITY_TYPES.has(type)

/** A balance typed by a person: for a liability, "500" means 500 owed. */
export function statedBalance(type: string, amount: number): number {
  return isLiabilityType(type) && amount > 0 ? -amount : amount
}

/** Shown under liabilities: anything owed, plus a card or loan sitting at zero. */
export const isLiabilityBalance = (type: string, balance: number): boolean =>
  balance < 0 || (isLiabilityType(type) && balance === 0)
