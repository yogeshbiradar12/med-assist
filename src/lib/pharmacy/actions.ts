'use server'

import { revalidatePath } from 'next/cache'

import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { getPharmacyRepository } from './repository'
import type {
  DispensePrescriptionInput,
  DispensePrescriptionResult,
  DispensingPrescriptionDetail,
} from './dispensing-types'
import type {
  CreateNearbyPickupRequestInput,
  ExpandEmergencyRadiusInput,
  PartnerStoreRespondInput,
  PartnerStoreUpdatePackingInput,
  PatientPickupOtpPreview,
} from './emf-hopping-types'
import type {
  CancelEmergencyRequestInput,
  CreateEmergencyRequestInput,
  CreateSupplierInput,
  CreateSupplierListingInput,
  EmergencyRequestDetail,
  ReceiveEmergencyProcurementInput,
  ReceiveEmergencyProcurementResult,
  RecordSupplierConfirmationInput,
  SupplierMedicineListing,
  SupplierWithCatalog,
  ToggleSupplierListingStatusInput,
  ToggleSupplierStatusInput,
  UpdateSupplierInput,
  UpdateSupplierListingInput,
} from './emf-types'
import {
  PharmacyRepositoryError,
  type AdjustStockInput,
  type CreateMedicineInput,
  type MedicineWithStockSummary,
  type PharmacyActorContext,
  type ReceiveStockInput,
  type StockMutationResult,
  type ToggleMedicineStatusInput,
  type UpdateMedicineInput,
} from './types'
import {
  adjustStockSchema,
  cancelEmergencyRequestSchema,
  createEmergencyRequestSchema,
  createMedicineSchema,
  createNearbyPickupRequestSchema,
  createSupplierListingSchema,
  createSupplierSchema,
  dispensePrescriptionSchema,
  expandEmergencyRadiusSchema,
  partnerStoreRespondSchema,
  partnerStoreUpdatePackingSchema,
  receiveEmergencyProcurementSchema,
  receiveStockSchema,
  recordSupplierConfirmationSchema,
  toggleMedicineStatusSchema,
  toggleSupplierListingStatusSchema,
  toggleSupplierStatusSchema,
  updateMedicineSchema,
  updateSupplierListingSchema,
  updateSupplierSchema,
} from './validations'

// ─── Action Result Type ───────────────────────────────────────────────────────

export type PharmacyMutationResult<T = MedicineWithStockSummary> = {
  success?: boolean
  data?: T
  error?: string
  fieldErrors?: Record<string, string>
}

// ─── Shared Authorization & Error Helpers ─────────────────────────────────────

async function requireAuthorizedPharmacyActor() {
  const user = await getCurrentUser()

  if (!user) {
    return {
      error: 'Please sign in to manage the pharmacy catalog.',
      actor: null,
    }
  }

  if (!PERMISSIONS.canDispense.includes(user.profile.role)) {
    return {
      error:
        'Unauthorized: only authorized pharmacy staff and administrators can modify the medicine catalog.',
      actor: null,
    }
  }

  return {
    error: null,
    actor: {
      userId: user.id,
      fullName: user.profile.full_name,
    },
  }
}

function extractFieldErrors(
  issues: { path: PropertyKey[]; message: string }[]
): Record<string, string> {
  const fieldErrors: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path[0]
    if (typeof key === 'string' && !fieldErrors[key]) {
      fieldErrors[key] = issue.message
    }
  }
  return fieldErrors
}

function mapRepositoryError(err: unknown): string {
  if (err instanceof PharmacyRepositoryError) {
    return err.message
  }
  return 'An unexpected error occurred while updating the medicine catalog.'
}

function revalidatePharmacyInventoryViews(
  prescriptionId?: string,
  emergencyRequestId?: string
) {
  revalidatePath('/dashboard/pharmacist/inventory')
  revalidatePath('/dashboard/pharmacist/dispensing')
  revalidatePath('/dashboard/pharmacist/suppliers')
  revalidatePath('/dashboard/pharmacist/emergency')
  if (prescriptionId) {
    revalidatePath(`/dashboard/pharmacist/dispensing/${prescriptionId}`)
  }
  if (emergencyRequestId) {
    revalidatePath(`/dashboard/pharmacist/emergency/${emergencyRequestId}`)
  }
  revalidatePath('/dashboard/pharmacist')
}

// ─── Create Medicine Action ───────────────────────────────────────────────────

export async function createMedicineAction(
  input: CreateMedicineInput
): Promise<PharmacyMutationResult> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const parsed = createMedicineSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please correct the highlighted fields and try again.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const created = await repo.createMedicine(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: created }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Update Medicine Action ───────────────────────────────────────────────────

export async function updateMedicineAction(
  input: UpdateMedicineInput
): Promise<PharmacyMutationResult> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const parsed = updateMedicineSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please correct the highlighted fields and try again.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.updateMedicine(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Toggle Medicine Active Status Action ─────────────────────────────────────

export async function toggleMedicineStatusAction(
  input: ToggleMedicineStatusInput
): Promise<PharmacyMutationResult> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const parsed = toggleMedicineStatusSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid medicine status update request.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.setMedicineActiveStatus(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Receive Stock Action ─────────────────────────────────────────────────────

export async function receiveStockAction(
  input: ReceiveStockInput
): Promise<PharmacyMutationResult<StockMutationResult>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const parsed = receiveStockSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please correct the highlighted stock receipt fields.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const result = await repo.receiveStock(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: result }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Adjust Stock Action ──────────────────────────────────────────────────────

export async function adjustStockAction(
  input: AdjustStockInput
): Promise<PharmacyMutationResult<StockMutationResult>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const parsed = adjustStockSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please correct the highlighted stock adjustment fields.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const result = await repo.adjustStock(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: result }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Atomic Prescription Dispensing Action ────────────────────────────────────

export async function dispensePrescriptionAction(
  input: DispensePrescriptionInput
): Promise<PharmacyMutationResult<DispensePrescriptionResult>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const parsed = dispensePrescriptionSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Please complete all required verification and approval fields before dispensing.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const result = await repo.dispensePrescription(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews(parsed.data.prescription_id)
    return { success: true, data: result }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Supplier Management Actions ──────────────────────────────────────────────

export async function createSupplierAction(
  input: CreateSupplierInput
): Promise<PharmacyMutationResult<SupplierWithCatalog>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = createSupplierSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid supplier details.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const created = await repo.createSupplier(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: created }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function updateSupplierAction(
  input: UpdateSupplierInput
): Promise<PharmacyMutationResult<SupplierWithCatalog>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = updateSupplierSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid supplier update.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.updateSupplier(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function toggleSupplierStatusAction(
  input: ToggleSupplierStatusInput
): Promise<PharmacyMutationResult<SupplierWithCatalog>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = toggleSupplierStatusSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid status request.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.setSupplierActiveStatus(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function createSupplierListingAction(
  input: CreateSupplierListingInput
): Promise<PharmacyMutationResult<SupplierMedicineListing>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = createSupplierListingSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid medicine listing.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const created = await repo.createSupplierListing(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: created }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function updateSupplierListingAction(
  input: UpdateSupplierListingInput
): Promise<PharmacyMutationResult<SupplierMedicineListing>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = updateSupplierListingSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid listing update.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.updateSupplierListing(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews()
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function toggleSupplierListingStatusAction(
  input: ToggleSupplierListingStatusInput
): Promise<PharmacyMutationResult<SupplierMedicineListing>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = toggleSupplierListingStatusSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid listing status.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.setSupplierListingActiveStatus(
      parsed.data,
      auth.actor
    )
    revalidatePharmacyInventoryViews()
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Emergency Medicine Finder & Procurement Actions ──────────────────────────

export async function createEmergencyRequestAction(
  input: CreateEmergencyRequestInput
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = createEmergencyRequestSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid emergency request.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const created = await repo.createEmergencyRequest(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews(
      created.linked_prescription_id ?? undefined,
      created.id
    )
    return { success: true, data: created }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function recordSupplierConfirmationAction(
  input: RecordSupplierConfirmationInput
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = recordSupplierConfirmationSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid supplier confirmation.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.recordSupplierConfirmation(
      parsed.data,
      auth.actor
    )
    revalidatePharmacyInventoryViews(
      updated.linked_prescription_id ?? undefined,
      updated.id
    )
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function receiveEmergencyProcurementAction(
  input: ReceiveEmergencyProcurementInput
): Promise<PharmacyMutationResult<ReceiveEmergencyProcurementResult>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = receiveEmergencyProcurementSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid procurement receipt.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const result = await repo.receiveEmergencyProcurement(
      parsed.data,
      auth.actor
    )
    revalidatePharmacyInventoryViews(
      result.request.linked_prescription_id ?? undefined,
      result.request.id
    )
    return { success: true, data: result }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function cancelEmergencyRequestAction(
  input: CancelEmergencyRequestInput
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = cancelEmergencyRequestSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid cancellation request.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.cancelEmergencyRequest(parsed.data, auth.actor)
    revalidatePharmacyInventoryViews(
      updated.linked_prescription_id ?? undefined,
      updated.id
    )
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Phase 05B: Preview Packing & Prescription Notification Actions ───────────

export async function startPrescriptionPackingAction(
  prescriptionId: string
): Promise<PharmacyMutationResult<DispensingPrescriptionDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const cleanId = prescriptionId.trim()
  if (!cleanId) return { error: 'Valid prescription ID is required.' }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const detail = await repo.startPrescriptionPacking(cleanId, auth.actor)
    revalidatePharmacyInventoryViews(cleanId)
    return { success: true, data: detail }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function completePrescriptionPackingAction(
  prescriptionId: string
): Promise<PharmacyMutationResult<DispensingPrescriptionDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const cleanId = prescriptionId.trim()
  if (!cleanId) return { error: 'Valid prescription ID is required.' }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const detail = await repo.completePrescriptionPacking(cleanId, auth.actor)
    revalidatePharmacyInventoryViews(cleanId)
    return { success: true, data: detail }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function markPrescriptionNotificationReadAction(
  notificationId: string
): Promise<PharmacyMutationResult<null>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    await repo.markPrescriptionNotificationRead(notificationId.trim())
    revalidatePharmacyInventoryViews()
    return { success: true, data: null }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function markAllPrescriptionNotificationsReadAction(): Promise<
  PharmacyMutationResult<null>
> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    await repo.markAllPrescriptionNotificationsRead()
    revalidatePharmacyInventoryViews()
    return { success: true, data: null }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

// ─── Phase 05C: Smart EMF Hopping & Partner Store Simulator Actions ───────────

async function requireAuthorizedAdminActor(): Promise<{
  actor?: PharmacyActorContext
  error?: string
}> {
  const user = await getCurrentUser()
  if (!user) {
    return { error: 'Authentication required. Please sign in again.' }
  }
  if (user.profile.role !== 'ADMIN') {
    return {
      error:
        'Unauthorized: Partner Medical Store Simulator actions are restricted to administrators.',
    }
  }
  return {
    actor: {
      userId: user.id,
      fullName: user.profile.full_name,
    },
  }
}

function revalidateEmfAndPartnerViews(
  prescriptionId?: string,
  emergencyRequestId?: string
) {
  revalidatePharmacyInventoryViews(prescriptionId, emergencyRequestId)
  revalidatePath('/dashboard/admin/partner-stores')
}

export async function createNearbyPickupRequestAction(
  input: CreateNearbyPickupRequestInput
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = createNearbyPickupRequestSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid nearby medical store pickup request.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const created = await repo.createNearbyPickupRequest(
      parsed.data,
      auth.actor
    )
    revalidateEmfAndPartnerViews(
      created.linked_prescription_id ?? undefined,
      created.id
    )
    return { success: true, data: created }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function reconcileEmergencyTimeoutAction(
  requestId: string
): Promise<PharmacyMutationResult<{ transitioned: number }>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const transitioned = await repo.reconcileEmergencyRequestTimeouts(
      requestId.trim()
    )
    if (transitioned > 0) {
      revalidateEmfAndPartnerViews(undefined, requestId.trim())
    }
    return { success: true, data: { transitioned } }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function simulateEmergencyOfferTimeoutAction(
  requestId: string
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const cleanId = requestId.trim()
  if (!cleanId) return { error: 'Valid emergency request ID is required.' }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.simulateEmergencyOfferTimeout(
      cleanId,
      auth.actor
    )
    revalidateEmfAndPartnerViews(
      updated.linked_prescription_id ?? undefined,
      updated.id
    )
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function expandEmergencySearchRadiusAction(
  input: ExpandEmergencyRadiusInput
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = expandEmergencyRadiusSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Invalid radius expansion request.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.expandEmergencySearchRadius(
      parsed.data,
      auth.actor
    )
    revalidateEmfAndPartnerViews(
      updated.linked_prescription_id ?? undefined,
      updated.id
    )
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function partnerStoreRespondAction(
  input: PartnerStoreRespondInput
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedAdminActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = partnerStoreRespondSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? 'Invalid partner store response.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.respondToPartnerStoreOffer(
      parsed.data,
      auth.actor
    )
    revalidateEmfAndPartnerViews(
      updated.linked_prescription_id ?? undefined,
      updated.id
    )
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function partnerStoreUpdatePackingAction(
  input: PartnerStoreUpdatePackingInput
): Promise<PharmacyMutationResult<EmergencyRequestDetail>> {
  const auth = await requireAuthorizedAdminActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = partnerStoreUpdatePackingSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid partner store packing update.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const updated = await repo.updatePartnerStorePackingStatus(
      parsed.data,
      auth.actor
    )
    revalidateEmfAndPartnerViews(
      updated.linked_prescription_id ?? undefined,
      updated.id
    )
    return { success: true, data: updated }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function getPatientPickupOtpPreviewAction(
  requestId: string
): Promise<PharmacyMutationResult<PatientPickupOtpPreview>> {
  const auth = await requireAuthorizedAdminActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const cleanId = requestId.trim()
  if (!cleanId) return { error: 'Valid emergency request ID is required.' }

  try {
    const repo = getPharmacyRepository(auth.actor.userId)
    const preview = await repo.getPatientPickupOtpPreview(cleanId)
    if (!preview) {
      return {
        error:
          'Patient/attendant pickup preview is not available for this request.',
      }
    }
    return { success: true, data: preview }
  } catch (err) {
    return { error: mapRepositoryError(err) }
  }
}

export async function verifyPrescriptionCollectionOtpAction(input: {
  prescription_id: string
  otp_code: string
  collector_type: 'PATIENT' | 'AUTHORIZED_ATTENDANT'
  collector_name?: string | null
}): Promise<PharmacyMutationResult<{ verified: boolean; reason: string }>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const rxId = input.prescription_id?.trim()
  const otp = input.otp_code?.trim()
  if (!rxId || !/^[0-9]{6}$/.test(otp)) {
    return { error: 'Enter a valid 6-digit collection OTP.' }
  }

  const { createClient } = await import('@/lib/supabase/server')
  const supabase = await createClient()
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{
      data: {
        verified?: boolean
        reason?: string
        attempts_remaining?: number
      } | null
      error: { message: string } | null
    }>
  }

  const { data, error } = await rpcClient.rpc(
    'verify_prescription_collection_otp',
    {
      p_prescription_id: rxId,
      p_submitted_otp_code: otp,
      p_collector_type: input.collector_type,
      p_collector_name: input.collector_name?.trim() || null,
    }
  )

  if (error) {
    return { error: error.message }
  }

  if (!data?.verified) {
    return {
      error: `OTP verification failed (${data?.reason ?? 'INVALID_OTP'}). Remaining attempts: ${data?.attempts_remaining ?? 0}.`,
    }
  }

  revalidatePath('/dashboard/pharmacist')
  revalidatePath('/dashboard/pharmacist/dispensing')
  revalidatePath(`/dashboard/pharmacist/dispensing/${rxId}`)
  revalidatePath('/dashboard/patient/prescriptions')
  return {
    success: true,
    data: { verified: true, reason: data.reason ?? 'OTP_VERIFIED' },
  }
}

export async function completePrescriptionHandoverAction(
  prescriptionId: string
): Promise<PharmacyMutationResult<{ completed: boolean; reason: string }>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const rxId = prescriptionId?.trim()
  if (!rxId) {
    return { error: 'Valid prescription ID is required.' }
  }

  const { createClient } = await import('@/lib/supabase/server')
  const supabase = await createClient()
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{
      data: {
        completed?: boolean
        reason?: string
        outstanding_balance?: number
      } | null
      error: { message: string } | null
    }>
  }

  const { data, error } = await rpcClient.rpc(
    'complete_prescription_handover',
    { p_prescription_id: rxId }
  )

  if (error) {
    return { error: error.message }
  }

  if (!data?.completed) {
    const detail =
      data?.reason === 'UNPAID_INVOICE' &&
      typeof data.outstanding_balance === 'number'
        ? `Full payment is required before physical handover (outstanding balance: ₹${data.outstanding_balance.toFixed(2)}).`
        : data?.reason === 'INVOICE_REQUIRED'
          ? 'An issued and fully paid hospital invoice is required before physical handover.'
          : data?.reason === 'OTP_VERIFICATION_REQUIRED'
            ? 'Verify the patient collection OTP before physical handover.'
            : `Physical handover could not be completed (${data?.reason ?? 'BLOCKED'}).`
    return { error: detail }
  }

  revalidatePath('/dashboard/pharmacist')
  revalidatePath('/dashboard/pharmacist/dispensing')
  revalidatePath(`/dashboard/pharmacist/dispensing/${rxId}`)
  revalidatePath('/dashboard/patient/prescriptions')
  return {
    success: true,
    data: { completed: true, reason: data.reason ?? 'HANDED_OVER' },
  }
}

export async function recordPharmacyCounterPaymentAction(input: {
  prescription_id: string
  invoice_id: string
  amount: number
  payment_method: 'CASH' | 'UPI' | 'CARD'
  reference_number?: string | null
  notes?: string | null
}): Promise<
  PharmacyMutationResult<{
    payment_id: string
    invoice_status: string
    outstanding_balance: number
  }>
> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const rxId = input.prescription_id?.trim()
  const invId = input.invoice_id?.trim()
  const amount = Number(input.amount)
  if (!rxId || !invId || !Number.isFinite(amount) || amount <= 0) {
    return { error: 'Enter a valid positive payment amount.' }
  }
  if (!['CASH', 'UPI', 'CARD'].includes(input.payment_method)) {
    return { error: 'Select a valid payment method (CASH, UPI, or CARD).' }
  }

  const { randomUUID } = await import('node:crypto')
  const { createClient } = await import('@/lib/supabase/server')
  const supabase = await createClient()
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{
      data: {
        payment_id?: string
        invoice_status?: string
        outstanding_balance?: number
      } | null
      error: { message: string } | null
    }>
  }

  const idempotencyKey = `rxpay:${rxId.slice(0, 8)}:${randomUUID().slice(0, 12)}`
  const { data, error } = await rpcClient.rpc('record_invoice_payment', {
    p_invoice_id: invId,
    p_amount: Math.round(amount * 100) / 100,
    p_payment_method: input.payment_method,
    p_idempotency_key: idempotencyKey,
    p_reference_number: input.reference_number?.trim() || null,
    p_notes: input.notes?.trim() || 'Pharmacy counter payment',
  })

  if (error) {
    return { error: error.message }
  }

  revalidatePath('/dashboard/pharmacist')
  revalidatePath('/dashboard/pharmacist/dispensing')
  revalidatePath(`/dashboard/pharmacist/dispensing/${rxId}`)
  revalidatePath('/dashboard/billing')
  revalidatePath('/dashboard/billing/invoices')
  revalidatePath(`/dashboard/billing/invoices/${invId}`)
  revalidatePath('/dashboard/billing/payments')
  revalidatePath('/dashboard/patient/prescriptions')
  revalidatePath(`/dashboard/patient/prescriptions/${rxId}`)
  revalidatePath('/dashboard/patient/invoices')
  revalidatePath(`/dashboard/patient/invoices/${invId}`)
  revalidatePath('/dashboard/patient/payments')

  return {
    success: true,
    data: {
      payment_id: data?.payment_id ?? '',
      invoice_status: data?.invoice_status ?? 'PAID',
      outstanding_balance: Number(data?.outstanding_balance ?? 0),
    },
  }
}

export async function generatePharmacyDispensingInvoiceAction(
  prescriptionId: string
): Promise<PharmacyMutationResult<{ invoice_id: string }>> {
  const auth = await requireAuthorizedPharmacyActor()
  if (auth.error || !auth.actor) {
    return { error: auth.error ?? 'Unauthorized' }
  }

  const rxId = prescriptionId?.trim()
  if (!rxId) {
    return { error: 'Valid prescription ID is required.' }
  }

  const { createClient } = await import('@/lib/supabase/server')
  const supabase = await createClient()
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{
      data: string | null
      error: { message: string } | null
    }>
  }

  const { data, error } = await rpcClient.rpc(
    'generate_invoice_from_dispensing',
    {
      p_prescription_id: rxId,
      p_discount: 0,
      p_tax: 0,
      p_due_date: null,
      p_notes: 'Pharmacy counter dispensing invoice',
    }
  )

  if (error || !data) {
    return {
      error:
        error?.message ??
        'Unable to generate pharmacy invoice. Ensure dispensing is complete.',
    }
  }

  revalidatePath('/dashboard/pharmacist')
  revalidatePath('/dashboard/pharmacist/dispensing')
  revalidatePath(`/dashboard/pharmacist/dispensing/${rxId}`)
  revalidatePath('/dashboard/billing')
  revalidatePath('/dashboard/billing/dispensing')
  revalidatePath('/dashboard/billing/invoices')
  revalidatePath(`/dashboard/billing/invoices/${data}`)
  revalidatePath('/dashboard/patient/prescriptions')
  revalidatePath(`/dashboard/patient/prescriptions/${rxId}`)
  revalidatePath('/dashboard/patient/invoices')
  revalidatePath(`/dashboard/patient/invoices/${data}`)

  return { success: true, data: { invoice_id: data } }
}
