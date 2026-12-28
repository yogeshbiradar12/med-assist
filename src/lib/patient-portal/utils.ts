// ─── Patient Portal Formatting & Activity Helpers (Asia/Kolkata) ─────────────

export function formatPortalISTDate(isoOrDate: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
    ? new Date(`${isoOrDate}T00:00:00+05:30`)
    : new Date(isoOrDate)

  if (Number.isNaN(date.getTime())) {
    return isoOrDate
  }

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatPortalISTDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date)
}

export function formatPortalGender(gender: string): string {
  if (!gender) return 'Not specified'
  return gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase()
}

export function calculatePortalAgeYears(dateOfBirth: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const year = Number(parts.find((p) => p.type === 'year')?.value)
  const month = Number(parts.find((p) => p.type === 'month')?.value)
  const day = Number(parts.find((p) => p.type === 'day')?.value)

  const [birthYear, birthMonth, birthDay] = dateOfBirth.split('-').map(Number)
  if (!birthYear || !birthMonth || !birthDay) return 0

  let age = year - birthYear
  if (month < birthMonth || (month === birthMonth && day < birthDay)) {
    age -= 1
  }

  return Math.max(0, age)
}

export type PatientActivityKind =
  | 'APPOINTMENT'
  | 'ADMISSION'
  | 'CONSULTATION'
  | 'PRESCRIPTION'
  | 'LAB_REPORT'

export type PatientActivityItem = {
  id: string
  kind: PatientActivityKind
  title: string
  subtitle: string
  statusLabel: string
  timestamp: string
  href: string
}
