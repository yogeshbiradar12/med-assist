export const IST_TIMEZONE = 'Asia/Kolkata'

const IST_LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

export function formatNursingISTDateTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

export function formatNursingISTTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIMEZONE,
  }).format(new Date(isoTimestamp))
}

/**
 * Returns the current timestamp in Asia/Kolkata formatted for an HTML
 * `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm`).
 */
export function getCurrentISTDateTimeLocal(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '00'

  const hour = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`
}

/**
 * Converts a `datetime-local` value (interpreted in Asia/Kolkata, UTC+05:30)
 * or an ISO-8601 timestamp with offset into an ISO UTC string.
 * Returns null for empty strings or invalid values.
 */
export function parseNursingTimestampToIso(
  rawValue: string | null | undefined
): string | null {
  const trimmed = (rawValue ?? '').trim()
  if (!trimmed) return null

  const localMatch = IST_LOCAL_PATTERN.exec(trimmed)
  if (localMatch) {
    const [, year, month, day, hour, minute, second] = localMatch
    const candidate = new Date(
      `${year}-${month}-${day}T${hour}:${minute}:${second ?? '00'}+05:30`
    )
    if (Number.isNaN(candidate.getTime())) return null
    return candidate.toISOString()
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

export function formatBloodPressure(
  systolic: number | null | undefined,
  diastolic: number | null | undefined
): string | null {
  if (systolic == null || diastolic == null) return null
  return `${systolic}/${diastolic} mmHg`
}

export function formatNumberFixed(
  value: number | null | undefined,
  decimals = 1
): string | null {
  if (value == null || Number.isNaN(Number(value))) return null
  const num = Number(value)
  return Number.isInteger(num) ? String(num) : num.toFixed(decimals)
}

export function calculateBmi(
  weightKg: number | null | undefined,
  heightCm: number | null | undefined
): string | null {
  if (weightKg == null || heightCm == null) return null
  const w = Number(weightKg)
  const h = Number(heightCm)
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return null
  }
  const meters = h / 100
  const bmi = w / (meters * meters)
  return bmi.toFixed(1)
}
