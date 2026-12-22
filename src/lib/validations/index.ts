import { z } from 'zod'

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

export const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  full_name: z.string().min(2, 'Full name must be at least 2 characters').max(100),
  phone: z.string().optional(),
})

export type LoginInput = z.infer<typeof loginSchema>
export type RegisterInput = z.infer<typeof registerSchema>

// ─── Patient ─────────────────────────────────────────────────────────────────

export const patientSchema = z.object({
  full_name: z.string()
    .trim()
    .min(2, 'Full name must contain at least 2 characters')
    .max(100, 'Full name cannot exceed 100 characters'),

  date_of_birth: z.string()
    .date('Invalid date of birth')
    .refine(
      (value) => {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).formatToParts(new Date())

        const year = parts.find(p => p.type === 'year')?.value
        const month = parts.find(p => p.type === 'month')?.value
        const day = parts.find(p => p.type === 'day')?.value

        return value <= `${year}-${month}-${day}`
      },
      'Date of birth cannot be in the future'
    ),

  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),

  blood_group: z.enum([
    'A+', 'A-', 'B+', 'B-',
    'AB+', 'AB-', 'O+', 'O-',
  ]).optional().or(z.literal('')),

  phone: z.string()
    .trim()
    .regex(
      /^\+?[0-9]{10,15}$/,
      'Enter a valid phone number'
    ),

  email: z.string()
    .trim()
    .max(254)
    .email('Invalid email address')
    .optional()
    .or(z.literal('')),

  address: z.string()
    .trim()
    .max(1000)
    .optional(),

  emergency_contact_name: z.string()
    .trim()
    .max(100)
    .optional(),

  emergency_contact_phone: z.string()
    .trim()
    .regex(
      /^\+?[0-9]{10,15}$/,
      'Enter a valid emergency contact number'
    )
    .optional()
    .or(z.literal('')),

  allergies: z.string()
    .trim()
    .max(2000)
    .optional(),
}).strict()

export type PatientInput = z.infer<typeof patientSchema>

// ─── Appointment ──────────────────────────────────────────────────────────────

export const appointmentSchema = z.object({
  patient_id: z.string().uuid(),
  doctor_id: z.string().uuid(),
  department_id: z.string().uuid(),
  scheduled_at: z.string().datetime(),
  duration_minutes: z.number().int().min(5).max(240).default(30),
  reason: z.string().max(500).optional(),
  notes: z.string().max(1000).optional(),
})

export type AppointmentInput = z.infer<typeof appointmentSchema>

// ─── Emergency Request ────────────────────────────────────────────────────────

export const emergencyRequestSchema = z.object({
  medicine_id: z.string().uuid(),
  quantity_needed: z.number().int().positive(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  reason: z.string().min(10).max(1000),
  needed_by: z.string().datetime().optional(),
})

export type EmergencyRequestInput = z.infer<typeof emergencyRequestSchema>

// ─── Prescription ─────────────────────────────────────────────────────────────

export const prescriptionItemSchema = z.object({
  medicine_id: z.string().uuid(),
  dosage: z.string().min(1).max(100),
  frequency: z.string().min(1).max(100),
  duration_days: z.number().int().min(1).max(365),
  quantity: z.number().int().positive(),
  instructions: z.string().max(500).optional(),
})

export const prescriptionSchema = z.object({
  encounter_id: z.string().uuid(),
  patient_id: z.string().uuid(),
  notes: z.string().max(1000).optional(),
  items: z.array(prescriptionItemSchema).min(1),
})

export type PrescriptionInput = z.infer<typeof prescriptionSchema>
