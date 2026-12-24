import type { Bed, BedStatus, Ward } from '@/types/database'

export const BED_STATUSES: BedStatus[] = [
  'AVAILABLE',
  'OCCUPIED',
  'RESERVED',
  'MAINTENANCE',
]

export const OPERATIONAL_BED_STATUSES: Exclude<BedStatus, 'OCCUPIED'>[] = [
  'AVAILABLE',
  'RESERVED',
  'MAINTENANCE',
]

export const COMMON_WARD_TYPES = [
  'GENERAL',
  'ICU',
  'EMERGENCY',
  'PEDIATRIC',
  'MATERNITY',
  'SURGICAL',
  'ORTHOPEDIC',
  'ISOLATION',
] as const

export const COMMON_BED_TYPES = [
  'STANDARD',
  'ICU',
  'EMERGENCY',
  'PEDIATRIC',
  'ISOLATION',
  'SEMI_PRIVATE',
  'PRIVATE',
] as const

export const BED_STATUS_META: Record<
  BedStatus,
  {
    label: string
    badgeClass: string
    dotClass: string
    availabilityLabel: string
    availabilityClass: string
  }
> = {
  AVAILABLE: {
    label: 'Available',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-600',
    availabilityLabel: 'Ready for admission',
    availabilityClass: 'text-emerald-700',
  },
  OCCUPIED: {
    label: 'Occupied',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClass: 'bg-rose-600',
    availabilityLabel: 'Unavailable — Occupied',
    availabilityClass: 'text-rose-700',
  },
  RESERVED: {
    label: 'Reserved',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-600',
    availabilityLabel: 'Unavailable — Reserved',
    availabilityClass: 'text-sky-700',
  },
  MAINTENANCE: {
    label: 'Maintenance',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-600',
    availabilityLabel: 'Unavailable — Under maintenance',
    availabilityClass: 'text-amber-700',
  },
}

// ─── Capacity & Occupancy Calculations ────────────────────────────────────────

export type WardCapacityStats = {
  declaredCapacity: number
  configuredBeds: number
  remainingSlots: number
  availableBeds: number
  occupiedBeds: number
  reservedBeds: number
  maintenanceBeds: number
  occupancyPercentage: number
}

export type HospitalBedSummary = {
  totalWards: number
  activeWards: number
  totalDeclaredCapacity: number
  totalBeds: number
  availableBeds: number
  occupiedBeds: number
  reservedBeds: number
  maintenanceBeds: number
  occupancyPercentage: number
  activeAdmissions: number
}

export function calculateOccupancyPercentage(
  occupiedBeds: number,
  totalBeds: number
): number {
  if (totalBeds <= 0) return 0
  return Math.round((occupiedBeds / totalBeds) * 100)
}

export function computeWardCapacityStats(
  ward: Pick<Ward, 'total_beds'>,
  beds: Pick<Bed, 'status'>[]
): WardCapacityStats {
  let availableBeds = 0
  let occupiedBeds = 0
  let reservedBeds = 0
  let maintenanceBeds = 0

  for (const bed of beds) {
    if (bed.status === 'AVAILABLE') availableBeds++
    else if (bed.status === 'OCCUPIED') occupiedBeds++
    else if (bed.status === 'RESERVED') reservedBeds++
    else if (bed.status === 'MAINTENANCE') maintenanceBeds++
  }

  const configuredBeds = beds.length
  const declaredCapacity = ward.total_beds
  const remainingSlots = Math.max(0, declaredCapacity - configuredBeds)
  const occupancyPercentage = calculateOccupancyPercentage(
    occupiedBeds,
    configuredBeds
  )

  return {
    declaredCapacity,
    configuredBeds,
    remainingSlots,
    availableBeds,
    occupiedBeds,
    reservedBeds,
    maintenanceBeds,
    occupancyPercentage,
  }
}

export function computeHospitalBedSummary(
  wards: Pick<Ward, 'total_beds' | 'is_active'>[],
  beds: Pick<Bed, 'status'>[],
  activeAdmissionsCount: number
): HospitalBedSummary {
  const totalWards = wards.length
  const activeWards = wards.filter((w) => w.is_active).length
  const totalDeclaredCapacity = wards.reduce(
    (sum, w) => sum + w.total_beds,
    0
  )

  let availableBeds = 0
  let occupiedBeds = 0
  let reservedBeds = 0
  let maintenanceBeds = 0

  for (const bed of beds) {
    if (bed.status === 'AVAILABLE') availableBeds++
    else if (bed.status === 'OCCUPIED') occupiedBeds++
    else if (bed.status === 'RESERVED') reservedBeds++
    else if (bed.status === 'MAINTENANCE') maintenanceBeds++
  }

  const totalBeds = beds.length

  return {
    totalWards,
    activeWards,
    totalDeclaredCapacity,
    totalBeds,
    availableBeds,
    occupiedBeds,
    reservedBeds,
    maintenanceBeds,
    occupancyPercentage: calculateOccupancyPercentage(occupiedBeds, totalBeds),
    activeAdmissions: activeAdmissionsCount,
  }
}

// ─── Allowed Operational Bed Status Transitions ───────────────────────────────

export type OperationalBedStatus = Exclude<BedStatus, 'OCCUPIED'>

/**
 * Returns operational status transitions permitted for ADMIN and NURSE roles,
 * matching public.update_bed_status in migration 022.
 *
 * Occupied beds and beds with an active admission are strictly locked.
 */
export function getAllowedOperationalBedTransitions(
  currentStatus: BedStatus,
  hasActiveAdmission: boolean,
  wardIsActive: boolean
): OperationalBedStatus[] {
  if (currentStatus === 'OCCUPIED' || hasActiveAdmission) {
    return []
  }

  if (currentStatus === 'AVAILABLE') {
    return wardIsActive ? ['RESERVED', 'MAINTENANCE'] : ['MAINTENANCE']
  }

  if (currentStatus === 'RESERVED') {
    return wardIsActive ? ['AVAILABLE', 'MAINTENANCE'] : ['MAINTENANCE']
  }

  if (currentStatus === 'MAINTENANCE') {
    return wardIsActive ? ['AVAILABLE'] : []
  }

  return []
}

export function formatLabel(value: string | null | undefined): string {
  if (!value?.trim()) return 'Standard'
  return value
    .trim()
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function formatISTDateTimeShort(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date(isoTimestamp))
}
