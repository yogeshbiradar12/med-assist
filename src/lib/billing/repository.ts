import type {
  BillingActorContext,
  BillingDashboardSummary,
  BillingDataSourceMode,
  BillingPatientOption,
  CreateInvoiceInput,
  DispensingBillingQueueItem,
  GenerateDispensingInvoiceInput,
  InvoiceDetailView,
  InvoiceListFilters,
  InvoiceSummaryView,
  PatientBillingInvoiceView,
  PaymentListFilters,
  PaymentWithDetails,
  RecordPaymentInput,
  RecordPaymentResult,
} from './types'
import { BillingRepositoryError } from './types'
import { getIsolatedMockBillingRepository } from './mock-repository'

// ─── Replaceable Billing Repository Contract ──────────────────────────────────

export interface BillingRepository {
  readonly mode: BillingDataSourceMode

  getDashboardSummary(): Promise<BillingDashboardSummary>
  listPatients(): Promise<BillingPatientOption[]>
  listInvoices(filters?: InvoiceListFilters): Promise<InvoiceSummaryView[]>
  getInvoiceById(invoiceId: string): Promise<InvoiceDetailView | null>
  createInvoice(
    input: CreateInvoiceInput,
    actor: BillingActorContext
  ): Promise<InvoiceDetailView>

  listDispensingBillingQueue(): Promise<DispensingBillingQueueItem[]>
  generateInvoiceFromDispensing(
    input: GenerateDispensingInvoiceInput,
    actor: BillingActorContext
  ): Promise<InvoiceDetailView>

  listPayments(filters?: PaymentListFilters): Promise<PaymentWithDetails[]>
  recordPayment(
    input: RecordPaymentInput,
    actor: BillingActorContext
  ): Promise<RecordPaymentResult>

  /** Phase 08 read-only patient billing handoff contract. */
  getPatientBillingHandoff(
    patientId: string
  ): Promise<PatientBillingInvoiceView[]>
}

// ─── Explicit Development-Only Billing Mock Mode Resolution ───────────────────

export function isBillingMockModeEnabled(): boolean {
  const env = process.env.NODE_ENV
  if (env !== 'development' && env !== 'test') {
    return false
  }
  if (process.env.BILLING_DATA_SOURCE === 'supabase') {
    return false
  }
  return process.env.BILLING_MOCK_MODE === 'true'
}

export function getBillingRepository(actorId: string): BillingRepository {
  const env = process.env.NODE_ENV
  if (env !== 'development' && env !== 'test') {
    throw new BillingRepositoryError(
      'MOCK_MODE_DISABLED',
      'Billing mock mode is disabled outside development. Wire the live Supabase billing repository before deploying.'
    )
  }

  if (process.env.BILLING_DATA_SOURCE === 'supabase') {
    throw new BillingRepositoryError(
      'NOT_IMPLEMENTED',
      'Live Supabase billing repository is not yet implemented. Do not fall back to mock data when live mode is selected.'
    )
  }

  if (process.env.BILLING_MOCK_MODE !== 'true') {
    throw new BillingRepositoryError(
      'MOCK_MODE_DISABLED',
      'Billing mock preview mode is not enabled. Set BILLING_MOCK_MODE=true in local development to preview with fictional data.'
    )
  }

  return getIsolatedMockBillingRepository(actorId)
}
