import { z } from 'zod'
import { getTodayISTDate } from './utils'

/**
 * Matches standard 36-character PostgreSQL UUID literals (including fixed
 * development seed IDs that do not enforce RFC 4122 version/variant bits).
 */
export const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isValidCalendarDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

const uuidField = (label: string) =>
  z.string().trim().regex(PG_UUID_PATTERN, `Please select a valid ${label}.`)

const optionalNullableUuidField = (label: string) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined) return null
      if (typeof val !== 'string') return val
      const trimmed = val.trim()
      return trimmed === '' ? null : trimmed
    },
    z
      .string()
      .regex(PG_UUID_PATTERN, `Please select a valid ${label}.`)
      .nullable()
  )

const optionalNullableText = (maxLength: number, label: string) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined) return null
      if (typeof val !== 'string') return val
      const trimmed = val.trim()
      return trimmed === '' ? null : trimmed
    },
    z
      .string()
      .max(maxLength, `${label} cannot exceed ${maxLength} characters.`)
      .nullable()
  )

const optionalNullableIsoDate = (label: string) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined) return null
      if (typeof val !== 'string') return val
      const trimmed = val.trim()
      return trimmed === '' ? null : trimmed
    },
    z
      .string()
      .refine(isValidCalendarDate, `Please enter a valid ${label} (YYYY-MM-DD).`)
      .nullable()
  )

const nonNegativeMoneyField = (label: string) =>
  z.preprocess(
    (val) => {
      if (typeof val === 'number') return val
      if (typeof val === 'string' && val.trim() !== '') return Number(val.trim())
      return NaN
    },
    z
      .number({ message: `${label} must be a valid number.` })
      .refine((n) => Number.isFinite(n) && n >= 0, {
        message: `${label} cannot be negative.`,
      })
      .refine((n) => n <= 9_999_999.99, {
        message: `${label} exceeds the maximum allowed amount.`,
      })
  )

const integerField = (label: string) =>
  z.preprocess(
    (val) => {
      if (typeof val === 'number') return val
      if (typeof val === 'string' && val.trim() !== '') return Number(val.trim())
      return NaN
    },
    z
      .number({ message: `${label} must be a whole number.` })
      .refine((n) => Number.isFinite(n) && Number.isInteger(n), {
        message: `${label} must be a whole number.`,
      })
  )

// ─── Medicine Schemas ─────────────────────────────────────────────────────────

export const createMedicineSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Medicine name is required.')
    .max(200, 'Medicine name cannot exceed 200 characters.'),
  generic_name: optionalNullableText(200, 'Generic name').optional().default(null),
  brand: optionalNullableText(200, 'Brand').optional().default(null),
  category: z
    .string()
    .trim()
    .min(1, 'Category is required.')
    .max(100, 'Category cannot exceed 100 characters.'),
  form: z
    .string()
    .trim()
    .min(1, 'Dosage form is required.')
    .max(100, 'Dosage form cannot exceed 100 characters.'),
  strength: optionalNullableText(100, 'Strength').optional().default(null),
  unit: z
    .string()
    .trim()
    .min(1, 'Dispensing unit is required.')
    .max(50, 'Unit cannot exceed 50 characters.')
    .default('units'),
  requires_prescription: z.boolean().default(true),
})

export const updateMedicineSchema = createMedicineSchema.extend({
  id: uuidField('medicine'),
  is_active: z.boolean().optional(),
})

export const toggleMedicineStatusSchema = z.object({
  id: uuidField('medicine'),
  is_active: z.boolean(),
})

// ─── Inventory Batch & Stock Schemas ──────────────────────────────────────────

export const receiveStockSchema = z
  .object({
    medicine_id: uuidField('medicine'),
    batch_number: z
      .string()
      .trim()
      .min(2, 'Batch number must be at least 2 characters.')
      .max(80, 'Batch number cannot exceed 80 characters.'),
    quantity: integerField('Quantity').refine(
      (n) => n >= 1 && n <= 1_000_000,
      'Received quantity must be between 1 and 1,000,000.'
    ),
    unit_cost: nonNegativeMoneyField('Unit cost'),
    selling_price: nonNegativeMoneyField('Selling price'),
    manufacture_date: optionalNullableIsoDate('manufacture date')
      .optional()
      .default(null),
    expiry_date: z
      .string()
      .trim()
      .refine(isValidCalendarDate, 'Please enter a valid expiry date (YYYY-MM-DD).'),
    supplier_id: optionalNullableUuidField('supplier').optional().default(null),
    notes: optionalNullableText(500, 'Notes').optional().default(null),
  })
  .superRefine((data, ctx) => {
    const todayIST = getTodayISTDate()

    if (data.expiry_date < todayIST) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiry_date'],
        message: 'Cannot receive stock with an expiry date in the past (IST).',
      })
    }

    if (data.manufacture_date && data.expiry_date <= data.manufacture_date) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiry_date'],
        message: 'Expiry date must be after the manufacture date.',
      })
    }
  })

export const stockTransactionTypeSchema = z.enum([
  'IN',
  'OUT',
  'ADJUSTMENT',
  'RETURN',
  'EXPIRED',
])

export const adjustStockSchema = z
  .object({
    medicine_id: uuidField('medicine'),
    batch_id: uuidField('inventory batch'),
    transaction_type: stockTransactionTypeSchema,
    quantity: integerField('Quantity').refine(
      (n) => n !== 0 && Math.abs(n) <= 1_000_000,
      'Quantity must be a non-zero whole number up to 1,000,000.'
    ),
    notes: z
      .string()
      .trim()
      .min(3, 'Please provide a brief reason (at least 3 characters).')
      .max(500, 'Notes cannot exceed 500 characters.'),
    reference_id: optionalNullableUuidField('reference').optional().default(null),
    reference_type: optionalNullableText(100, 'Reference type')
      .optional()
      .default(null),
  })
  .superRefine((data, ctx) => {
    if (data.transaction_type !== 'ADJUSTMENT' && data.quantity < 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: `Enter a positive quantity for ${data.transaction_type} transactions.`,
      })
    }
  })

// ─── Non-Negative Stock Guard ─────────────────────────────────────────────────

export function validateNonNegativeStock(
  currentQuantity: number,
  signedDelta: number
): { valid: boolean; resultingQuantity: number } {
  const resultingQuantity = currentQuantity + signedDelta
  return {
    valid: resultingQuantity >= 0,
    resultingQuantity,
  }
}

export type ValidatedCreateMedicine = z.infer<typeof createMedicineSchema>
export type ValidatedUpdateMedicine = z.infer<typeof updateMedicineSchema>
export type ValidatedReceiveStock = z.infer<typeof receiveStockSchema>
export type ValidatedAdjustStock = z.infer<typeof adjustStockSchema>

// ─── Prescription Dispensing Schemas ──────────────────────────────────────────

export const dispenseSubstitutionSelectionSchema = z.object({
  prescription_item_id: uuidField('prescription item'),
  alternative_medicine_id: uuidField('alternative medicine'),
  pharmacist_verified: z.literal(true, {
    message:
      'Pharmacist verification is required before substituting an alternative medicine.',
  }),
  approval_reference: z
    .string()
    .trim()
    .min(3, 'A verified prescriber approval reference is required.')
    .max(120, 'Approval reference cannot exceed 120 characters.'),
  substitution_reason: z
    .string()
    .trim()
    .min(5, 'Please provide a substitution reason (at least 5 characters).')
    .max(500, 'Substitution reason cannot exceed 500 characters.'),
})

export const dispensePrescriptionSchema = z.object({
  prescription_id: uuidField('prescription'),
  substitutions: z
    .array(dispenseSubstitutionSelectionSchema)
    .max(25, 'Too many substitution entries.')
    .optional()
    .default([]),
})

export type ValidatedDispensePrescription = z.infer<
  typeof dispensePrescriptionSchema
>

// ─── Supplier & Supplier Listing Schemas ──────────────────────────────────────

const phoneField = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s\-]{7,20}$/, 'Enter a valid phone number.')

const optionalNullableEmailField = z.preprocess(
  (val) => {
    if (val === null || val === undefined) return null
    if (typeof val !== 'string') return val
    const trimmed = val.trim()
    return trimmed === '' ? null : trimmed
  },
  z
    .string()
    .max(254, 'Email cannot exceed 254 characters.')
    .email('Enter a valid email address.')
    .nullable()
)

const optionalNonNegativeIntField = (label: string, max: number) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined || val === '') return null
      if (typeof val === 'number') return val
      if (typeof val === 'string') return Number(val.trim())
      return NaN
    },
    z
      .number({ message: `${label} must be a whole number.` })
      .refine((n) => Number.isFinite(n) && Number.isInteger(n), {
        message: `${label} must be a whole number.`,
      })
      .refine((n) => n >= 0 && n <= max, {
        message: `${label} must be between 0 and ${max}.`,
      })
      .nullable()
  )

export const createSupplierSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Supplier name must be at least 2 characters.')
    .max(200, 'Supplier name cannot exceed 200 characters.'),
  contact_person: optionalNullableText(120, 'Contact person')
    .optional()
    .default(null),
  phone: phoneField,
  email: optionalNullableEmailField.optional().default(null),
  address: optionalNullableText(500, 'Address').optional().default(null),
  license_number: optionalNullableText(80, 'License number')
    .optional()
    .default(null),
})

export const updateSupplierSchema = createSupplierSchema.extend({
  id: uuidField('supplier'),
  is_active: z.boolean().optional(),
})

export const toggleSupplierStatusSchema = z.object({
  id: uuidField('supplier'),
  is_active: z.boolean(),
})

export const supplierAvailabilityStatusSchema = z.enum([
  'MANUAL_REPORTED',
  'CONFIRMED',
])

export const createSupplierListingSchema = z.object({
  supplier_id: uuidField('supplier'),
  medicine_id: uuidField('medicine'),
  unit_price: nonNegativeMoneyField('Unit price'),
  lead_time_days: optionalNonNegativeIntField('Lead time (days)', 365)
    .optional()
    .default(null),
  is_preferred: z.boolean().optional().default(false),
  reported_available_quantity: integerField('Reported available quantity').refine(
    (n) => n >= 0 && n <= 1_000_000,
    'Reported available quantity must be between 0 and 1,000,000.'
  ),
  availability_status: supplierAvailabilityStatusSchema
    .optional()
    .default('MANUAL_REPORTED'),
})

export const updateSupplierListingSchema = z.object({
  id: uuidField('supplier listing'),
  unit_price: nonNegativeMoneyField('Unit price'),
  lead_time_days: optionalNonNegativeIntField('Lead time (days)', 365)
    .optional()
    .default(null),
  is_preferred: z.boolean().optional().default(false),
  reported_available_quantity: integerField('Reported available quantity').refine(
    (n) => n >= 0 && n <= 1_000_000,
    'Reported available quantity must be between 0 and 1,000,000.'
  ),
  availability_status: supplierAvailabilityStatusSchema
    .optional()
    .default('MANUAL_REPORTED'),
})

export const toggleSupplierListingStatusSchema = z.object({
  id: uuidField('supplier listing'),
  is_active: z.boolean(),
})

// ─── Emergency Medicine Finder & Procurement Schemas ──────────────────────────

export const emergencyPrioritySchema = z.enum([
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
])

export const createEmergencyRequestSchema = z.object({
  medicine_id: uuidField('medicine'),
  quantity_needed: integerField('Quantity needed').refine(
    (n) => n >= 1 && n <= 1_000_000,
    'Quantity needed must be between 1 and 1,000,000.'
  ),
  priority: emergencyPrioritySchema,
  reason: z
    .string()
    .trim()
    .min(10, 'Reason must be at least 10 characters.')
    .max(1000, 'Reason cannot exceed 1000 characters.'),
  needed_by: optionalNullableText(64, 'Needed by').optional().default(null),
  linked_prescription_id: optionalNullableUuidField('prescription')
    .optional()
    .default(null),
  linked_prescription_item_id: optionalNullableUuidField('prescription item')
    .optional()
    .default(null),
})

export const recordSupplierConfirmationSchema = z.object({
  request_id: uuidField('emergency request'),
  supplier_id: uuidField('supplier'),
  action: z.enum(['CONTACTED', 'QUOTED', 'CONFIRMED', 'REJECTED']),
  confirmed_quantity: optionalNonNegativeIntField('Confirmed quantity', 1_000_000)
    .optional()
    .default(null),
  notes: z
    .string()
    .trim()
    .min(3, 'Please provide brief confirmation notes (at least 3 characters).')
    .max(500, 'Notes cannot exceed 500 characters.'),
})

export const receiveEmergencyProcurementSchema = z
  .object({
    request_id: uuidField('emergency request'),
    supplier_id: uuidField('supplier'),
    medicine_id: uuidField('medicine'),
    batch_number: z
      .string()
      .trim()
      .min(2, 'Batch number must be at least 2 characters.')
      .max(80, 'Batch number cannot exceed 80 characters.'),
    quantity: integerField('Received quantity').refine(
      (n) => n >= 1 && n <= 1_000_000,
      'Received quantity must be between 1 and 1,000,000.'
    ),
    unit_cost: nonNegativeMoneyField('Unit cost'),
    selling_price: nonNegativeMoneyField('Selling price'),
    manufacture_date: optionalNullableIsoDate('manufacture date')
      .optional()
      .default(null),
    expiry_date: z
      .string()
      .trim()
      .refine(
        isValidCalendarDate,
        'Please enter a valid expiry date (YYYY-MM-DD).'
      ),
    procurement_reference: z
      .string()
      .trim()
      .min(3, 'Procurement reference must be at least 3 characters.')
      .max(80, 'Procurement reference cannot exceed 80 characters.'),
    notes: optionalNullableText(500, 'Notes').optional().default(null),
  })
  .superRefine((data, ctx) => {
    const todayIST = getTodayISTDate()
    if (data.expiry_date < todayIST) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiry_date'],
        message: 'Cannot receive expired incoming stock (IST).',
      })
    }
    if (data.manufacture_date && data.expiry_date <= data.manufacture_date) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiry_date'],
        message: 'Expiry date must be after the manufacture date.',
      })
    }
  })

export const cancelEmergencyRequestSchema = z.object({
  request_id: uuidField('emergency request'),
  notes: z
    .string()
    .trim()
    .min(5, 'Please provide a cancellation reason (at least 5 characters).')
    .max(500, 'Notes cannot exceed 500 characters.'),
})

// ─── Phase 05C: Smart EMF Hopping & Partner Medical Store Schemas ─────────────

export const emergencyItemCategorySchema = z.enum([
  'MEDICINE',
  'MEDICAL_EQUIPMENT',
  'MEDICAL_SUPPLIES',
])

export const createNearbyPickupRequestSchema = z.object({
  item_category: emergencyItemCategorySchema,
  item_key: z
    .string()
    .trim()
    .min(3, 'Please select a valid medicine, equipment, or supply item.')
    .max(100, 'Item identifier is too long.'),
  quantity_needed: integerField('Quantity needed').refine(
    (n) => n >= 1 && n <= 10_000,
    'Quantity needed must be between 1 and 10,000.'
  ),
  priority: emergencyPrioritySchema,
  reason: z
    .string()
    .trim()
    .min(10, 'Reason must be at least 10 characters.')
    .max(1000, 'Reason cannot exceed 1000 characters.'),
  search_radius_km: z
    .number()
    .refine((n) => Number.isFinite(n) && n >= 1 && n <= 50, {
      message: 'Search radius must be between 1 and 50 km.',
    })
    .optional(),
  response_timeout_seconds: z
    .number()
    .refine(
      (n) => Number.isFinite(n) && Number.isInteger(n) && n >= 15 && n <= 600,
      {
        message: 'Response timeout must be between 15 and 600 seconds.',
      }
    )
    .optional(),
  linked_prescription_id: optionalNullableUuidField('prescription')
    .optional()
    .default(null),
  linked_prescription_item_id: optionalNullableUuidField('prescription item')
    .optional()
    .default(null),
  patient_id: optionalNullableUuidField('patient').optional().default(null),
  attendant_name: optionalNullableText(120, 'Attendant name')
    .optional()
    .default(null),
})

export const partnerStoreRespondSchema = z.object({
  request_id: uuidField('emergency request'),
  store_id: z
    .string()
    .trim()
    .min(3, 'Valid partner store ID is required.')
    .max(80, 'Partner store ID is too long.'),
  decision: z.enum(['ACCEPT', 'REJECT', 'INSUFFICIENT_STOCK']),
  notes: optionalNullableText(500, 'Notes').optional().default(null),
})

export const partnerStoreUpdatePackingSchema = z.object({
  request_id: uuidField('emergency request'),
  store_id: z
    .string()
    .trim()
    .min(3, 'Valid partner store ID is required.')
    .max(80, 'Partner store ID is too long.'),
  action: z.enum([
    'START_PACKING',
    'RECORD_PRESCRIPTION_VERIFICATION',
    'MARK_READY_FOR_PICKUP',
    'COMPLETE_COLLECTION',
  ]),
  prescription_verified: z.boolean().optional().default(false),
  pickup_otp: z
    .preprocess(
      (val) => {
        if (val === null || val === undefined) return null
        if (typeof val !== 'string') return val
        const trimmed = val.trim()
        return trimmed === '' ? null : trimmed
      },
      z
        .string()
        .regex(/^\d{6}$/, 'Pickup OTP must be a 6-digit numeric code.')
        .nullable()
    )
    .optional()
    .default(null),
  collector_type: z
    .enum(['PATIENT', 'AUTHORIZED_ATTENDANT'])
    .nullable()
    .optional()
    .default(null),
  collector_name: optionalNullableText(120, 'Collector name')
    .optional()
    .default(null),
  notes: optionalNullableText(500, 'Notes').optional().default(null),
})

export const expandEmergencyRadiusSchema = z.object({
  request_id: uuidField('emergency request'),
  new_radius_km: z
    .number()
    .refine((n) => Number.isFinite(n) && n >= 2 && n <= 50, {
      message: 'Expanded radius must be between 2 and 50 km.',
    })
    .optional(),
})
