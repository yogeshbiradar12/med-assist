import type { BillingRepository } from '../billing/repository'
import type { PatientBillingInvoiceView } from '../billing/types'
import { fromPaise, toPaise } from '../billing/utils'
import type { PharmacyRepository } from '../pharmacy/repository'
import type {
  PatientBillingSummaryView,
  PatientEmergencyPickupView,
  PatientPaymentHistoryItem,
  PatientPortalSnapshot,
  PatientPrescriptionItemView,
  PatientPrescriptionView,
  PatientSafeNotification,
  PreviewFictionalPatientOption,
} from './types'

/**
 * Lists all fictional preview patients available in the authenticated actor's
 * isolated preview pharmacy & billing repositories.
 */
export async function listPreviewFictionalPatients(params: {
  pharmacyRepo: PharmacyRepository
  billingRepo: BillingRepository
}): Promise<PreviewFictionalPatientOption[]> {
  const map = new Map<string, PreviewFictionalPatientOption>()

  const [billingPatients, rxQueue] = await Promise.all([
    params.billingRepo.listPatients(),
    params.pharmacyRepo.listDispensingPrescriptions(),
  ])

  for (const p of billingPatients) {
    map.set(p.id, {
      patient_id: p.id,
      full_name: p.full_name,
      mrn: p.mrn,
    })
  }

  for (const rx of rxQueue) {
    if (!map.has(rx.patient_id)) {
      map.set(rx.patient_id, {
        patient_id: rx.patient_id,
        full_name: rx.patient_name,
        mrn: rx.patient_mrn,
      })
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.full_name.localeCompare(b.full_name)
  )
}

/**
 * Builds a complete, read-only, strictly single-patient portal snapshot from
 * the authorized actor's isolated pharmacy and billing repositories.
 *
 * Security guarantees:
 * - Every prescription, emergency pickup, OTP preview, invoice, and payment is
 *   strictly scoped to `params.patient.patient_id`.
 * - Never leaks another patient's records, clinical notes, or pickup OTPs.
 * - Hides expired, used, or locked OTP codes.
 * - Uses integer paise arithmetic for all financial summary totals.
 */
export async function buildPatientPortalSnapshot(params: {
  patient: PreviewFictionalPatientOption
  pharmacyRepo: PharmacyRepository
  billingRepo: BillingRepository
  nowMs?: number
}): Promise<PatientPortalSnapshot> {
  const { patient, pharmacyRepo, billingRepo } = params
  const nowMs = params.nowMs ?? Date.now()
  const targetPatientId = patient.patient_id

  const [rxQueue, allEmergencyRequests, invoices] = await Promise.all([
    pharmacyRepo.listDispensingPrescriptions(),
    pharmacyRepo.listEmergencyRequests({
      fulfillmentMode: 'NEARBY_STORE_PICKUP',
    }),
    billingRepo.getPatientBillingHandoff(targetPatientId),
  ])

  // ── 1. Strictly Filter Prescriptions to This Patient ──
  const patientRxSummaries = rxQueue.filter(
    (rx) => rx.patient_id === targetPatientId
  )
  const rxDetails = await Promise.all(
    patientRxSummaries.map((rx) =>
      pharmacyRepo.getDispensingPrescriptionDetail(rx.prescription_id)
    )
  )

  // Map active emergency requests by ID for prescription item status lookup
  const emergencyDetailById = new Map<
    string,
    Awaited<ReturnType<PharmacyRepository['getEmergencyRequestById']>>
  >()
  const patientEmergencyDetails = await Promise.all(
    allEmergencyRequests.map((req) =>
      pharmacyRepo.getEmergencyRequestById(req.id)
    )
  )
  for (const detail of patientEmergencyDetails) {
    if (detail) {
      emergencyDetailById.set(detail.id, detail)
    }
  }

  const prescriptions: PatientPrescriptionView[] = []
  for (const detail of rxDetails) {
    if (!detail) continue
    if (detail.prescription.patient_id !== targetPatientId) continue

    const items: PatientPrescriptionItemView[] = detail.items.map((item) => {
      const linkedEmf = item.active_emergency_request_id
        ? emergencyDetailById.get(item.active_emergency_request_id)
        : null
      const linkedEmfOwned =
        linkedEmf && linkedEmf.hopping?.patient_id === targetPatientId
          ? linkedEmf
          : null

      return {
        item_id: item.item_id,
        medicine_name: item.medicine_name,
        generic_name: item.generic_name,
        strength: item.strength,
        form: item.form,
        quantity: item.quantity,
        unit: item.unit,
        dosage: item.dosage,
        frequency: item.frequency,
        duration_days: item.duration_days,
        instructions: item.instructions,
        approved_alternative_name:
          item.substitution_audit?.actual_dispensed_medicine_name ?? null,
        has_shortage: item.shortage_quantity > 0,
        shortage_quantity: item.shortage_quantity,
        linked_emergency_request_id: linkedEmfOwned?.id ?? null,
        linked_emergency_status:
          linkedEmfOwned?.hopping?.operational_status ?? null,
      }
    })

    prescriptions.push({
      prescription_id: detail.prescription.prescription_id,
      prescription_reference: `RX-${detail.prescription.prescription_id.slice(0, 8).toUpperCase()}`,
      created_at: detail.prescription.created_at,
      status: detail.prescription.status,
      packing_status: detail.packing_status,
      hospital_collection_ready:
        detail.prescription.status === 'PENDING' &&
        detail.packing_status === 'READY_FOR_COLLECTION',
      doctor_name: detail.prescription.doctor_name,
      department_name: detail.prescription.department_name,
      attendant_name: detail.attendant_name,
      dispensed_at: detail.prescription.dispensed_at,
      items,
    })
  }

  // ── 2. Strictly Filter Emergency Nearby-Store Pickups & Authorized OTP ──
  const emergencyPickups: PatientEmergencyPickupView[] = []
  for (const detail of patientEmergencyDetails) {
    if (!detail || !detail.hopping) continue
    if (detail.hopping.fulfillment_mode !== 'NEARBY_STORE_PICKUP') continue
    if (detail.hopping.patient_id !== targetPatientId) continue

    const hopping = detail.hopping
    let otpBlock: PatientEmergencyPickupView['otp'] = null

    if (
      hopping.operational_status === 'READY_FOR_PICKUP' ||
      hopping.operational_status === 'COLLECTED'
    ) {
      const otpPreview = await pharmacyRepo.getPatientPickupOtpPreview(
        detail.id,
        nowMs
      )
      if (otpPreview) {
        const canShowCode =
          !otpPreview.is_used && !otpPreview.is_expired && !otpPreview.is_locked
        otpBlock = {
          code: canShowCode ? otpPreview.preview_otp_code : null,
          expires_at: otpPreview.otp_expires_at,
          attempts_remaining: otpPreview.otp_attempts_remaining,
          max_attempts: otpPreview.otp_max_attempts,
          is_used: otpPreview.is_used,
          is_expired: otpPreview.is_expired,
          is_locked: otpPreview.is_locked,
          external_delivery_sent: false,
        }
      }
    }

    emergencyPickups.push({
      emergency_request_id: detail.id,
      request_reference: `EMF-${detail.id.slice(0, 8).toUpperCase()}`,
      item_name: hopping.item_name,
      item_category: hopping.item_category,
      quantity: detail.quantity_needed,
      unit: hopping.item_unit,
      priority: detail.priority,
      operational_status: hopping.operational_status,
      accepted_store_name: hopping.accepted_store_name,
      store_address: hopping.accepted_store_address,
      store_phone: hopping.accepted_store_phone,
      estimated_distance_km: hopping.accepted_store_distance_km,
      collection_reference:
        hopping.pickup_handoff?.collection_reference ?? null,
      patient_name: hopping.patient_name,
      attendant_name: hopping.attendant_name,
      collected_by_type: hopping.collected_by_type,
      collected_by_name: hopping.collected_by_name,
      collected_at: hopping.collected_at,
      created_at: detail.created_at,
      updated_at: detail.updated_at,
      otp: otpBlock,
    })
  }

  // ── 3. Strictly Filter Invoices & Compute Exact Integer-Paise Summary ──
  const ownedInvoices: PatientBillingInvoiceView[] = invoices.filter(
    (inv) => inv.patient_id === targetPatientId
  )

  let totalInvoicedPaise = 0
  let totalPaidPaise = 0
  let outstandingPaise = 0
  let paidCount = 0
  let outstandingCount = 0

  const payments: PatientPaymentHistoryItem[] = []

  for (const inv of ownedInvoices) {
    if (inv.status !== 'CANCELLED') {
      totalInvoicedPaise += toPaise(inv.total)
      totalPaidPaise += toPaise(inv.amount_paid)
      outstandingPaise += toPaise(inv.outstanding_balance)
    }
    if (inv.status === 'PAID') {
      paidCount += 1
    } else if (
      inv.status === 'ISSUED' ||
      inv.status === 'PARTIALLY_PAID' ||
      inv.status === 'OVERDUE'
    ) {
      outstandingCount += 1
    }

    for (const pmt of inv.payments) {
      payments.push({
        payment_id: pmt.id,
        invoice_id: inv.invoice_id,
        invoice_number: inv.invoice_number,
        amount: pmt.amount,
        payment_method: pmt.payment_method,
        reference_number: pmt.reference_number,
        paid_at: pmt.paid_at,
      })
    }
  }

  payments.sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at))

  const billingSummary: PatientBillingSummaryView = {
    total_invoices: ownedInvoices.length,
    paid_invoices_count: paidCount,
    outstanding_invoices_count: outstandingCount,
    total_invoiced: fromPaise(totalInvoicedPaise),
    total_paid: fromPaise(totalPaidPaise),
    outstanding_balance: fromPaise(outstandingPaise),
  }

  // ── 4. Build Patient-Safe Preview Notifications (No External Delivery) ──
  const notifications: PatientSafeNotification[] = []

  for (const rx of prescriptions) {
    notifications.push({
      id: `notif-rx-${rx.prescription_id}`,
      category: rx.hospital_collection_ready
        ? 'MEDICINES_READY'
        : 'PRESCRIPTION_RECEIVED',
      title: rx.hospital_collection_ready
        ? `Medicines Ready for Hospital Collection — ${rx.prescription_reference}`
        : `Prescription Received — ${rx.prescription_reference}`,
      body: rx.hospital_collection_ready
        ? `Your medicines prescribed by Dr. ${rx.doctor_name} are packed and ready at the hospital pharmacy counter.`
        : `Dr. ${rx.doctor_name} (${rx.department_name}) issued ${rx.items.length} prescribed ${rx.items.length === 1 ? 'item' : 'items'}.`,
      created_at: rx.dispensed_at ?? rx.created_at,
      tab: 'pharmacy',
      is_preview: true,
      external_delivery_sent: false,
    })
  }

  for (const pickup of emergencyPickups) {
    if (pickup.operational_status === 'READY_FOR_PICKUP') {
      notifications.push({
        id: `notif-emf-ready-${pickup.emergency_request_id}`,
        category: 'EMERGENCY_READY',
        title: `Emergency Medicine Ready for Pickup — ${pickup.request_reference}`,
        body: `${pickup.item_name} (${pickup.quantity} ${pickup.unit}) is ready at ${pickup.accepted_store_name ?? 'partner medical store'}. Open Emergency Pickup to view your 6-digit pickup OTP.`,
        created_at: pickup.updated_at,
        tab: 'emergency',
        is_preview: true,
        external_delivery_sent: false,
      })
    } else if (
      pickup.operational_status === 'ACCEPTED' ||
      pickup.operational_status === 'PACKING'
    ) {
      notifications.push({
        id: `notif-emf-acc-${pickup.emergency_request_id}`,
        category: 'EMERGENCY_ACCEPTED',
        title: `Partner Store Confirmed — ${pickup.request_reference}`,
        body: `${pickup.accepted_store_name ?? 'A nearby partner store'} confirmed stock for ${pickup.item_name} (${pickup.quantity} ${pickup.unit}).`,
        created_at: pickup.updated_at,
        tab: 'emergency',
        is_preview: true,
        external_delivery_sent: false,
      })
    }
  }

  for (const inv of ownedInvoices) {
    notifications.push({
      id: `notif-inv-${inv.invoice_id}`,
      category: 'INVOICE_GENERATED',
      title: `Invoice Generated — ${inv.invoice_number}`,
      body: `Hospital invoice ${inv.invoice_number} for ₹${inv.total.toFixed(2)} (${inv.status.replace('_', ' ')}).`,
      created_at: inv.issued_at,
      tab: 'invoices',
      is_preview: true,
      external_delivery_sent: false,
    })
  }

  for (const pmt of payments) {
    notifications.push({
      id: `notif-pmt-${pmt.payment_id}`,
      category: 'PAYMENT_RECORDED',
      title: `Payment Recorded — ${pmt.invoice_number}`,
      body: `Received ₹${pmt.amount.toFixed(2)} via ${pmt.payment_method}${pmt.reference_number ? ` (Ref: ${pmt.reference_number})` : ''}.`,
      created_at: pmt.paid_at,
      tab: 'payments',
      is_preview: true,
      external_delivery_sent: false,
    })
  }

  notifications.sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  )

  return {
    patient,
    prescriptions,
    emergency_pickups: emergencyPickups,
    billing_summary: billingSummary,
    invoices: ownedInvoices,
    payments,
    notifications,
    active_prescriptions_count: prescriptions.filter(
      (r) => r.status === 'PENDING'
    ).length,
    ready_for_collection_count: prescriptions.filter(
      (r) => r.hospital_collection_ready
    ).length,
    active_emergency_pickups_count: emergencyPickups.filter(
      (p) =>
        p.operational_status !== 'COLLECTED' &&
        p.operational_status !== 'CANCELLED'
    ).length,
  }
}

/**
 * Retrieves a single read-only invoice strictly verified against `patientId`.
 * Returns null if the invoice does not exist OR belongs to another patient.
 */
export async function getOwnedPatientInvoiceDetail(params: {
  patientId: string
  invoiceId: string
  billingRepo: BillingRepository
}): Promise<PatientBillingInvoiceView | null> {
  const invoices = await params.billingRepo.getPatientBillingHandoff(
    params.patientId
  )
  const match = invoices.find(
    (inv) =>
      inv.invoice_id === params.invoiceId &&
      inv.patient_id === params.patientId
  )
  return match ?? null
}
