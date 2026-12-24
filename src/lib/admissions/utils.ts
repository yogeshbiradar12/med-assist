import type { AdmissionStatus } from '@/types/database'

export const IST_TIMEZONE = 'Asia/Kolkata'

export const ADMISSION_STATUSES: AdmissionStatus[] = [
  'ADMITTED',
  'DISCHARGED',
  'TRANSFERRED',
]

export const ADMISSION_STATUS_META: Record<
  AdmissionStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
  }
> = {
  ADMITTED: {
    label: 'Admitted',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-800',
    dotClass: 'bg-teal-600',
  },
  DISCHARGED: {
    label: 'Discharged',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  TRANSFERRED: {
    label: 'Transferred',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-600',
  },
}

export function formatAdmissionISTDateTime(isoTimestamp: string): string {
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

export function formatStayDuration(
  admittedAt: string,
  dischargedAt: string | null,
  referenceNowIso?: string
): string {
  const startMs = Date.parse(admittedAt)
  const endMs = dischargedAt
    ? Date.parse(dischargedAt)
    : referenceNowIso
      ? Date.parse(referenceNowIso)
      : Date.now()

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 'Just admitted'
  }

  const totalMinutes = Math.floor((endMs - startMs) / (60 * 1000))
  if (totalMinutes < 60) {
    return `${Math.max(1, totalMinutes)} min`
  }

  const totalHours = Math.floor(totalMinutes / 60)
  if (totalHours < 24) {
    return `${totalHours} hr${totalHours === 1 ? '' : 's'}`
  }

  const days = Math.floor(totalHours / 24)
  const remHours = totalHours % 24
  return remHours > 0
    ? `${days}d ${remHours}h`
    : `${days} day${days === 1 ? '' : 's'}`
}
