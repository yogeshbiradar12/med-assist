import type { InventoryBatch, Medicine } from '@/types/database'
import type {
  ActiveIngredientSpec,
  AlternativeMedicineSuggestion,
  BatchAllocationSlice,
  FefoAllocationPlan,
  PreviewFormulationMetadata,
  PreviewPrescriberApprovalRecord,
} from './dispensing-types'
import { getTodayISTDate, isBatchExpired } from './utils'

// ─── FEFO Batch Allocation Engine ─────────────────────────────────────────────

/**
 * Computes a First Expiry, First Out (FEFO) batch allocation plan for a medicine.
 *
 * Rules:
 * - Inactive medicines yield 0 allocatable stock.
 * - Expired batches (IST) and zero-quantity batches are excluded.
 * - Allocates across multiple eligible batches ordered by earliest expiry_date,
 *   then earliest received_at, then batch id.
 * - Never allocates more than requiredQuantity or produces negative stock.
 */
export function computeFefoAllocation(
  medicine: Pick<Medicine, 'id' | 'is_active'> | undefined,
  batches: InventoryBatch[],
  requiredQuantity: number,
  todayIST: string = getTodayISTDate()
): FefoAllocationPlan {
  const safeRequired = Math.max(0, Math.floor(requiredQuantity))

  if (!medicine || !medicine.is_active) {
    return {
      medicine_id: medicine?.id ?? '',
      required_quantity: safeRequired,
      total_usable_available: 0,
      allocated_total: 0,
      shortage_quantity: safeRequired,
      is_fulfilled: safeRequired === 0,
      slices: [],
    }
  }

  const eligibleBatches = batches
    .filter(
      (b) =>
        b.medicine_id === medicine.id &&
        b.quantity > 0 &&
        !isBatchExpired(b.expiry_date, todayIST)
    )
    .sort((a, b) => {
      const expDiff = a.expiry_date.localeCompare(b.expiry_date)
      if (expDiff !== 0) return expDiff
      const rcvDiff = a.received_at.localeCompare(b.received_at)
      if (rcvDiff !== 0) return rcvDiff
      return a.id.localeCompare(b.id)
    })

  const totalUsable = eligibleBatches.reduce((sum, b) => sum + b.quantity, 0)
  const slices: BatchAllocationSlice[] = []
  let remainingNeeded = safeRequired

  for (const batch of eligibleBatches) {
    if (remainingNeeded <= 0) break
    const take = Math.min(batch.quantity, remainingNeeded)
    if (take <= 0) continue

    slices.push({
      batch_id: batch.id,
      batch_number: batch.batch_number,
      expiry_date: batch.expiry_date,
      allocated_quantity: take,
      available_before: batch.quantity,
      remaining_after: batch.quantity - take,
      selling_price: batch.selling_price,
    })

    remainingNeeded -= take
  }

  const allocatedTotal = safeRequired - remainingNeeded
  return {
    medicine_id: medicine.id,
    required_quantity: safeRequired,
    total_usable_available: totalUsable,
    allocated_total: allocatedTotal,
    shortage_quantity: Math.max(0, remainingNeeded),
    is_fulfilled: remainingNeeded === 0,
    slices,
  }
}

// ─── Deterministic Formulation Equivalence Matcher ────────────────────────────

function normalizeToken(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

function canonicalizeIngredients(
  specs: readonly ActiveIngredientSpec[]
): string[] {
  return specs
    .map(
      (item) =>
        `${normalizeToken(item.ingredient)}::${normalizeToken(item.strength)}`
    )
    .sort()
}

/**
 * Deterministic rule-based formulation equivalence check.
 * Fails closed whenever either medicine lacks verified formulation metadata.
 *
 * Requires exact match on:
 * - Full active ingredient composition (rejects single vs combination mismatches)
 * - Strength
 * - Dosage form
 * - Administration route
 * - Release mechanism
 * - Dispensing unit
 */
export function areFormulationsVerifiedEquivalent(
  original: PreviewFormulationMetadata | undefined,
  candidate: PreviewFormulationMetadata | undefined
): boolean {
  if (!original || !candidate) return false
  if (!original.is_verified || !candidate.is_verified) return false
  if (
    original.active_ingredients.length === 0 ||
    candidate.active_ingredients.length === 0
  ) {
    return false
  }

  if (
    normalizeToken(original.strength) !== normalizeToken(candidate.strength) ||
    normalizeToken(original.dosage_form) !==
      normalizeToken(candidate.dosage_form) ||
    normalizeToken(original.administration_route) !==
      normalizeToken(candidate.administration_route) ||
    normalizeToken(original.release_mechanism) !==
      normalizeToken(candidate.release_mechanism) ||
    normalizeToken(original.dispensing_unit) !==
      normalizeToken(candidate.dispensing_unit)
  ) {
    return false
  }

  const origIngredients = canonicalizeIngredients(original.active_ingredients)
  const candIngredients = canonicalizeIngredients(candidate.active_ingredients)

  if (origIngredients.length !== candIngredients.length) {
    return false
  }

  for (let i = 0; i < origIngredients.length; i++) {
    if (origIngredients[i] !== candIngredients[i]) {
      return false
    }
  }

  return true
}

// ─── Smart Medicine Alternative Finder ────────────────────────────────────────

export function findVerifiedGenericAlternatives(params: {
  prescriptionId: string
  prescriptionItemId: string
  originalMedicine: Medicine | undefined
  requiredQuantity: number
  allMedicines: Medicine[]
  allBatches: InventoryBatch[]
  formulationByMedicineId: Record<string, PreviewFormulationMetadata>
  previewApprovals: PreviewPrescriberApprovalRecord[]
  todayIST?: string
}): AlternativeMedicineSuggestion[] {
  const {
    prescriptionId,
    prescriptionItemId,
    originalMedicine,
    requiredQuantity,
    allMedicines,
    allBatches,
    formulationByMedicineId,
    previewApprovals,
    todayIST = getTodayISTDate(),
  } = params

  if (!originalMedicine) return []

  // Fail closed when verified formulation metadata is unavailable for original
  const originalMeta = formulationByMedicineId[originalMedicine.id]
  if (!originalMeta || !originalMeta.is_verified) {
    return []
  }

  const suggestions: AlternativeMedicineSuggestion[] = []

  for (const candidate of allMedicines) {
    if (candidate.id === originalMedicine.id) continue
    if (!candidate.is_active) continue

    const candidateMeta = formulationByMedicineId[candidate.id]
    if (!areFormulationsVerifiedEquivalent(originalMeta, candidateMeta)) {
      continue
    }

    // Must have sufficient non-expired usable stock for the FULL prescribed quantity
    // (MVP does not split a single item across multiple brands).
    const fefoPreview = computeFefoAllocation(
      candidate,
      allBatches,
      requiredQuantity,
      todayIST
    )

    if (!fefoPreview.is_fulfilled) {
      continue
    }

    const matchingApproval =
      previewApprovals.find(
        (appr) =>
          appr.approved_for_prescription_id === prescriptionId &&
          appr.approved_for_item_id === prescriptionItemId &&
          appr.original_medicine_id === originalMedicine.id &&
          appr.approved_alternative_medicine_id === candidate.id &&
          appr.status === 'PRE_AUTHORIZED_PREVIEW'
      ) ?? null

    suggestions.push({
      original_medicine_id: originalMedicine.id,
      original_medicine_name: originalMedicine.name,
      alternative_medicine_id: candidate.id,
      alternative_medicine_name: candidate.name,
      alternative_brand: candidate.brand,
      alternative_generic_name: candidate.generic_name,
      alternative_unit: candidate.unit,
      matching_formulation: candidateMeta,
      available_usable_quantity: fefoPreview.total_usable_available,
      required_quantity: requiredQuantity,
      unit_selling_price: fefoPreview.slices[0]?.selling_price ?? null,
      fefo_preview: fefoPreview,
      reason: `Exact verified match on active ingredient, strength (${candidateMeta.strength}), form (${candidateMeta.dosage_form}), route (${candidateMeta.administration_route}), release (${candidateMeta.release_mechanism}), and unit (${candidateMeta.dispensing_unit}) with sufficient non-expired stock.`,
      requires_professional_verification: true,
      preview_prescriber_approval: matchingApproval,
    })
  }

  return suggestions.sort((a, b) => {
    // Prefer pre-authorized preview alternatives first, then highest usable stock
    const apprDiff =
      Number(Boolean(b.preview_prescriber_approval)) -
      Number(Boolean(a.preview_prescriber_approval))
    if (apprDiff !== 0) return apprDiff
    return b.available_usable_quantity - a.available_usable_quantity
  })
}
