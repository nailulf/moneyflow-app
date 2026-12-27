import { z } from 'zod'

export const transactionFormSchema = z.object({
  date: z.string().min(1, 'Date is required'),
  description: z.string().min(1, 'Description is required'),
  amount: z
    .number()
    .refine((v) => v !== 0, 'Amount must not be zero'),
  type: z.enum(['INCOME', 'EXPENSE', 'TRANSFER']),
  category_id: z.string().min(1, 'Category is required'),
  account_id: z.string().optional().nullable(),
  to_account_id: z.string().optional().nullable(),
  merchant: z.string().optional().nullable(),
  currency: z.string().length(3),
  notes: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().nullable(),
  is_recurring: z.boolean().optional(),
  recurring_frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional().nullable(),
  recurring_end_date: z.string().optional().nullable(),
}).refine(
  (data) => data.type !== 'TRANSFER' || (data.to_account_id && data.to_account_id !== data.account_id),
  { message: 'Transfer requires a different destination account', path: ['to_account_id'] }
)

/** Forms send '' for "nothing selected". */
const blankAsNull = <T extends z.ZodType>(schema: T) =>
  z.union([z.literal('').transform(() => null), schema]).optional().nullable()
const optionalId = blankAsNull(z.string().uuid())

const apiTransactionFields = z.object({
  user_id: z.string().uuid({ message: "Invalid user_id" }),
  date: z.string().refine(val => !isNaN(Date.parse(val)), { message: "Invalid date format" }),
  description: z.string().min(1, { message: "Description is required" }),
  // Stored amounts are magnitudes; `type` alone carries direction (see
  // lib/account-balance.ts). Parsers and the import screen use signed amounts,
  // and a stored negative EXPENSE would ADD to the balance.
  amount: z.number().refine((n) => Math.abs(n) < 1e15, { message: 'Amount is too large' }).transform(Math.abs),
  type: z.enum(['INCOME', 'EXPENSE', 'TRANSFER']),
  category_id: optionalId,
  account_id: optionalId,
  to_account_id: optionalId,
  merchant: z.string().optional().nullable(),
  currency: z.string().length(3).optional().default('IDR'),
  notes: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().nullable(),
  is_recurring: z.boolean().optional(),
  is_balance_adjustment: z.boolean().optional(),
  recurring_frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional().nullable(),
  recurring_end_date: blankAsNull(z.string().refine(val => !isNaN(Date.parse(val)), { message: "Invalid date format" }))
})

/** A transfer needs a destination, and it can't be the source. */
export const isValidTransfer = (d: { type: string; account_id?: string | null; to_account_id?: string | null }) =>
  d.type !== 'TRANSFER' || (!!d.to_account_id && d.to_account_id !== d.account_id)

const TRANSFER_ERROR = {
  message: 'TRANSFER requires a destination account different from the source',
  path: ['to_account_id'],
}

export const apiTransactionSchema = apiTransactionFields.refine(isValidTransfer, TRANSFER_ERROR)

/** One transaction entered by hand: as above, but it must have an amount. */
export const newTransactionSchema = apiTransactionFields
  .omit({ is_balance_adjustment: true })
  .refine((d) => d.amount > 0, { message: 'Amount must not be zero', path: ['amount'] })
  .refine(isValidTransfer, TRANSFER_ERROR)

/** Partial edit. `currency` is redeclared without its default, which would reset it to IDR. */
export const transactionUpdateSchema = apiTransactionFields
  .omit({ user_id: true, is_balance_adjustment: true, currency: true })
  .partial()
  .extend({ currency: z.string().length(3).optional() })
  .refine((d) => d.amount === undefined || d.amount > 0, { message: 'Amount must not be zero', path: ['amount'] })

export const issueMessages = (error: z.ZodError): string[] =>
  error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)

export const reviewTransactionSchema = z.object({
  date: z.string().min(1, 'Date is required').refine((val) => !isNaN(Date.parse(val)), 'Invalid date format'),
  description: z.string().min(1, 'Description is required'),
  amount: z.number(),
  type: z.enum(['INCOME', 'EXPENSE', 'TRANSFER']),
  category_id: z.string().min(1, 'Category is required'),
  merchant: z.string().optional().nullable(), // Allow null/undefined but validation will check string if present
  currency: z.string().length(3, 'Currency code must be 3 characters'),
})

// Export as transactionSchema for backward compatibility
export const transactionSchema = transactionFormSchema

export type TransactionFormData = z.infer<typeof transactionFormSchema>
export type ReviewTransactionData = z.infer<typeof reviewTransactionSchema>
