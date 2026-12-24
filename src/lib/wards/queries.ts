import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type { Bed, BedStatus, Department, Ward } from '@/types/database'
import {
  BED_STATUSES,
  computeHospitalBedSummary,
  computeWardCapacityStats,
  type HospitalBedSummary,
  type WardCapacityStats,
} from './utils'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ─── View Types ───────────────────────────────────────────────────────────────

export type ActiveAdmissionBedInfo = {
  admission_id: string
  bed_id: string
  ward_id: string
  admitted_at: string
  status: 'ADMITTED'
}

export type BedWithContext = Bed & {
  ward_name: string
  ward_type: string
  ward_floor: string | null
  ward_is_active: boolean
  department_id: string
  department_name: string
  has_active_admission: boolean
  active_admitted_at: string | null
}

export type WardWithDetails = Ward & {
  department_name: string
  department_code: string
  beds: BedWithContext[]
  stats: WardCapacityStats
}

export type ActiveDepartmentOption = Pick<Department, 'id' | 'name' | 'code'>

export type WardFilters = {
  search?: string
  wardType?: string
  activeState?: string // 'all' | 'active' | 'inactive'
  bedStatus?: string
}

export type BedFilters = {
  search?: string
  wardId?: string
  status?: string
  activeWardsOnly?: boolean
}

// ─── Active Departments (for Admin Ward Forms) ───────────────────────────────

export async function getActiveDepartments(): Promise<
  ActiveDepartmentOption[]
> {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewWardsAndBeds.includes(user.profile.role)) {
    throw new Error('Department access denied.')
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('departments')
    .select('id, name, code')
    .eq('is_active', true)
    .order('name', { ascending: true })

  if (error) {
    console.error('Active departments lookup failed:', { code: error.code })
    throw new Error('Unable to load hospital departments.')
  }

  return data ?? []
}

// ─── Shared Authorized Fetcher ────────────────────────────────────────────────

async function loadRawWardAndBedData() {
  const user = await getCurrentUser()

  if (!user || !PERMISSIONS.canViewWardsAndBeds.includes(user.profile.role)) {
    throw new Error('Ward and bed directory access denied.')
  }

  const supabase = await createClient()

  // Note: Active admissions query reads ONLY admission metadata (id, bed_id, ward_id,
  // admitted_at, status) — never joins or exposes patient PII — keeping Nurse and
  // Receptionist access strictly within existing least-privilege RLS policies.
  const [wardsRes, bedsRes, deptsRes, admissionsRes] = await Promise.all([
    supabase
      .from('wards')
      .select('*')
      .order('is_active', { ascending: false })
      .order('name', { ascending: true }),
    supabase
      .from('beds')
      .select('*')
      .order('bed_number', { ascending: true }),
    supabase.from('departments').select('id, name, code'),
    supabase
      .from('admissions')
      .select('id, bed_id, ward_id, admitted_at, status')
      .eq('status', 'ADMITTED'),
  ])

  if (wardsRes.error) {
    console.error('Wards lookup failed:', { code: wardsRes.error.code })
    throw new Error('Unable to load wards.')
  }

  if (bedsRes.error) {
    console.error('Beds lookup failed:', { code: bedsRes.error.code })
    throw new Error('Unable to load beds.')
  }

  if (deptsRes.error) {
    console.error('Departments lookup failed:', { code: deptsRes.error.code })
    throw new Error('Unable to load ward departments.')
  }

  // Admissions RLS grants SELECT to ADMIN, DOCTOR, NURSE, RECEPTIONIST.
  // If any unexpected error occurs on admissions, fail gracefully on display while logging.
  if (admissionsRes.error) {
    console.error('Active admissions lookup failed:', {
      code: admissionsRes.error.code,
    })
  }

  const wards: Ward[] = wardsRes.data ?? []
  const beds: Bed[] = bedsRes.data ?? []
  const departments = deptsRes.data ?? []
  const activeAdmissions = admissionsRes.data ?? []

  const deptMap = new Map(departments.map((d) => [d.id, d]))
  const wardMap = new Map(wards.map((w) => [w.id, w]))
  const activeAdmissionByBed = new Map<string, ActiveAdmissionBedInfo>()

  for (const adm of activeAdmissions) {
    if (adm.status === 'ADMITTED') {
      activeAdmissionByBed.set(adm.bed_id, {
        admission_id: adm.id,
        bed_id: adm.bed_id,
        ward_id: adm.ward_id,
        admitted_at: adm.admitted_at,
        status: 'ADMITTED',
      })
    }
  }

  const enrichedBeds: BedWithContext[] = beds.map((bed) => {
    const ward = wardMap.get(bed.ward_id)
    const dept = ward ? deptMap.get(ward.department_id) : undefined
    const activeAdm = activeAdmissionByBed.get(bed.id)

    return {
      ...bed,
      ward_name: ward?.name ?? 'Unknown Ward',
      ward_type: ward?.ward_type ?? 'GENERAL',
      ward_floor: ward?.floor ?? null,
      ward_is_active: ward?.is_active ?? false,
      department_id: ward?.department_id ?? '',
      department_name: dept?.name ?? 'Unassigned',
      has_active_admission: Boolean(activeAdm),
      active_admitted_at: activeAdm?.admitted_at ?? null,
    }
  })

  const bedsByWard = new Map<string, BedWithContext[]>()
  for (const bed of enrichedBeds) {
    const list = bedsByWard.get(bed.ward_id) ?? []
    list.push(bed)
    bedsByWard.set(bed.ward_id, list)
  }

  const wardsWithDetails: WardWithDetails[] = wards.map((ward) => {
    const dept = deptMap.get(ward.department_id)
    const wardBeds = bedsByWard.get(ward.id) ?? []
    return {
      ...ward,
      department_name: dept?.name ?? 'Unassigned',
      department_code: dept?.code ?? '',
      beds: wardBeds,
      stats: computeWardCapacityStats(ward, wardBeds),
    }
  })

  const summary: HospitalBedSummary = computeHospitalBedSummary(
    wards,
    beds,
    activeAdmissions.length
  )

  return {
    wards: wardsWithDetails,
    beds: enrichedBeds,
    summary,
  }
}

// ─── Retrieve Wards & Capacity Breakdown ──────────────────────────────────────

export async function getWardsWithStats(filters: WardFilters = {}) {
  const { wards: allWards, beds: allBeds, summary } =
    await loadRawWardAndBedData()

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeWardType = (filters.wardType ?? '').trim().toUpperCase()
  const safeActiveState =
    filters.activeState === 'active' || filters.activeState === 'inactive'
      ? filters.activeState
      : 'all'
  const safeBedStatus =
    filters.bedStatus && BED_STATUSES.includes(filters.bedStatus as BedStatus)
      ? (filters.bedStatus as BedStatus)
      : ''

  const filteredWards = allWards
    .filter((ward) => {
      if (safeActiveState === 'active' && !ward.is_active) return false
      if (safeActiveState === 'inactive' && ward.is_active) return false
      if (safeWardType && ward.ward_type.toUpperCase() !== safeWardType) {
        return false
      }

      if (safeSearch) {
        const matchesWard =
          ward.name.toLowerCase().includes(safeSearch) ||
          ward.department_name.toLowerCase().includes(safeSearch) ||
          ward.ward_type.toLowerCase().includes(safeSearch) ||
          (ward.floor ?? '').toLowerCase().includes(safeSearch)
        const matchesBed = ward.beds.some(
          (b) =>
            b.bed_number.toLowerCase().includes(safeSearch) ||
            (b.bed_type ?? '').toLowerCase().includes(safeSearch)
        )
        if (!matchesWard && !matchesBed) return false
      }

      if (safeBedStatus) {
        const hasMatchingBed = ward.beds.some((b) => b.status === safeBedStatus)
        if (!hasMatchingBed) return false
      }

      return true
    })
    .map((ward) => {
      if (!safeBedStatus && !safeSearch) {
        return ward
      }

      const wardHeaderMatchesSearch =
        !safeSearch ||
        ward.name.toLowerCase().includes(safeSearch) ||
        ward.department_name.toLowerCase().includes(safeSearch) ||
        ward.ward_type.toLowerCase().includes(safeSearch) ||
        (ward.floor ?? '').toLowerCase().includes(safeSearch)

      const visibleBeds = ward.beds.filter((bed) => {
        if (safeBedStatus && bed.status !== safeBedStatus) return false
        if (safeSearch && !wardHeaderMatchesSearch) {
          return (
            bed.bed_number.toLowerCase().includes(safeSearch) ||
            (bed.bed_type ?? '').toLowerCase().includes(safeSearch)
          )
        }
        return true
      })

      return {
        ...ward,
        beds: visibleBeds,
      }
    })

  const wardTypes = Array.from(
    new Set(allWards.map((w) => w.ward_type.toUpperCase()))
  ).sort()

  return {
    wards: filteredWards,
    allWards,
    allBeds,
    wardTypes,
    summary,
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      wardType: safeWardType,
      activeState: safeActiveState,
      bedStatus: safeBedStatus,
    },
  }
}

// ─── Retrieve Single Ward Details ─────────────────────────────────────────────

export async function getWardById(
  wardId: string
): Promise<WardWithDetails | null> {
  if (!UUID_PATTERN.test(wardId)) {
    return null
  }

  const { wards } = await loadRawWardAndBedData()
  return wards.find((w) => w.id === wardId) ?? null
}

// ─── Retrieve Beds (Filtered by Ward, Status, Search) ─────────────────────────

export async function getBedsWithWard(filters: BedFilters = {}) {
  const { wards: allWards, beds: allBeds, summary } =
    await loadRawWardAndBedData()

  const safeSearch = (filters.search ?? '').trim().slice(0, 100).toLowerCase()
  const safeWardId =
    filters.wardId && UUID_PATTERN.test(filters.wardId.trim())
      ? filters.wardId.trim()
      : ''
  const safeStatus =
    filters.status && BED_STATUSES.includes(filters.status as BedStatus)
      ? (filters.status as BedStatus)
      : ''

  const filteredBeds = allBeds.filter((bed) => {
    if (filters.activeWardsOnly && !bed.ward_is_active) return false
    if (safeWardId && bed.ward_id !== safeWardId) return false
    if (safeStatus && bed.status !== safeStatus) return false

    if (safeSearch) {
      const matches =
        bed.bed_number.toLowerCase().includes(safeSearch) ||
        (bed.bed_type ?? '').toLowerCase().includes(safeSearch) ||
        bed.ward_name.toLowerCase().includes(safeSearch) ||
        bed.department_name.toLowerCase().includes(safeSearch) ||
        (bed.ward_floor ?? '').toLowerCase().includes(safeSearch)
      if (!matches) return false
    }

    return true
  })

  return {
    beds: filteredBeds,
    allBeds,
    wards: allWards,
    summary,
    filters: {
      search: (filters.search ?? '').trim().slice(0, 100),
      wardId: safeWardId,
      status: safeStatus,
    },
  }
}

// ─── Dashboard Summary Statistics ─────────────────────────────────────────────

export async function getWardAndBedDashboardStats(): Promise<HospitalBedSummary> {
  const { summary } = await loadRawWardAndBedData()
  return summary
}

// ─── Nurse Assigned Department Scope ──────────────────────────────────────────

export type NurseDepartmentScope = {
  canMutateAllWards: boolean
  assignedDepartmentId: string | null
  assignedDepartmentName: string | null
}

/**
 * Resolves the signed-in user's operational bed-mutation scope to match
 * public.update_bed_status in migration 022:
 * - ADMIN: permitted across all active wards
 * - NURSE: restricted strictly to active wards in their assigned active
 *   department (staff_profiles.department_id)
 */
export async function getNurseDepartmentScope(): Promise<NurseDepartmentScope> {
  const user = await getCurrentUser()

  if (!user) {
    return {
      canMutateAllWards: false,
      assignedDepartmentId: null,
      assignedDepartmentName: null,
    }
  }

  if (user.profile.role === 'ADMIN') {
    return {
      canMutateAllWards: true,
      assignedDepartmentId: null,
      assignedDepartmentName: null,
    }
  }

  if (user.profile.role !== 'NURSE') {
    return {
      canMutateAllWards: false,
      assignedDepartmentId: null,
      assignedDepartmentName: null,
    }
  }

  const supabase = await createClient()

  const { data: staffProfile } = await supabase
    .from('staff_profiles')
    .select('department_id')
    .eq('user_id', user.id)
    .maybeSingle()

  const departmentId = staffProfile?.department_id ?? null

  if (!departmentId) {
    return {
      canMutateAllWards: false,
      assignedDepartmentId: null,
      assignedDepartmentName: null,
    }
  }

  const { data: department } = await supabase
    .from('departments')
    .select('id, name, is_active')
    .eq('id', departmentId)
    .eq('is_active', true)
    .maybeSingle()

  if (!department) {
    return {
      canMutateAllWards: false,
      assignedDepartmentId: null,
      assignedDepartmentName: null,
    }
  }

  return {
    canMutateAllWards: false,
    assignedDepartmentId: department.id,
    assignedDepartmentName: department.name,
  }
}
