import { createHmac, randomBytes, randomInt } from 'node:crypto'

let devEphemeralSecret: string | null = null

function getEmfOtpHmacSecret(): string {
  const configured = process.env.EMF_OTP_HMAC_SECRET?.trim()
  if (configured && configured.length >= 32) {
    return configured
  }

  if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
    if (!devEphemeralSecret) {
      devEphemeralSecret = randomBytes(32).toString('hex')
    }
    return devEphemeralSecret
  }

  throw new Error(
    'EMF_OTP_HMAC_SECRET (minimum 32 characters) must be configured in production.'
  )
}

/**
 * Generates a cryptographically secure 6-digit pickup OTP (100000..999999).
 * Never log the returned plaintext value.
 */
export function generateSecurePickupOtp(): string {
  return String(randomInt(100000, 1000000))
}

/**
 * Computes a server-held keyed HMAC-SHA256 hex digest bound to the request_id.
 * Only this 64-char hex digest is persisted in public.emergency_pickup_otps.
 */
export function computePickupOtpHmac(requestId: string, otpCode: string): string {
  const normalizedOtp = otpCode.trim()
  if (!/^\d{6}$/.test(normalizedOtp)) {
    throw new Error('Pickup OTP must be a 6-digit numeric code.')
  }
  const secret = getEmfOtpHmacSecret()
  return createHmac('sha256', secret)
    .update(`emf_pickup_otp:v1:${requestId}:${normalizedOtp}`)
    .digest('hex')
}
