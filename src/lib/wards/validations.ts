import { z } from 'zod'

/**
 * PostgreSQL-compatible UUID validation (accepts RFC 4122 UUIDs as well as
 * fixed fictional seed UUIDs from 011_seed_data.sql such as d1000000-...).
 */
const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const pgUuid = (message: string) => z.string().regex(PG_UUID_PATTERN, message)

// ─── Bed Status Schemas ───────────────────────────────────────────────────────

export const bedStatusSchema = z.enum([
  'AVAILABLE',
  'OCCUPIED',
  'MAINTENANCE',
  'RESERVED',
])

/**
 * Operational statuses permitted for manual updates or bed creation.
 * OCCUPIED is strictly reserved for patient admissions (Stage 5).
 */
export const operationalBedStatusSchema = z.enum([
  'AVAILABLE',
  'MAINTENANCE',
  'RESERVED',
])

// ─── Ward Schemas ─────────────────────────────────────────────────────────────

export const createWardSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Ward name must be at least 2 characters.')
      .max(100, 'Ward name cannot exceed 100 characters.'),
    department_id: pgUuid('Please select a valid department.'),
    ward_type: z
      .string()
      .trim()
      .min(2, 'Ward type must be at least 2 characters.')
      .max(50, 'Ward type cannot exceed 50 characters.'),
    total_beds: z.coerce
      .number()
      .int('Total bed capacity must be a whole number.')
      .min(1, 'Total bed capacity must be at least 1.')
      .max(500, 'Total bed capacity cannot exceed 500.'),
    floor: z
      .string()
      .trim()
      .max(50, 'Floor description cannot exceed 50 characters.')
      .optional()
      .or(z.literal('')),
    is_active: z.boolean().default(true),
  })
  .strict()

export const updateWardSchema = createWardSchema
  .extend({
    ward_id: pgUuid('Invalid ward reference.'),
  })
  .strict()

// ─── Bed Schemas ──────────────────────────────────────────────────────────────

const BED_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-/ ]*$/

export const createBedSchema = z
  .object({
    ward_id: pgUuid('Please select a valid ward.'),
    bed_number: z
      .string()
      .trim()
      .min(1, 'Bed number is required.')
      .max(30, 'Bed number cannot exceed 30 characters.')
      .regex(
        BED_NUMBER_PATTERN,
        'Bed number may contain letters, numbers, spaces, hyphens, or slashes.'
      ),
    bed_type: z
      .string()
      .trim()
      .max(50, 'Bed type cannot exceed 50 characters.')
      .optional()
      .or(z.literal('')),
    status: operationalBedStatusSchema.default('AVAILABLE'),
  })
  .strict()

export const updateBedSchema = z
  .object({
    bed_id: pgUuid('Invalid bed reference.'),
    bed_number: z
      .string()
      .trim()
      .min(1, 'Bed number is required.')
      .max(30, 'Bed number cannot exceed 30 characters.')
      .regex(
        BED_NUMBER_PATTERN,
        'Bed number may contain letters, numbers, spaces, hyphens, or slashes.'
      ),
    bed_type: z
      .string()
      .trim()
      .max(50, 'Bed type cannot exceed 50 characters.')
      .optional()
      .or(z.literal('')),
  })
  .strict()

export const updateBedStatusSchema = z
  .object({
    bed_id: pgUuid('Invalid bed reference.'),
    status: operationalBedStatusSchema,
  })
  .strict()

export type CreateWardInput = z.infer<typeof createWardSchema>
export type UpdateWardInput = z.infer<typeof updateWardSchema>
export type CreateBedInput = z.infer<typeof createBedSchema>
export type UpdateBedInput = z.infer<typeof updateBedSchema>
export type UpdateBedStatusInput = z.infer<typeof updateBedStatusSchema>
