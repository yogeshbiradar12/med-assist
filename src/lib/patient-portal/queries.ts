import 'server-only'

import { getCurrentUser } from '@/lib/auth/authorization'
import { createClient } from '@/lib/supabase/server'
import {
  getBillingRepository,
  isBillingMockModeEnabled,
} from '@/lib/billing/repository'
import { BillingRepositoryError, type PatientBillingInvoiceView } from '@/lib/billing/types'
import {
  getPharmacyRepository,
  isPharmacyMockModeEnabled,
} from '@/lib/pharmacy/repository'
import { PharmacyRepositoryError } from '@/lib/pharmacy/types'
import {
  buildPatientPortalSnapshot,
  getOwnedPatientInvoiceDetail,
  listPreviewFictionalPatients,
} from './service'
import type {
  PatientPortalSnapshot,
  PreviewFictionalPatientOption,
} from './types'

// ─── 1. Live Patient Portal Queries (Strict Verified Identity Linking) ────────
// NEVER assumes user.id === patients.id.
// NEVER auto-links by name, phone, email, or MRN.
// NEVER mixes fictional preview data with real authenticated patient accounts.

export type LivePatientPortalGateResult =
  | {
      status: 'unlinked'
      reason: string
      canOpenAdminSimulator: boolean
    }
  | {
      status: 'unavailable'
      patientName: string
      patientMrn: string
      reason: string
      canOpenAdminSimulator: boolean
      isDevelopment: boolean
    }

type VerifiedLivePatientRow = {
  id: string
  first_name: string
  last_name: string
  mrn: string
}

export async function getLivePatientPortalGate(): Promise<LivePatientPortalGateResult> {
  const user = await getCurrentUser()
  if (
    !user ||
    (user.profile.role !== 'PATIENT' && user.profile.role !== 'ADMIN')
  ) {
    throw new Error('Unauthorized: patient portal access denied.')
  }

  const canOpenAdminSimulator = user.profile.role === 'ADMIN'
  const supabase = await createClient()

  // Verified identity linking strictly via patients.user_id === user.id
  const { data: patientRow, error } = await supabase
    .from('patients')
    .select('id, first_name, last_name, mrn')
    .eq('user_id', user.id)
    .maybeSingle()
    .overrideTypes<VerifiedLivePatientRow, { merge: false }>()

  if (error || !patientRow) {
    return {
      status: 'unlinked',
      reason:
        'Your account is not linked to a verified hospital patient profile yet. For your security, MED ASSIST never auto-links records by name, phone, email, or MRN. Please ask hospital reception to verify and link your patient record.',
      canOpenAdminSimulator,
    }
  }

  // Live Supabase pharmacy & billing patient queries are pending Phase 09 live integration.
  // Fail closed — NEVER substitute fictional mock data for a real patient!
  return {
    status: 'unavailable',
    patientName: `${patientRow.first_name} ${patientRow.last_name}`.trim(),
    patientMrn: patientRow.mrn,
    reason:
      'Live patient pharmacy, emergency pickup, and billing records are pending final Supabase integration. Fictional preview data is never shown on real patient routes.',
    canOpenAdminSimulator,
    isDevelopment: process.env.NODE_ENV === 'development',
  }
}

// ─── 2. Admin-Only Fictional Patient Portal Simulator Queries ─────────────────
// Strictly ADMIN-only, reads exclusively from the authenticated Admin's OWN
// isolated preview repositories, and fails closed outside development or when
// mock flags are disabled.

export type AdminPatientSimulatorPageResult =
  | {
      status: 'ready'
      patients: PreviewFictionalPatientOption[]
      snapshot: PatientPortalSnapshot
    }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
    }
  | { status: 'error'; message: string }

export async function getAdminPatientSimulatorPageData(
  requestedPatientId?: string
): Promise<AdminPatientSimulatorPageResult> {
  const user = await getCurrentUser()
  if (!user || user.profile.role !== 'ADMIN') {
    throw new Error(
      'Unauthorized: Fictional Patient Portal Simulator is restricted to administrators.'
    )
  }

  if (!isPharmacyMockModeEnabled() || !isBillingMockModeEnabled()) {
    return {
      status: 'unavailable',
      reason:
        'Fictional Patient Portal Simulator requires both PHARMACY_MOCK_MODE=true and BILLING_MOCK_MODE=true in local development.',
      isDevelopment: process.env.NODE_ENV === 'development',
    }
  }

  try {
    const pharmacyRepo = getPharmacyRepository(user.id)
    const billingRepo = getBillingRepository(user.id)

    const patients = await listPreviewFictionalPatients({
      pharmacyRepo,
      billingRepo,
    })

    if (patients.length === 0) {
      return {
        status: 'error',
        message: 'No fictional preview patients found in mock repositories.',
      }
    }

    const cleanRequestedId = requestedPatientId?.trim() ?? ''
    const selectedPatient =
      patients.find((p) => p.patient_id === cleanRequestedId) ?? patients[0]

    const snapshot = await buildPatientPortalSnapshot({
      patient: selectedPatient,
      pharmacyRepo,
      billingRepo,
    })

    return {
      status: 'ready',
      patients,
      snapshot,
    }
  } catch (err) {
    if (
      (err instanceof PharmacyRepositoryError ||
        err instanceof BillingRepositoryError) &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }

    return {
      status: 'error',
      message:
        'Unable to load the Fictional Patient Portal Simulator. Please refresh and try again.',
    }
  }
}

export type AdminPatientInvoicePreviewResult =
  | {
      status: 'ready'
      patient: PreviewFictionalPatientOption
      invoice: PatientBillingInvoiceView
    }
  | { status: 'not_found' }
  | {
      status: 'unavailable'
      reason: string
      isDevelopment: boolean
    }
  | { status: 'error'; message: string }

export async function getAdminPatientInvoicePreviewData(params: {
  patientId?: string
  invoiceId: string
}): Promise<AdminPatientInvoicePreviewResult> {
  const user = await getCurrentUser()
  if (!user || user.profile.role !== 'ADMIN') {
    throw new Error(
      'Unauthorized: Fictional Patient Portal Simulator is restricted to administrators.'
    )
  }

  if (!isPharmacyMockModeEnabled() || !isBillingMockModeEnabled()) {
    return {
      status: 'unavailable',
      reason:
        'Fictional Patient Portal Simulator requires both PHARMACY_MOCK_MODE=true and BILLING_MOCK_MODE=true in local development.',
      isDevelopment: process.env.NODE_ENV === 'development',
    }
  }

  try {
    const pharmacyRepo = getPharmacyRepository(user.id)
    const billingRepo = getBillingRepository(user.id)
    const patients = await listPreviewFictionalPatients({
      pharmacyRepo,
      billingRepo,
    })

    const cleanPatientId = params.patientId?.trim() ?? ''
    const patient = patients.find((p) => p.patient_id === cleanPatientId)
    if (!patient) {
      return { status: 'not_found' }
    }

    const invoice = await getOwnedPatientInvoiceDetail({
      patientId: patient.patient_id,
      invoiceId: params.invoiceId.trim(),
      billingRepo,
    })

    if (!invoice) {
      return { status: 'not_found' }
    }

    return {
      status: 'ready',
      patient,
      invoice,
    }
  } catch (err) {
    if (
      (err instanceof PharmacyRepositoryError ||
        err instanceof BillingRepositoryError) &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }

    return {
      status: 'error',
      message:
        'Unable to load the patient invoice preview. Please refresh and try again.',
    }
  }
}
