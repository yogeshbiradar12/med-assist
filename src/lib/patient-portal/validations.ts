import { z } from 'zod'

// PostgreSQL UUID pattern (Zod v4 .uuid() enforces RFC 4122 version/variant bits
// and rejects fixed seed UUIDs such as 00000000-0000-0000-0000-000000000001).
export const PG_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const pgUuid = z
  .string()
  .trim()
  .regex(PG_UUID_PATTERN, 'Invalid record identifier.')

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(5, 'Enter a valid email address.')
  .max(254, 'Email address is too long.')
  .regex(
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
    'Enter a valid registered email address.'
  )

export const lookupPatientAccountSchema = z.object({
  email: emailSchema,
})

export const linkPatientAccountSchema = z.object({
  patientId: pgUuid,
  accountEmail: emailSchema,
  identityVerified: z.literal(true, {
    message:
      'You must confirm in-person identity verification before linking this account.',
  }),
})

export const unlinkPatientAccountSchema = z.object({
  patientId: pgUuid,
  reason: z
    .string()
    .trim()
    .min(5, 'Enter an audit reason (at least 5 characters).')
    .max(300, 'Audit reason must be 300 characters or fewer.'),
})
