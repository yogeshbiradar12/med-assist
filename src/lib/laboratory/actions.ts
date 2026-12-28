'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  createLabOrderSchema,
  labTestCatalogSchema,
  recordLabResultSchema,
  updateLabOrderStatusSchema,
  updateLabTestCatalogSchema,
} from './validations'

// ─── Result Types ─────────────────────────────────────────────────────────────

export type LabActionResult = {
  success?: boolean
  error?: string
  recordId?: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function revalidateLabViews(options?: {
  encounterId?: string
  labOrderId?: string
}) {
  revalidatePath('/dashboard/lab')
  revalidatePath('/dashboard/lab/orders')
  revalidatePath('/dashboard/lab/results')
  revalidatePath('/dashboard/lab/tests')
  revalidatePath('/dashboard/doctor')
  revalidatePath('/dashboard/doctor/lab-orders')
  revalidatePath('/dashboard/doctor/lab-orders/new')
  revalidatePath('/dashboard/doctor/encounters')
  if (options?.encounterId) {
    revalidatePath(`/dashboard/doctor/encounters/${options.encounterId}`)
  }
  if (options?.labOrderId) {
    revalidatePath(`/dashboard/lab/orders/${options.labOrderId}`)
    revalidatePath(`/dashboard/doctor/lab-orders/${options.labOrderId}`)
  }
}

function mapLabError(error: { code?: string; message?: string }): string {
  const message = error.message ?? ''

  if (error.code === '42501') {
    if (message.includes('Only authorized doctors')) {
      return 'Only authorized doctors can create clinical laboratory orders.'
    }
    if (message.includes('Only authorized laboratory staff')) {
      return 'Only authorized laboratory technologists can record or finalize lab results.'
    }
    if (message.includes('Only administrators')) {
      return 'Only administrators can add or edit laboratory catalog tests.'
    }
    return 'You do not have permission to perform this laboratory operation.'
  }

  if (error.code === '23505') {
    if (message.includes('Duplicate laboratory order')) {
      return 'An identical laboratory order was just submitted for this encounter. Review existing orders before submitting again.'
    }
    if (message.includes('already been finalized')) {
      return 'This test result has already been finalized and cannot be overwritten.'
    }
    if (message.includes('lab_tests_code_key') || message.includes('code')) {
      return 'A laboratory test with that code already exists in the catalog.'
    }
    return 'A duplicate laboratory record already exists.'
  }

  if (error.code === 'P0002') {
    if (message.includes('laboratory test')) {
      return 'One of the selected laboratory tests could not be found in the catalog.'
    }
    if (message.includes('result')) {
      return 'The selected laboratory test result record could not be found.'
    }
    if (message.includes('order')) {
      return 'The requested laboratory order could not be found.'
    }
    return 'The selected clinical record could not be found.'
  }

  if (
    message.includes('open clinical encounter') ||
    message.includes('discharged or transferred admission') ||
    message.includes('currently inactive') ||
    message.includes('Duplicate laboratory test') ||
    message.includes('Patient does not match') ||
    message.includes('Cancelled laboratory orders') ||
    message.includes('Completed laboratory orders') ||
    message.includes('Only pending') ||
    message.includes('All ordered tests must have finalized results') ||
    message.includes('Cannot record results for a cancelled') ||
    message.includes('Cannot modify results on a completed') ||
    message.includes('Finalized laboratory results') ||
    message.includes('Result value must be') ||
    message.includes('Test code must be') ||
    message.includes('Test name must be') ||
    message.includes('Cannot modify test name, code, unit, or reference range') ||
    message.includes('Laboratory order does not match') ||
    message.includes('Laboratory result records do not match') ||
    message.includes('Catalog price must be') ||
    message.includes('Turnaround time must be') ||
    message.includes('changed concurrently')
  ) {
    return message
  }

  return 'Unable to complete the laboratory operation. Ensure migration 027 is applied and try again.'
}

// ─── 1. Create Laboratory Order (DOCTOR Only) ─────────────────────────────────

export async function createLabOrderAction(
  formData: FormData
): Promise<LabActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to order laboratory tests.' }
  }

  if (!PERMISSIONS.canOrderLabTests.includes(user.profile.role)) {
    return {
      error:
        'Only authorized doctors can order laboratory tests. Administrator accounts have read-only oversight.',
    }
  }

  const rawTestIds = formData.get('test_ids_json')
  let parsedTestIds: unknown = []

  if (typeof rawTestIds === 'string' && rawTestIds.trim()) {
    try {
      parsedTestIds = JSON.parse(rawTestIds)
    } catch {
      return { error: 'Invalid test selection payload. Please try again.' }
    }
  }

  const parsed = createLabOrderSchema.safeParse({
    encounter_id: formData.get('encounter_id'),
    patient_id: formData.get('patient_id') ?? '',
    test_ids: parsedTestIds,
    notes: formData.get('notes') ?? '',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please select an encounter and at least one laboratory test.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_lab_order', {
    p_encounter_id: input.encounter_id,
    p_test_ids: input.test_ids,
    p_notes: input.notes,
    p_patient_id: input.patient_id ?? null,
  })

  if (error || !data) {
    if (error) {
      console.error('Create lab order failed:', { code: error.code })
      return { error: mapLabError(error) }
    }
    return { error: 'Unable to confirm laboratory order creation.' }
  }

  revalidateLabViews({
    encounterId: input.encounter_id,
    labOrderId: data,
  })

  return {
    success: true,
    recordId: data,
  }
}

// ─── 2. Update Laboratory Order Status (LAB_STAFF / Ordering DOCTOR Cancel) ───

export async function updateLabOrderStatusAction(
  formData: FormData
): Promise<LabActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to update laboratory orders.' }
  }

  const parsed = updateLabOrderStatusSchema.safeParse({
    lab_order_id: formData.get('lab_order_id'),
    status: formData.get('status'),
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid laboratory order status request.',
    }
  }

  const input = parsed.data
  const isLabStaff = PERMISSIONS.canProcessLabOrders.includes(user.profile.role)
  const isDoctorCancel =
    PERMISSIONS.canOrderLabTests.includes(user.profile.role) &&
    input.status === 'CANCELLED'

  if (!isLabStaff && !isDoctorCancel) {
    return {
      error: 'You do not have permission to change this laboratory order status.',
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('update_lab_order_status', {
    p_lab_order_id: input.lab_order_id,
    p_status: input.status,
  })

  if (error || !data) {
    if (error) {
      console.error('Update lab order status failed:', { code: error.code })
      return { error: mapLabError(error) }
    }
    return { error: 'Unable to update laboratory order status.' }
  }

  revalidateLabViews({ labOrderId: data })

  return {
    success: true,
    recordId: data,
  }
}

// ─── 3. Record / Finalize Laboratory Result (LAB_STAFF Only) ──────────────────

export async function recordLabResultAction(
  formData: FormData
): Promise<LabActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to record laboratory results.' }
  }

  if (!PERMISSIONS.canProcessLabOrders.includes(user.profile.role)) {
    return {
      error:
        'Only authorized laboratory technologists can record or finalize test results.',
    }
  }

  const finalizeRaw = formData.get('finalize')
  const finalize = finalizeRaw === 'true' || finalizeRaw === '1'

  const parsed = recordLabResultSchema.safeParse({
    lab_result_id: formData.get('lab_result_id'),
    value: formData.get('value'),
    status: formData.get('status'),
    unit: formData.get('unit') ?? '',
    notes: formData.get('notes') ?? '',
    finalize,
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please complete the required test result fields.',
    }
  }

  const input = parsed.data
  const labOrderId = String(formData.get('lab_order_id') ?? '').trim() || undefined
  const encounterId = String(formData.get('encounter_id') ?? '').trim() || undefined

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('record_lab_result', {
    p_lab_result_id: input.lab_result_id,
    p_value: input.value,
    p_status: input.status,
    p_unit: input.unit,
    p_notes: input.notes,
    p_finalize: input.finalize,
  })

  if (error || !data) {
    if (error) {
      console.error('Record lab result failed:', { code: error.code })
      return { error: mapLabError(error) }
    }
    return { error: 'Unable to save laboratory test result.' }
  }

  revalidateLabViews({ labOrderId, encounterId })

  return {
    success: true,
    recordId: data,
  }
}

// ─── 4. Create / Update Laboratory Catalog Test (ADMIN Only) ──────────────────

export async function createLabTestAction(
  formData: FormData
): Promise<LabActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to manage the laboratory test catalog.' }
  }

  if (!PERMISSIONS.canManageLabCatalog.includes(user.profile.role)) {
    return {
      error: 'Only administrators can add tests to the laboratory catalog.',
    }
  }

  const parsed = labTestCatalogSchema.safeParse({
    name: formData.get('name'),
    code: formData.get('code'),
    category: formData.get('category'),
    price: formData.get('price'),
    description: formData.get('description') ?? '',
    unit: formData.get('unit') ?? '',
    normal_range: formData.get('normal_range') ?? '',
    turnaround_hours: formData.get('turnaround_hours') ?? '',
    is_active: formData.get('is_active') !== 'false',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please check the laboratory test catalog fields.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('create_lab_test', {
    p_name: input.name,
    p_code: input.code,
    p_category: input.category,
    p_price: input.price,
    p_description: input.description,
    p_unit: input.unit,
    p_normal_range: input.normal_range,
    p_turnaround_hours: input.turnaround_hours,
    p_is_active: input.is_active,
  })

  if (error || !data) {
    if (error) {
      console.error('Create lab test failed:', { code: error.code })
      return { error: mapLabError(error) }
    }
    return { error: 'Unable to add laboratory test to catalog.' }
  }

  revalidateLabViews()

  return {
    success: true,
    recordId: data,
  }
}

export async function updateLabTestAction(
  formData: FormData
): Promise<LabActionResult> {
  const user = await getCurrentUser()

  if (!user) {
    return { error: 'Please sign in to manage the laboratory test catalog.' }
  }

  if (!PERMISSIONS.canManageLabCatalog.includes(user.profile.role)) {
    return {
      error: 'Only administrators can edit laboratory catalog tests.',
    }
  }

  const parsed = updateLabTestCatalogSchema.safeParse({
    test_id: formData.get('test_id'),
    name: formData.get('name'),
    code: formData.get('code'),
    category: formData.get('category'),
    price: formData.get('price'),
    description: formData.get('description') ?? '',
    unit: formData.get('unit') ?? '',
    normal_range: formData.get('normal_range') ?? '',
    turnaround_hours: formData.get('turnaround_hours') ?? '',
    is_active: formData.get('is_active') === 'true',
  })

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please check the laboratory test catalog fields.',
    }
  }

  const input = parsed.data
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('update_lab_test', {
    p_test_id: input.test_id,
    p_name: input.name,
    p_code: input.code,
    p_category: input.category,
    p_price: input.price,
    p_description: input.description,
    p_unit: input.unit,
    p_normal_range: input.normal_range,
    p_turnaround_hours: input.turnaround_hours,
    p_is_active: input.is_active,
  })

  if (error || !data) {
    if (error) {
      console.error('Update lab test failed:', { code: error.code })
      return { error: mapLabError(error) }
    }
    return { error: 'Unable to update laboratory test.' }
  }

  revalidateLabViews()

  return {
    success: true,
    recordId: data,
  }
}
