import { z } from 'zod'
import { calculateInvoiceTotalsPaise, calculateLineTotalPaise } from './utils'

export const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isValidCalendarDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  )
}

const uuidField = (label: string) =>
  z.string().trim().regex(PG_UUID_PATTERN, `Please select a valid ${label}.`)

const optionalNullableUuidField = (label: string) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined || val === '') return null
      if (typeof val === 'string') return val.trim() || null
      return val
    },
    z
      .string()
      .regex(PG_UUID_PATTERN, `Please select a valid ${label}.`)
      .nullable()
  )

const optionalNullableIsoDate = (label: string) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined || val === '') return null
      if (typeof val === 'string') return val.trim() || null
      return val
    },
    z
      .string()
      .refine(isValidCalendarDate, `Enter a valid ${label} (YYYY-MM-DD).`)
      .nullable()
  )

const optionalNullableText = (maxLen: number, label: string) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined || val === '') return null
      if (typeof val === 'string') return val.trim() || null
      return val
    },
    z
      .string()
      .max(maxLen, `${label} cannot exceed ${maxLen} characters.`)
      .nullable()
  )

const nonNegativeAmountField = (label: string) =>
  z.preprocess(
    (val) => {
      if (val === '' || val === null || val === undefined) return 0
      if (typeof val === 'number') return val
      if (typeof val === 'string') return Number(val.trim())
      return NaN
    },
    z
      .number({ message: `${label} must be a valid amount.` })
      .refine((n) => Number.isFinite(n) && n >= 0, {
        message: `${label} cannot be negative.`,
      })
      .refine((n) => n <= 99_999_999.99, {
        message: `${label} exceeds the maximum allowed amount.`,
      })
  )

const positiveAmountField = (label: string) =>
  z.preprocess(
    (val) => {
      if (typeof val === 'number') return val
      if (typeof val === 'string' && val.trim() !== '') return Number(val.trim())
      return NaN
    },
    z
      .number({ message: `${label} must be a valid amount.` })
      .refine((n) => Number.isFinite(n) && n > 0, {
        message: `${label} must be greater than zero.`,
      })
      .refine((n) => n <= 99_999_999.99, {
        message: `${label} exceeds the maximum allowed amount.`,
      })
  )

const positiveQuantityField = z.preprocess(
  (val) => {
    if (typeof val === 'number') return val
    if (typeof val === 'string' && val.trim() !== '') return Number(val.trim())
    return NaN
  },
  z
    .number({ message: 'Quantity must be a valid number.' })
    .refine((n) => Number.isFinite(n) && n > 0 && n <= 100_000, {
      message: 'Quantity must be greater than 0 and at most 100,000.',
    })
)

// ─── Invoice Creation Schemas ─────────────────────────────────────────────────

export const createInvoiceItemSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(2, 'Item description must be at least 2 characters.')
      .max(300, 'Item description cannot exceed 300 characters.'),
    category: z
      .string()
      .trim()
      .min(2, 'Category is required.')
      .max(60, 'Category cannot exceed 60 characters.'),
    quantity: positiveQuantityField,
    unit_price: nonNegativeAmountField('Unit price'),
    discount: nonNegativeAmountField('Line discount').optional().default(0),
  })
  .superRefine((item, ctx) => {
    const calc = calculateLineTotalPaise(
      item.quantity,
      item.unit_price,
      item.discount
    )
    if (calc.discountPaise > calc.grossPaise) {
      ctx.addIssue({
        code: 'custom',
        path: ['discount'],
        message: 'Line discount cannot exceed gross line amount.',
      })
    }
  })

export const createInvoiceSchema = z
  .object({
    patient_id: uuidField('patient'),
    encounter_id: optionalNullableUuidField('encounter')
      .optional()
      .default(null),
    items: z
      .array(createInvoiceItemSchema)
      .min(1, 'An invoice must contain at least one line item.')
      .max(50, 'An invoice cannot exceed 50 line items.'),
    discount: nonNegativeAmountField('Invoice discount').optional().default(0),
    tax: nonNegativeAmountField('Tax').optional().default(0),
    due_date: optionalNullableIsoDate('due date').optional().default(null),
    notes: optionalNullableText(1000, 'Notes').optional().default(null),
    issue_immediately: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    const totals = calculateInvoiceTotalsPaise(
      data.items,
      data.discount,
      data.tax
    )
    if (totals.discountPaise > totals.subtotalPaise) {
      ctx.addIssue({
        code: 'custom',
        path: ['discount'],
        message: 'Invoice discount cannot exceed the subtotal.',
      })
    }
    if (totals.totalPaise < 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['discount'],
        message: 'Invoice total cannot be negative.',
      })
    }
  })

export const generateDispensingInvoiceSchema = z.object({
  source_reference: z
    .string()
    .trim()
    .min(5, 'Valid dispensing source reference is required.')
    .max(120, 'Invalid source reference.'),
  discount: nonNegativeAmountField('Discount').optional().default(0),
  tax: nonNegativeAmountField('Tax').optional().default(0),
  due_date: optionalNullableIsoDate('due date').optional().default(null),
  notes: optionalNullableText(1000, 'Notes').optional().default(null),
})

// ─── Payment Recording Schema ─────────────────────────────────────────────────

export const paymentMethodSchema = z.enum([
  'CASH',
  'CARD',
  'INSURANCE',
  'BANK_TRANSFER',
  'UPI',
])

export const recordPaymentSchema = z.object({
  invoice_id: uuidField('invoice'),
  amount: positiveAmountField('Payment amount'),
  payment_method: paymentMethodSchema,
  reference_number: optionalNullableText(120, 'Transaction reference')
    .optional()
    .default(null),
  notes: optionalNullableText(500, 'Notes').optional().default(null),
  idempotency_key: z
    .string()
    .trim()
    .min(6, 'A valid payment idempotency key is required.')
    .max(120, 'Invalid idempotency key.'),
})
