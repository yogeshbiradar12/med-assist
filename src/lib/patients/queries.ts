import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'

export const PATIENT_PAGE_SIZE = 10

export async function getPatients(
  search = '',
  page = 1
) {
  // Verify active user and role
  const user = await getCurrentUser()

  if (
    !user ||
    !PERMISSIONS.canReadPatients.includes(
      user.profile.role
    )
  ) {
    throw new Error('Patient directory access denied.')
  }

  // Validate search input
  const safeSearch = search.trim().slice(0, 100)

  if (
    safeSearch &&
    !/^[\p{L}\p{M}\p{N} .+'-]+$/u.test(safeSearch)
  ) {
    throw new Error('Invalid patient search.')
  }

  // Validate pagination
  const safePage =
    Number.isSafeInteger(page) && page > 0
      ? Math.min(page, 10000)
      : 1

  const from = (safePage - 1) * PATIENT_PAGE_SIZE
  const to = from + PATIENT_PAGE_SIZE - 1

  const supabase = await createClient()

  // Select only fields required by the directory
  let query = supabase
    .from('patients')
    .select(
      `
        id,
        mrn,
        full_name,
        date_of_birth,
        gender,
        blood_group,
        phone,
        created_at
      `,
      { count: 'exact' }
    )

  // Search by name, MRN or phone
  if (safeSearch) {
    query = query.or(
      `full_name.ilike.%${safeSearch}%,` +
      `mrn.ilike.%${safeSearch}%,` +
      `phone.ilike.%${safeSearch}%`
    )
  }

  // Stable sorting and server-side pagination
  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to)

  if (error) {
    console.error('Patient directory query failed.')

    throw new Error('Unable to load patients.')
  }

  const total = count ?? 0

  return {
    patients: data ?? [],
    total,
    page: safePage,
    pageSize: PATIENT_PAGE_SIZE,
    totalPages: Math.max(
      1,
      Math.ceil(total / PATIENT_PAGE_SIZE)
    ),
    search: safeSearch,
  }
}
export async function getPatientById(patientId: string) {
  // Verify authenticated and active user
  const user = await getCurrentUser()

  if (
    !user ||
    !PERMISSIONS.canReadPatients.includes(
      user.profile.role
    )
  ) {
    throw new Error('Patient access denied.')
  }

  // Validate patient UUID
  const validId =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  if (!validId.test(patientId)) {
    return null
  }

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('patients')
    .select(`
      id,
      mrn,
      full_name,
      date_of_birth,
      gender,
      blood_group,
      phone,
      email,
      address,
      emergency_contact_name,
      emergency_contact_phone,
      allergies,
      created_at,
      updated_at
    `)
    .eq('id', patientId)
    .maybeSingle()

  if (error) {
    console.error('Patient details query failed.')

    throw new Error('Unable to load patient details.')
  }

  return data
}