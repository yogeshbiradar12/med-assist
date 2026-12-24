'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import type { BedStatus } from '@/types/database'
import {
  createBedSchema,
  createWardSchema,
  updateBedSchema,
  updateBedStatusSchema,
  updateWardSchema,
} from './validations'

// ─── Result Types ─────────────────────────────────────────────────────────────

export type WardMutationResult = {
  success?: boolean
  error?: string
  wardId?: string
}

export type BedMutationResult = {
  success?: boolean
  error?: string
  bedId?: string
  status?: BedStatus
}

// ─── Shared Helpers ───────────────────────────────────────────────────────────

function revalidateWardAndBedViews() {
  revalidatePath('/dashboard/admin')
  revalidatePath('/dashboard/admin/wards')
  revalidatePath('/dashboard/receptionist')
  revalidatePath('/dashboard/receptionist/beds')
  revalidatePath('/dashboard/nurse')
  revalidatePath('/dashboard/nurse/wards')
}

function mapWardError(error: { code?: string; message?: string }): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    return 'You do not have permission to manage wards.'
  }

  if (error.code === 'P0002' || message.includes('Ward not found')) {
    return 'The selected ward could not be found.'
  }

  if (
    error.code === '23505' ||
    message.includes('ward with this name already exists')
  ) {
    return 'A ward with this name already exists in the selected department.'
  }

  if (message.includes('cannot be less than the number of beds')) {
    return 'Total bed capacity cannot be lower than the number of beds already configured in this ward.'
  }

  if (message.includes('Cannot deactivate a ward')) {
    return 'Cannot deactivate a ward that currently has occupied beds or active admissions.'
  }

  if (message.includes('Selected department is invalid or inactive')) {
    return 'Please choose an active hospital department.'
  }

  if (message.includes('Ward name must be')) {
    return 'Ward name must be between 2 and 100 characters.'
  }

  if (message.includes('Total bed capacity must be')) {
    return 'Total bed capacity must be between 1 and 500.'
  }

  return 'Unable to save ward details. Ensure migration 022 is applied and try again.'
}

function mapBedError(error: { code?: string; message?: string }): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    return 'Permission denied. Nurses may only update operational bed status for active wards in their assigned department.'
  }

  if (error.code === 'P0002') {
    if (message.includes('Ward not found')) {
      return 'The selected ward could not be found.'
    }
    return 'The selected bed could not be found.'
  }

  if (
    error.code === '23505' ||
    message.includes('bed with this number already exists')
  ) {
    return 'A bed with this number already exists in the selected ward.'
  }

  if (message.includes('Ward bed capacity reached')) {
    return 'This ward has reached its declared bed capacity. Increase the ward total beds before adding another bed.'
  }

  if (message.includes('Cannot add beds to an inactive ward')) {
    return 'Cannot add beds to an inactive ward. Activate the ward first.'
  }

  if (message.includes('manually created as occupied')) {
    return 'Beds cannot be manually created as occupied. Use Available, Reserved, or Maintenance.'
  }

  if (message.includes('only become occupied through a patient admission')) {
    return 'Beds can only become occupied through a patient admission.'
  }

  if (message.includes('occupied bed or a bed with an active admission')) {
    return 'Occupied beds or beds with an active admission cannot be changed manually. Use the discharge or transfer workflow.'
  }

  if (message.includes('inactive ward')) {
    return 'Cannot mark a bed available or reserved while its ward is inactive.'
  }

  if (message.includes('Invalid bed status transition')) {
    return 'This bed status change is not permitted from the current state.'
  }

  if (message.includes('already in the selected status')) {
    return 'This bed is already in the selected status.'
  }

  return 'Unable to save bed update. Ensure migration 022 is applied and try again.'
}

// ─── Create Ward (ADMIN only) ─────────────────────────────────────────────────

export async function createWardAction(
  formData: FormData
): Promise<WardMutationResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to create a ward.' }
  }

  if (!PERMISSIONS.canManageWards.includes(user.profile.role)) {
    return { error: 'Only administrators can create hospital wards.' }
  }

  const parsed = createWardSchema.safeParse({
    name: formData.get('name'),
    department_id: formData.get('department_id'),
    ward_type: formData.get('ward_type'),
    total_beds: formData.get('total_beds'),
    floor: formData.get('floor') ?? '',
    is_active: formData.get('is_active') !== 'false',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Please enter valid ward details.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_ward', {
    p_name: input.name,
    p_department_id: input.department_id,
    p_ward_type: input.ward_type.toUpperCase(),
    p_total_beds: input.total_beds,
    p_floor: input.floor?.trim() ? input.floor.trim() : null,
    p_is_active: input.is_active,
  })

  if (error || !data) {
    if (error) {
      console.error('Ward creation failed:', { code: error.code })
      return { error: mapWardError(error) }
    }
    return { error: 'Unable to confirm ward creation. Please refresh.' }
  }

  revalidateWardAndBedViews()

  return {
    success: true,
    wardId: data,
  }
}

// ─── Update Ward (ADMIN only) ─────────────────────────────────────────────────

export async function updateWardAction(
  formData: FormData
): Promise<WardMutationResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to edit a ward.' }
  }

  if (!PERMISSIONS.canManageWards.includes(user.profile.role)) {
    return { error: 'Only administrators can edit hospital wards.' }
  }

  const parsed = updateWardSchema.safeParse({
    ward_id: formData.get('ward_id'),
    name: formData.get('name'),
    department_id: formData.get('department_id'),
    ward_type: formData.get('ward_type'),
    total_beds: formData.get('total_beds'),
    floor: formData.get('floor') ?? '',
    is_active: formData.get('is_active') === 'true',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Please enter valid ward details.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('update_ward', {
    p_ward_id: input.ward_id,
    p_name: input.name,
    p_department_id: input.department_id,
    p_ward_type: input.ward_type.toUpperCase(),
    p_total_beds: input.total_beds,
    p_floor: input.floor?.trim() ? input.floor.trim() : null,
    p_is_active: input.is_active,
  })

  if (error || !data) {
    if (error) {
      console.error('Ward update failed:', { code: error.code })
      return { error: mapWardError(error) }
    }
    return { error: 'Unable to confirm ward update. Please refresh.' }
  }

  revalidateWardAndBedViews()

  return {
    success: true,
    wardId: data,
  }
}

// ─── Create Bed (ADMIN only) ──────────────────────────────────────────────────

export async function createBedAction(
  formData: FormData
): Promise<BedMutationResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to add a bed.' }
  }

  if (!PERMISSIONS.canManageWards.includes(user.profile.role)) {
    return { error: 'Only administrators can add hospital beds.' }
  }

  const rawStatus = formData.get('status')
  if (rawStatus === 'OCCUPIED') {
    return {
      error:
        'Beds cannot be manually created as occupied. Use Available, Reserved, or Maintenance.',
    }
  }

  const parsed = createBedSchema.safeParse({
    ward_id: formData.get('ward_id'),
    bed_number: formData.get('bed_number'),
    bed_type: formData.get('bed_type') ?? '',
    status: rawStatus || 'AVAILABLE',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Please enter valid bed details.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_bed', {
    p_ward_id: input.ward_id,
    p_bed_number: input.bed_number.toUpperCase(),
    p_bed_type: input.bed_type?.trim()
      ? input.bed_type.trim().toUpperCase()
      : null,
    p_status: input.status,
  })

  if (error || !data) {
    if (error) {
      console.error('Bed creation failed:', { code: error.code })
      return { error: mapBedError(error) }
    }
    return { error: 'Unable to confirm bed creation. Please refresh.' }
  }

  revalidateWardAndBedViews()

  return {
    success: true,
    bedId: data,
    status: input.status,
  }
}

// ─── Update Bed Details (ADMIN only) ──────────────────────────────────────────

export async function updateBedAction(
  formData: FormData
): Promise<BedMutationResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to edit bed details.' }
  }

  if (!PERMISSIONS.canManageWards.includes(user.profile.role)) {
    return { error: 'Only administrators can edit bed details.' }
  }

  const parsed = updateBedSchema.safeParse({
    bed_id: formData.get('bed_id'),
    bed_number: formData.get('bed_number'),
    bed_type: formData.get('bed_type') ?? '',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Please enter valid bed details.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('update_bed', {
    p_bed_id: input.bed_id,
    p_bed_number: input.bed_number.toUpperCase(),
    p_bed_type: input.bed_type?.trim()
      ? input.bed_type.trim().toUpperCase()
      : null,
  })

  if (error || !data) {
    if (error) {
      console.error('Bed update failed:', { code: error.code })
      return { error: mapBedError(error) }
    }
    return { error: 'Unable to confirm bed update. Please refresh.' }
  }

  revalidateWardAndBedViews()

  return {
    success: true,
    bedId: data,
  }
}

// ─── Update Operational Bed Status (ADMIN and NURSE only) ─────────────────────

export async function updateBedStatusAction(input: {
  bedId: string
  status: BedStatus
}): Promise<BedMutationResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to update bed status.' }
  }

  if (!PERMISSIONS.canUpdateOperationalBedStatus.includes(user.profile.role)) {
    return {
      error: 'You do not have permission to update operational bed status.',
    }
  }

  if (input.status === 'OCCUPIED') {
    return {
      error:
        'Beds cannot be manually marked as occupied. Occupied status is managed by patient admission.',
    }
  }

  const parsed = updateBedStatusSchema.safeParse({
    bed_id: input.bedId,
    status: input.status,
  })

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid bed status update.',
    }
  }

  const supabase = await createClient()

  const { data, error } = await supabase.rpc('update_bed_status', {
    p_bed_id: parsed.data.bed_id,
    p_status: parsed.data.status,
  })

  if (error || !data) {
    if (error) {
      console.error('Bed status update failed:', { code: error.code })
      return { error: mapBedError(error) }
    }
    return { error: 'Unable to confirm bed status update. Please refresh.' }
  }

  revalidateWardAndBedViews()

  return {
    success: true,
    bedId: data,
    status: parsed.data.status,
  }
}
