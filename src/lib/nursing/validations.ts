import { z } from 'zod'

import { parseNursingTimestampToIso } from './utils'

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

const optionalNumberField = (options: {
  label: string
  min: number
  max: number
  integer?: boolean
  unit: string
}) =>
  z.preprocess(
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
      .number({
        message: `${options.label} must be a valid number.`,
      })
      .refine((n) => Number.isFinite(n), {
        message: `${options.label} must be a valid number.`,
      })
      .refine((n) => !options.integer || Number.isInteger(n), {
        message: `${options.label} must be a whole number.`,
      })
      .refine((n) => n >= options.min && n <= options.max, {
        message: `${options.label} must be between ${options.min} and ${options.max} ${options.unit}.`,
      })
      .nullable()
  )

const optionalTimestampField = (label: string) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined) return null
      if (typeof val === 'string') {
        const trimmed = val.trim()
        return trimmed === '' ? null : trimmed
      }
      return val
    },
    z
      .string()
      .transform((value, ctx) => {
        const iso = parseNursingTimestampToIso(value)
        if (!iso) {
          ctx.addIssue({
            code: 'custom',
            message: `${label} must be a valid date and time.`,
          })
          return z.NEVER
        }
        return iso
      })
      .nullable()
  )

/**
 * Physical plausibility limits mirror public.vitals CHECK constraints in
 * migration 004_clinical_tables.sql. Genuine abnormal readings are accepted.
 */
export const recordVitalsSchema = z
  .object({
    encounter_id: uuidField('clinical encounter'),
    patient_id: optionalUuidField('patient'),
    temperature_celsius: optionalNumberField({
      label: 'Body temperature',
      min: 25,
      max: 45,
      unit: '°C',
    }),
    blood_pressure_systolic: optionalNumberField({
      label: 'Systolic blood pressure',
      min: 50,
      max: 300,
      integer: true,
      unit: 'mmHg',
    }),
    blood_pressure_diastolic: optionalNumberField({
      label: 'Diastolic blood pressure',
      min: 20,
      max: 200,
      integer: true,
      unit: 'mmHg',
    }),
    heart_rate_bpm: optionalNumberField({
      label: 'Heart rate',
      min: 20,
      max: 300,
      integer: true,
      unit: 'bpm',
    }),
    respiratory_rate: optionalNumberField({
      label: 'Respiratory rate',
      min: 4,
      max: 60,
      integer: true,
      unit: 'breaths/min',
    }),
    oxygen_saturation: optionalNumberField({
      label: 'Oxygen saturation',
      min: 50,
      max: 100,
      unit: '%',
    }),
    weight_kg: optionalNumberField({
      label: 'Weight',
      min: 0.5,
      max: 500,
      unit: 'kg',
    }),
    height_cm: optionalNumberField({
      label: 'Height',
      min: 20,
      max: 300,
      unit: 'cm',
    }),
    notes: z.preprocess(
      (val) => {
        if (typeof val !== 'string') return null
        const trimmed = val.trim()
        return trimmed === '' ? null : trimmed
      },
      z
        .string()
        .max(1000, 'Vitals notes cannot exceed 1000 characters.')
        .nullable()
    ),
    recorded_at: optionalTimestampField('Recorded date and time'),
  })
  .superRefine((data, ctx) => {
    const hasMeasurement =
      data.temperature_celsius !== null ||
      data.blood_pressure_systolic !== null ||
      data.blood_pressure_diastolic !== null ||
      data.heart_rate_bpm !== null ||
      data.respiratory_rate !== null ||
      data.oxygen_saturation !== null ||
      data.weight_kg !== null ||
      data.height_cm !== null

    if (!hasMeasurement) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter at least one vital sign measurement before saving.',
      })
    }

    const hasSys = data.blood_pressure_systolic !== null
    const hasDia = data.blood_pressure_diastolic !== null

    if (hasSys !== hasDia) {
      ctx.addIssue({
        code: 'custom',
        path: ['blood_pressure_systolic'],
        message: 'Enter both systolic and diastolic blood pressure values.',
      })
    }

    if (
      hasSys &&
      hasDia &&
      data.blood_pressure_systolic! <= data.blood_pressure_diastolic!
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['blood_pressure_systolic'],
        message:
          'Systolic blood pressure must be greater than diastolic blood pressure.',
      })
    }
  })

export const recordNursingNoteSchema = z.object({
  encounter_id: uuidField('clinical encounter'),
  patient_id: optionalUuidField('patient'),
  note: z
    .string()
    .trim()
    .min(3, 'Nursing note must be at least 3 characters.')
    .max(2000, 'Nursing note cannot exceed 2000 characters.'),
  noted_at: optionalTimestampField('Note date and time'),
})

export type RecordVitalsInput = z.infer<typeof recordVitalsSchema>
export type RecordNursingNoteInput = z.infer<typeof recordNursingNoteSchema>
