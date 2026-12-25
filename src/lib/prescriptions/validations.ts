import { z } from 'zod'

/**
 * Matches standard 36-character PostgreSQL UUID literals (including fixed
 * development seed IDs that do not enforce RFC 4122 version/variant bits).
 */
export const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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

const positiveIntField = (options: {
  label: string
  min: number
  max: number
}) =>
  z.preprocess(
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
      .number({ message: `${options.label} must be a whole number.` })
      .refine((n) => Number.isFinite(n) && Number.isInteger(n), {
        message: `${options.label} must be a whole number.`,
      })
      .refine((n) => n >= options.min && n <= options.max, {
        message: `${options.label} must be between ${options.min} and ${options.max}.`,
      })
  )

export const prescriptionItemSchema = z.object({
  medicine_id: uuidField('medicine'),
  dosage: z
    .string()
    .trim()
    .min(1, 'Dosage is required for every prescribed medicine.')
    .max(100, 'Dosage cannot exceed 100 characters.'),
  frequency: z
    .string()
    .trim()
    .min(1, 'Frequency is required for every prescribed medicine.')
    .max(100, 'Frequency cannot exceed 100 characters.'),
  duration_days: positiveIntField({
    label: 'Duration (days)',
    min: 1,
    max: 365,
  }),
  quantity: positiveIntField({
    label: 'Quantity',
    min: 1,
    max: 10000,
  }),
  instructions: z
    .string()
    .trim()
    .min(2, 'Administration instructions must be at least 2 characters.')
    .max(500, 'Administration instructions cannot exceed 500 characters.'),
})

export const createPrescriptionSchema = z
  .object({
    encounter_id: uuidField('clinical encounter'),
    patient_id: optionalUuidField('patient'),
    notes: z.preprocess(
      (val) => {
        if (typeof val !== 'string') return null
        const trimmed = val.trim()
        return trimmed === '' ? null : trimmed
      },
      z
        .string()
        .max(1000, 'Additional prescription notes cannot exceed 1000 characters.')
        .nullable()
    ),
    items: z
      .array(prescriptionItemSchema)
      .min(1, 'Add at least one medicine to create a prescription.')
      .max(25, 'A single prescription cannot exceed 25 medicine items.'),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>()
    data.items.forEach((item, index) => {
      const normalized = item.medicine_id.toLowerCase()
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', index, 'medicine_id'],
          message:
            'Each medicine can only appear once per prescription. Combine duplicate rows into a single item.',
        })
      }
      seen.add(normalized)
    })
  })

export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>
