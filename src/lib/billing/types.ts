import type {
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  Payment,
  PaymentMethod,
} from '@/types/database'
import type { DispensingBillingHandoff } from '@/lib/pharmacy/dispensing-types'

export type BillingDataSourceMode = 'mock' | 'supabase'

export type BillingActorContext = {
  userId: string
  fullName: string
}

export type BillingRepositoryErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'OVERPAYMENT'
  | 'INELIGIBLE_INVOICE'
  | 'MOCK_MODE_DISABLED'
  | 'NOT_IMPLEMENTED'

export class BillingRepositoryError extends Error {
  readonly code: BillingRepositoryErrorCode

  constructor(code: BillingRepositoryErrorCode, message: string) {
    super(message)
    this.name = 'BillingRepositoryError'
    this.code = code
  }
}

// ─── Fictional Patient Reference (Preview-Only Directory) ─────────────────────

export type BillingPatientOption = {
  id: string
  mrn: string
  full_name: string
  phone: string
  email: string | null
}

// ─── Enriched Invoice & Payment Views ─────────────────────────────────────────

export type InvoiceItemDetail = InvoiceItem & {
  /** Preview-only traceability when sourced from DispensingBillingHandoff. */
  original_medicine_id?: string | null
  actual_dispensed_medicine_id?: string | null
  is_substituted?: boolean
  batch_number?: string | null
  source_line_reference?: string | null
}

export type InvoiceSummaryView = Invoice & {
  patient_name: string
  patient_mrn: string
  amount_paid: number
  outstanding_balance: number
  item_count: number
  created_by_name: string
  /** Preview-only dispensing source key (e.g., DISPENSE:<rx_id>) for duplicate prevention. */
  source_reference: string | null
  has_substituted_medicine: boolean
}

export type PaymentWithDetails = Payment & {
  invoice_number: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  received_by_name: string
  /** Preview-only duplicate-submission prevention key. */
  idempotency_key: string | null
}

export type InvoiceDetailView = {
  invoice: InvoiceSummaryView
  patient: BillingPatientOption
  items: InvoiceItemDetail[]
  payments: PaymentWithDetails[]
}

// ─── Dispensing Billing Queue View ────────────────────────────────────────────

export type DispensingBillingQueueItem = {
  handoff: DispensingBillingHandoff
  billing_status: 'UNBILLED' | 'INVOICED'
  invoice_id: string | null
  invoice_number: string | null
}

// ─── Dashboard Summary ────────────────────────────────────────────────────────

export type BillingDashboardSummary = {
  total_invoices: number
  outstanding_invoices_count: number
  partially_paid_count: number
  paid_count: number
  draft_count: number
  overdue_count: number
  total_invoiced_amount: number
  total_payments_received: number
  outstanding_balance: number
  todays_collections_ist: number
  unbilled_dispensing_count: number
}

// ─── Filters ──────────────────────────────────────────────────────────────────

export type InvoiceListFilters = {
  search?: string
  status?: InvoiceStatus | 'all'
  date?: string
}

export type PaymentListFilters = {
  search?: string
  method?: PaymentMethod | 'all'
  date?: string
  invoiceId?: string
}

// ─── Mutation Inputs ──────────────────────────────────────────────────────────

export type CreateInvoiceItemInput = {
  description: string
  category: string
  quantity: number
  unit_price: number
  discount?: number
}

export type CreateInvoiceInput = {
  patient_id: string
  encounter_id?: string | null
  items: CreateInvoiceItemInput[]
  discount?: number
  tax?: number
  due_date?: string | null
  notes?: string | null
  issue_immediately?: boolean
}

export type GenerateDispensingInvoiceInput = {
  source_reference: string
  discount?: number
  tax?: number
  due_date?: string | null
  notes?: string | null
}

export type RecordPaymentInput = {
  invoice_id: string
  amount: number
  payment_method: PaymentMethod
  reference_number?: string | null
  notes?: string | null
  idempotency_key: string
}

export type RecordPaymentResult = {
  payment: PaymentWithDetails
  invoice: InvoiceSummaryView
}

// ─── Phase 08 Read-Only Patient Billing Handoff Contract ──────────────────────

export type PatientBillingInvoiceView = {
  patient_id: string
  invoice_id: string
  invoice_number: string
  status: InvoiceStatus
  issued_at: string
  due_date: string | null
  subtotal: number
  discount: number
  tax: number
  total: number
  amount_paid: number
  outstanding_balance: number
  items: Pick<
    InvoiceItemDetail,
    | 'id'
    | 'description'
    | 'category'
    | 'quantity'
    | 'unit_price'
    | 'discount'
    | 'total'
    | 'is_substituted'
  >[]
  payments: Pick<
    PaymentWithDetails,
    'id' | 'amount' | 'payment_method' | 'reference_number' | 'paid_at'
  >[]
}
