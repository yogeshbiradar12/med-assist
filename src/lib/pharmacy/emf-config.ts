/**
 * Configurable EMF hopping and pickup OTP defaults.
 * Normal production timeout: 120s; presentation demo timeout: 15s.
 */
export const EMF_CONFIG = {
  normalResponseTimeoutSeconds: 120,
  demoResponseTimeoutSeconds: 15,
  defaultSearchRadiusKm: 5,
  expandedSearchRadiusKm: 10,
  otpValidityMinutes: 15,
  otpMaxFailedAttempts: 5,
} as const

export function getEffectiveEmfTimeoutSeconds(): number {
  const raw = process.env.EMF_RESPONSE_TIMEOUT_SECONDS
  if (raw) {
    const parsed = Number.parseInt(raw, 10)
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 3600) {
      return parsed
    }
  }
  if (process.env.EMF_DEMO_FAST_TIMEOUT === 'true') {
    return EMF_CONFIG.demoResponseTimeoutSeconds
  }
  return EMF_CONFIG.normalResponseTimeoutSeconds
}
