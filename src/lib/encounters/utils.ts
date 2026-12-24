import type { EncounterStatus, EncounterType } from '@/types/database'

export const IST_TIMEZONE = 'Asia/Kolkata'

export const ENCOUNTER_STATUSES: EncounterStatus[] = [
  'OPEN',
  'COMPLETED',
  'CANCELLED',
]

export const ENCOUNTER_TYPES: EncounterType[] = [
  'OUTPATIENT',
  'INPATIENT',
  'EMERGENCY',
  'TELEMEDICINE',
]

export const ENCOUNTER_STATUS_META: Record<
  EncounterStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
  }
> = {
  OPEN: {
    label: 'Open',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClass: 'bg-slate-500',
  },
}

export const ENCOUNTER_TYPE_META: Record<
  EncounterType,
  {
    label: string
    shortLabel: string
    badgeClass: string
  }
> = {
  OUTPATIENT: {
    label: 'Outpatient (OPD)',
    shortLabel: 'OPD',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-800',
  },
  INPATIENT: {
    label: 'Inpatient (IPD)',
    shortLabel: 'IPD',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
  },
  EMERGENCY: {
    label: 'Emergency',
    shortLabel: 'ER',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
  },
  TELEMEDICINE: {
    label: 'Telemedicine',
    shortLabel: 'Telemed',
    badgeClass: 'border-purple-200 bg-purple-50 text-purple-800',
  },
}

export function formatEncounterISTDateTime(isoTimestamp: string): string {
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

export function calculatePatientAgeYears(dateOfBirth: string): number {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const year = Number(today.find((p) => p.type === 'year')?.value)
  const month = Number(today.find((p) => p.type === 'month')?.value)
  const day = Number(today.find((p) => p.type === 'day')?.value)

  const [birthYear, birthMonth, birthDay] = dateOfBirth.split('-').map(Number)
  let age = year - birthYear

  if (month < birthMonth || (month === birthMonth && day < birthDay)) {
    age--
  }

  return Math.max(0, age)
}
