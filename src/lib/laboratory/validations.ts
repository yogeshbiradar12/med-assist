import { z } from 'zod'

/**
 * Matches standard 36-character PostgreSQL UUID literals (including fixed
 * development seed IDs that do not enforce RFC 4122 version/variant bits).
 */
export const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const LAB_TEST_CODE_PATTERN = /^[A-Z0-9_\-]{2,30}$/

const uuidField = (label: string) =>
  z.string().trim().regex(PG_UUID_PATTERN, `Please select a valid ${label}.`)

const optionalUuidField = (label: string) =>
  z.preprocess(
    (val) => {
      if (typeof val !== 'string') return undefined
      const trimmed = val.trim()
      return trimmed === '' ? undefined : trimmed
    },
    z
      .string()
      .regex(PG_UUID_PATTERN, `Please select a valid ${label}.`)
      .optional()
  )

const optionalTrimmedText = (max: number, label: string) =>
  z.preprocess(
    (val) => {
      if (typeof val !== 'string') return null
      const trimmed = val.trim()
      return trimmed === '' ? null : trimmed
    },
    z.string().max(max, `${label} cannot exceed ${max} characters.`).nullable()
  )

export const createLabOrderSchema = z
  .object({
    encounter_id: uuidField('clinical encounter'),
    patient_id: optionalUuidField('patient'),
    test_ids: z
      .array(uuidField('laboratory test'))
      .min(1, 'Select at least one laboratory test to order.')
      .max(20, 'A single laboratory order cannot exceed 20 tests.'),
    notes: optionalTrimmedText(1000, 'Clinical notes'),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>()
    data.test_ids.forEach((id, index) => {
      const normalized = id.toLowerCase()
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: 'custom',
          path: ['test_ids', index],
          message: 'Duplicate laboratory test selected in the same order.',
        })
      }
      seen.add(normalized)
    })
  })

export const updateLabOrderStatusSchema = z.object({
  lab_order_id: uuidField('laboratory order'),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
})

export const recordLabResultSchema = z.object({
  lab_result_id: uuidField('laboratory result'),
  value: z
    .string()
    .trim()
    .min(1, 'Enter a recorded test result value.')
    .max(500, 'Result value cannot exceed 500 characters.'),
  status: z.enum(['NORMAL', 'ABNORMAL', 'CRITICAL']),
  unit: optionalTrimmedText(50, 'Measurement unit'),
  notes: optionalTrimmedText(2000, 'Laboratory observations'),
  finalize: z.boolean(),
})

const optionalTurnaroundHours = z.preprocess(
  (val) => {
    if (val === null || val === undefined) return null
    if (typeof val === 'number') return Number.isFinite(val) ? val : NaN
    if (typeof val === 'string') {
      const trimmed = val.trim()
      if (trimmed === '') return null
      return Number(trimmed)
    }
    return NaN
  },
  z
    .number({ message: 'Turnaround time must be a whole number of hours.' })
    .refine((n) => Number.isFinite(n) && Number.isInteger(n), {
      message: 'Turnaround time must be a whole number of hours.',
    })
    .refine((n) => n >= 1 && n <= 720, {
      message: 'Turnaround time must be between 1 and 720 hours.',
    })
    .nullable()
)

const catalogPriceField = z.preprocess(
  (val) => {
    if (typeof val === 'number') return val
    if (typeof val === 'string') {
      const trimmed = val.trim()
      if (trimmed === '') return NaN
      return Number(trimmed)
    }
    return NaN
  },
  z
    .number({ message: 'Catalog price must be a valid non-negative number.' })
    .refine((n) => Number.isFinite(n) && n >= 0 && n <= 9999999.99, {
      message: 'Catalog price must be between 0 and 9,999,999.99.',
    })
)

export const labTestCatalogSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Test name must be at least 2 characters.')
    .max(200, 'Test name cannot exceed 200 characters.'),
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => LAB_TEST_CODE_PATTERN.test(v), {
      message:
        'Test code must be 2 to 30 uppercase letters, digits, hyphens, or underscores.',
    }),
  category: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v.length >= 2 && v.length <= 60, {
      message: 'Category must be between 2 and 60 characters.',
    }),
  price: catalogPriceField,
  description: optionalTrimmedText(1000, 'Description'),
  unit: optionalTrimmedText(50, 'Unit'),
  normal_range: optionalTrimmedText(200, 'Reference range'),
  turnaround_hours: optionalTurnaroundHours,
  is_active: z.boolean(),
})

export const updateLabTestCatalogSchema = labTestCatalogSchema.extend({
  test_id: uuidField('laboratory test'),
})

export type CreateLabOrderInput = z.infer<typeof createLabOrderSchema>
export type UpdateLabOrderStatusInput = z.infer<
  typeof updateLabOrderStatusSchema
>
export type RecordLabResultInput = z.infer<typeof recordLabResultSchema>
export type LabTestCatalogInput = z.infer<typeof labTestCatalogSchema>
export type UpdateLabTestCatalogInput = z.infer<
  typeof updateLabTestCatalogSchema
>
