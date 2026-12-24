import { z } from 'zod'

/**
 * PostgreSQL-compatible UUID validation (accepts RFC 4122 UUIDs as well as
 * fixed fictional seed UUIDs from 011_seed_data.sql).
 */
const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const pgUuid = (message: string) => z.string().regex(PG_UUID_PATTERN, message)

// ─── Encounter Enums ──────────────────────────────────────────────────────────

export const encounterTypeSchema = z.enum([
  'OUTPATIENT',
  'INPATIENT',
  'EMERGENCY',
  'TELEMEDICINE',
])

export const encounterStatusSchema = z.enum([
  'OPEN',
  'COMPLETED',
  'CANCELLED',
])

// ─── Start Consultation Schemas ───────────────────────────────────────────────

export const startOpdConsultationSchema = z
  .object({
    appointment_id: pgUuid('Invalid appointment reference.'),
  })
  .strict()

export const startIpdConsultationSchema = z
  .object({
    admission_id: pgUuid('Invalid admission reference.'),
  })
  .strict()

// ─── Save Draft Encounter Schema ──────────────────────────────────────────────

export const updateClinicalEncounterSchema = z
  .object({
    encounter_id: pgUuid('Invalid encounter reference.'),
    chief_complaint: z
      .string()
      .trim()
      .max(2000, 'Chief complaint cannot exceed 2000 characters.')
      .optional()
      .or(z.literal('')),
    diagnosis: z
      .string()
      .trim()
      .max(2000, 'Diagnosis cannot exceed 2000 characters.')
      .optional()
      .or(z.literal('')),
    treatment_plan: z
      .string()
      .trim()
      .max(4000, 'Treatment plan cannot exceed 4000 characters.')
      .optional()
      .or(z.literal('')),
  })
  .strict()

// ─── Complete Encounter Schema ────────────────────────────────────────────────

export const completeClinicalEncounterSchema = z
  .object({
    encounter_id: pgUuid('Invalid encounter reference.'),
    chief_complaint: z
      .string()
      .trim()
      .min(3, 'Chief complaint must be at least 3 characters before completing.')
      .max(2000, 'Chief complaint cannot exceed 2000 characters.'),
    diagnosis: z
      .string()
      .trim()
      .min(3, 'Diagnosis must be at least 3 characters before completing.')
      .max(2000, 'Diagnosis cannot exceed 2000 characters.'),
    treatment_plan: z
      .string()
      .trim()
      .min(3, 'Treatment plan must be at least 3 characters before completing.')
      .max(4000, 'Treatment plan cannot exceed 4000 characters.'),
  })
  .strict()

export type StartOpdConsultationInput = z.infer<
  typeof startOpdConsultationSchema
>
export type StartIpdConsultationInput = z.infer<
  typeof startIpdConsultationSchema
>
export type UpdateClinicalEncounterInput = z.infer<
  typeof updateClinicalEncounterSchema
>
export type CompleteClinicalEncounterInput = z.infer<
  typeof completeClinicalEncounterSchema
>
