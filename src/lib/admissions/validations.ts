import { z } from 'zod'

/**
 * PostgreSQL-compatible UUID validation (accepts RFC 4122 UUIDs as well as
 * fixed fictional seed UUIDs from 011_seed_data.sql such as a1000000-...).
 */
const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const pgUuid = (message: string) => z.string().regex(PG_UUID_PATTERN, message)

// ─── Admission Status Schema ──────────────────────────────────────────────────

export const admissionStatusSchema = z.enum([
  'ADMITTED',
  'DISCHARGED',
  'TRANSFERRED',
])

// ─── Admit Patient Schema ─────────────────────────────────────────────────────

export const admitPatientSchema = z
  .object({
    patient_id: pgUuid('Please select a registered patient.'),
    doctor_id: pgUuid('Please select an attending doctor.'),
    ward_id: pgUuid('Please select an active ward.'),
    bed_id: pgUuid('Please select an available bed.'),
    admission_reason: z
      .string()
      .trim()
      .min(3, 'Admission reason must be at least 3 characters.')
      .max(1000, 'Admission reason cannot exceed 1000 characters.'),
  })
  .strict()

// ─── Transfer Patient Schema ──────────────────────────────────────────────────

export const transferPatientSchema = z
  .object({
    admission_id: pgUuid('Invalid admission reference.'),
    target_ward_id: pgUuid('Please select a destination ward.'),
    target_bed_id: pgUuid('Please select an available destination bed.'),
    transfer_reason: z
      .string()
      .trim()
      .max(1000, 'Transfer reason cannot exceed 1000 characters.')
      .optional()
      .or(z.literal('')),
  })
  .strict()

// ─── Discharge Patient Schema ─────────────────────────────────────────────────

export const dischargePatientSchema = z
  .object({
    admission_id: pgUuid('Invalid admission reference.'),
    discharge_summary: z
      .string()
      .trim()
      .min(5, 'Discharge summary must be at least 5 characters.')
      .max(2000, 'Discharge summary cannot exceed 2000 characters.'),
  })
  .strict()

export type AdmitPatientInput = z.infer<typeof admitPatientSchema>
export type TransferPatientInput = z.infer<typeof transferPatientSchema>
export type DischargePatientInput = z.infer<typeof dischargePatientSchema>
