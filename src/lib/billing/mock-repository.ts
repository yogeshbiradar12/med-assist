import type { Invoice, InvoiceStatus } from '@/types/database'
import type { BillingRepository } from './repository'
import type {
  BillingActorContext,
  BillingDashboardSummary,
  BillingPatientOption,
  CreateInvoiceInput,
  DispensingBillingQueueItem,
  GenerateDispensingInvoiceInput,
  InvoiceDetailView,
  InvoiceItemDetail,
  InvoiceListFilters,
  InvoiceSummaryView,
  PatientBillingInvoiceView,
  PaymentListFilters,
  PaymentWithDetails,
  RecordPaymentInput,
  RecordPaymentResult,
} from './types'
import { BillingRepositoryError } from './types'
import {
  createInitialMockBillingState,
  type MockBillingState,
  type MockPaymentRecord,
} from './mock-data'
import {
  addDaysToISODate,
  calculateInvoiceTotalsPaise,
  calculateLineTotalPaise,
  fromPaise,
  getBillingTodayISTDate,
  isInvoicePayableStatus,
  toPaise,
} from './utils'
import {
  createInvoiceSchema,
  generateDispensingInvoiceSchema,
  recordPaymentSchema,
} from './validations'

export function assertBillingDevelopmentMockMode(): void {
  const env = process.env.NODE_ENV
  if (env !== 'development' && env !== 'test') {
    throw new BillingRepositoryError(
      'MOCK_MODE_DISABLED',
      'Billing mock repository is disabled outside development. Configure the live Supabase repository.'
    )
  }

  if (
    process.env.BILLING_DATA_SOURCE === 'supabase' ||
    process.env.BILLING_MOCK_MODE !== 'true'
  ) {
    throw new BillingRepositoryError(
      'MOCK_MODE_DISABLED',
      'Billing mock preview mode is disabled. Set BILLING_MOCK_MODE=true in local development to opt in.'
    )
  }
}

function generatePreviewUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const hex = () =>
    Math.floor(Math.random() * 0xffffffff)
      .toString(16)
      .padStart(8, '0')
  return `${hex()}-${hex().slice(0, 4)}-4${hex().slice(0, 3)}-a${hex().slice(0, 3)}-${hex()}${hex().slice(0, 4)}`
}

export function createMockBillingRepository(options?: {
  todayIST?: string
  initialState?: MockBillingState
}): BillingRepository {
  assertBillingDevelopmentMockMode()

  const getCurrentISTDate = () => options?.todayIST ?? getBillingTodayISTDate()
  const state: MockBillingState = options?.initialState
    ? structuredClone(options.initialState)
    : createInitialMockBillingState(getCurrentISTDate())

  const inFlightPaymentInvoiceIds = new Set<string>()
  const inFlightDispensingSources = new Set<string>()

  function rememberActor(actor: BillingActorContext) {
    if (actor.userId && actor.fullName) {
      state.actorNames[actor.userId] = actor.fullName
    }
  }

  function getInvoicePaidPaise(invoiceId: string): number {
    return state.payments
      .filter((p) => p.invoice_id === invoiceId)
      .reduce((sum, p) => sum + toPaise(p.amount), 0)
  }

  function enrichInvoiceSummary(invoice: Invoice): InvoiceSummaryView {
    const patient = state.patients.find((p) => p.id === invoice.patient_id)
    const items = state.invoiceItems.filter((i) => i.invoice_id === invoice.id)
    const totalPaise = toPaise(invoice.total)
    const paidPaise = getInvoicePaidPaise(invoice.id)
    const outstandingPaise =
      invoice.status === 'CANCELLED' ? 0 : Math.max(0, totalPaise - paidPaise)

    return {
      ...invoice,
      patient_name: patient?.full_name ?? 'Unknown Patient',
      patient_mrn: patient?.mrn ?? '—',
      amount_paid: fromPaise(paidPaise),
      outstanding_balance: fromPaise(outstandingPaise),
      item_count: items.length,
      created_by_name: state.actorNames[invoice.created_by] ?? 'Billing Staff',
      source_reference: state.invoiceSourceRefs[invoice.id] ?? null,
      has_substituted_medicine: items.some((i) => Boolean(i.is_substituted)),
    }
  }

  function enrichPayment(payment: MockPaymentRecord): PaymentWithDetails {
    const invoice = state.invoices.find((i) => i.id === payment.invoice_id)
    const patient = invoice
      ? state.patients.find((p) => p.id === invoice.patient_id)
      : null

    return {
      ...payment,
      invoice_number: invoice?.invoice_number ?? '—',
      patient_id: invoice?.patient_id ?? '',
      patient_name: patient?.full_name ?? 'Unknown Patient',
      patient_mrn: patient?.mrn ?? '—',
      received_by_name:
        state.actorNames[payment.received_by] ?? 'Billing Staff',
    }
  }

  function buildInvoiceDetail(invoice: Invoice): InvoiceDetailView {
    const summary = enrichInvoiceSummary(invoice)
    const patient = state.patients.find((p) => p.id === invoice.patient_id) ?? {
      id: invoice.patient_id,
      mrn: '—',
      full_name: 'Unknown Patient',
      phone: '—',
      email: null,
    }
    const items = state.invoiceItems
      .filter((i) => i.invoice_id === invoice.id)
      .map((i) => ({ ...i }))
    const payments = state.payments
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p.invoice_id === invoice.id)
      .sort((a, b) => {
        const diff = Date.parse(b.p.paid_at) - Date.parse(a.p.paid_at)
        return diff !== 0 ? diff : b.idx - a.idx
      })
      .map(({ p }) => enrichPayment(p))

    return {
      invoice: summary,
      patient: { ...patient },
      items,
      payments,
    }
  }

  return {
    mode: 'mock',

    async getDashboardSummary(): Promise<BillingDashboardSummary> {
      assertBillingDevelopmentMockMode()
      const todayIST = getCurrentISTDate()

      let outstandingInvoicesCount = 0
      let partiallyPaidCount = 0
      let paidCount = 0
      let draftCount = 0
      let overdueCount = 0
      let totalInvoicedPaise = 0
      let totalPaymentsPaise = 0
      let outstandingBalancePaise = 0
      let todaysCollectionsPaise = 0

      for (const inv of state.invoices) {
        const invTotalPaise = toPaise(inv.total)
        const invPaidPaise = getInvoicePaidPaise(inv.id)

        if (inv.status !== 'CANCELLED') {
          totalInvoicedPaise += invTotalPaise
        }

        if (inv.status === 'DRAFT') {
          draftCount += 1
        } else if (inv.status === 'PAID') {
          paidCount += 1
        } else if (inv.status === 'PARTIALLY_PAID') {
          partiallyPaidCount += 1
          outstandingInvoicesCount += 1
          outstandingBalancePaise += Math.max(0, invTotalPaise - invPaidPaise)
        } else if (inv.status === 'OVERDUE') {
          overdueCount += 1
          outstandingInvoicesCount += 1
          outstandingBalancePaise += Math.max(0, invTotalPaise - invPaidPaise)
        } else if (inv.status === 'ISSUED') {
          outstandingInvoicesCount += 1
          outstandingBalancePaise += Math.max(0, invTotalPaise - invPaidPaise)
        }
      }

      for (const pay of state.payments) {
        const payPaise = toPaise(pay.amount)
        totalPaymentsPaise += payPaise
        if (getBillingTodayISTDate(new Date(pay.paid_at)) === todayIST) {
          todaysCollectionsPaise += payPaise
        }
      }

      const invoicedSourceRefs = new Set(Object.values(state.invoiceSourceRefs))
      const unbilledDispensingCount = state.dispensingHandoffs.filter(
        (h) => !invoicedSourceRefs.has(h.source_reference)
      ).length

      return {
        total_invoices: state.invoices.length,
        outstanding_invoices_count: outstandingInvoicesCount,
        partially_paid_count: partiallyPaidCount,
        paid_count: paidCount,
        draft_count: draftCount,
        overdue_count: overdueCount,
        total_invoiced_amount: fromPaise(totalInvoicedPaise),
        total_payments_received: fromPaise(totalPaymentsPaise),
        outstanding_balance: fromPaise(outstandingBalancePaise),
        todays_collections_ist: fromPaise(todaysCollectionsPaise),
        unbilled_dispensing_count: unbilledDispensingCount,
      }
    },

    async listPatients(): Promise<BillingPatientOption[]> {
      assertBillingDevelopmentMockMode()
      return state.patients
        .map((p) => ({ ...p }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name))
    },

    async listInvoices(
      filters: InvoiceListFilters = {}
    ): Promise<InvoiceSummaryView[]> {
      assertBillingDevelopmentMockMode()
      const search = (filters.search ?? '').trim().toLowerCase()
      const statusFilter = filters.status ?? 'all'
      const dateFilter = (filters.date ?? '').trim()

      return state.invoices
        .map((inv, idx) => ({ inv: enrichInvoiceSummary(inv), idx }))
        .filter(({ inv }) => {
          if (statusFilter !== 'all' && inv.status !== statusFilter) {
            return false
          }
          if (dateFilter) {
            const invDateIST = getBillingTodayISTDate(new Date(inv.created_at))
            if (invDateIST !== dateFilter) return false
          }
          if (search) {
            const haystack = [
              inv.invoice_number,
              inv.patient_name,
              inv.patient_mrn,
              inv.notes ?? '',
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort((a, b) => {
          const diff =
            Date.parse(b.inv.created_at) - Date.parse(a.inv.created_at)
          return diff !== 0 ? diff : b.idx - a.idx
        })
        .map(({ inv }) => inv)
    },

    async getInvoiceById(invoiceId: string): Promise<InvoiceDetailView | null> {
      assertBillingDevelopmentMockMode()
      const inv = state.invoices.find((i) => i.id === invoiceId)
      if (!inv) return null
      return buildInvoiceDetail(inv)
    },

    async createInvoice(
      input: CreateInvoiceInput,
      actor: BillingActorContext
    ): Promise<InvoiceDetailView> {
      assertBillingDevelopmentMockMode()
      const parsed = createInvoiceSchema.safeParse(input)
      if (!parsed.success) {
        throw new BillingRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid invoice details.'
        )
      }

      const data = parsed.data
      const patient = state.patients.find((p) => p.id === data.patient_id)
      if (!patient) {
        throw new BillingRepositoryError(
          'NOT_FOUND',
          'Selected patient was not found in the billing directory.'
        )
      }

      // Server-authoritative exact paise calculation (never trust client totals)
      const totals = calculateInvoiceTotalsPaise(
        data.items,
        data.discount,
        data.tax
      )
      if (totals.discountPaise > totals.subtotalPaise || totals.totalPaise < 0) {
        throw new BillingRepositoryError(
          'VALIDATION_ERROR',
          'Invoice discount cannot exceed subtotal.'
        )
      }

      rememberActor(actor)
      const nowIso = new Date().toISOString()
      const invoiceId = generatePreviewUuid()
      const invoiceNumber = `INV-${String(state.nextInvoiceSeq).padStart(7, '0')}`
      state.nextInvoiceSeq += 1

      const status: InvoiceStatus = data.issue_immediately ? 'ISSUED' : 'DRAFT'
      const newInvoice: Invoice = {
        id: invoiceId,
        patient_id: patient.id,
        encounter_id: data.encounter_id,
        invoice_number: invoiceNumber,
        status,
        subtotal: fromPaise(totals.subtotalPaise),
        discount: fromPaise(totals.discountPaise),
        tax: fromPaise(totals.taxPaise),
        total: fromPaise(totals.totalPaise),
        due_date:
          data.due_date ?? addDaysToISODate(getCurrentISTDate(), 7),
        notes: data.notes,
        created_by: actor.userId,
        created_at: nowIso,
        updated_at: nowIso,
      }

      const newItems: InvoiceItemDetail[] = data.items.map((item) => {
        const line = calculateLineTotalPaise(
          item.quantity,
          item.unit_price,
          item.discount
        )
        return {
          id: generatePreviewUuid(),
          invoice_id: invoiceId,
          description: item.description,
          category: item.category.toUpperCase(),
          quantity: item.quantity,
          unit_price: fromPaise(toPaise(item.unit_price)),
          discount: fromPaise(line.discountPaise),
          total: fromPaise(line.totalPaise),
          created_at: nowIso,
        }
      })

      state.invoices.push(newInvoice)
      state.invoiceItems.push(...newItems)

      return buildInvoiceDetail(newInvoice)
    },

    async listDispensingBillingQueue(): Promise<DispensingBillingQueueItem[]> {
      assertBillingDevelopmentMockMode()
      const invoiceBySourceRef = new Map<string, Invoice>()
      for (const [invoiceId, srcRef] of Object.entries(
        state.invoiceSourceRefs
      )) {
        const inv = state.invoices.find((i) => i.id === invoiceId)
        if (inv) invoiceBySourceRef.set(srcRef, inv)
      }

      return state.dispensingHandoffs
        .map((handoff) => {
          const existingInv = invoiceBySourceRef.get(handoff.source_reference)
          return {
            handoff: structuredClone(handoff),
            billing_status: existingInv
              ? ('INVOICED' as const)
              : ('UNBILLED' as const),
            invoice_id: existingInv?.id ?? null,
            invoice_number: existingInv?.invoice_number ?? null,
          }
        })
        .sort(
          (a, b) =>
            Date.parse(b.handoff.dispensed_at) -
            Date.parse(a.handoff.dispensed_at)
        )
    },

    async generateInvoiceFromDispensing(
      input: GenerateDispensingInvoiceInput,
      actor: BillingActorContext
    ): Promise<InvoiceDetailView> {
      assertBillingDevelopmentMockMode()
      const parsed = generateDispensingInvoiceSchema.safeParse(input)
      if (!parsed.success) {
        throw new BillingRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ??
            'Invalid dispensing billing request.'
        )
      }

      const data = parsed.data
      if (inFlightDispensingSources.has(data.source_reference)) {
        throw new BillingRepositoryError(
          'CONFLICT',
          'Invoice generation is already in progress for this dispensing record.'
        )
      }

      inFlightDispensingSources.add(data.source_reference)
      try {
        const handoff = state.dispensingHandoffs.find(
          (h) => h.source_reference === data.source_reference
        )
        if (!handoff) {
          throw new BillingRepositoryError(
            'NOT_FOUND',
            'Dispensing handoff record not found or not eligible for billing.'
          )
        }

        const alreadyBilled = Object.values(state.invoiceSourceRefs).includes(
          handoff.source_reference
        )
        if (alreadyBilled) {
          throw new BillingRepositoryError(
            'CONFLICT',
            'An invoice has already been generated for this dispensing reference.'
          )
        }

        const lineItems = handoff.items.map((line) => ({
          quantity: line.quantity,
          unit_price: line.unit_selling_price,
          discount: 0,
        }))

        const totals = calculateInvoiceTotalsPaise(
          lineItems,
          data.discount,
          data.tax
        )
        if (totals.discountPaise > totals.subtotalPaise) {
          throw new BillingRepositoryError(
            'VALIDATION_ERROR',
            'Invoice discount cannot exceed medicine subtotal.'
          )
        }

        rememberActor(actor)
        const nowIso = new Date().toISOString()
        const invoiceId = generatePreviewUuid()
        const invoiceNumber = `INV-${String(state.nextInvoiceSeq).padStart(7, '0')}`
        state.nextInvoiceSeq += 1

        const newInvoice: Invoice = {
          id: invoiceId,
          patient_id: handoff.patient_id,
          encounter_id: null,
          invoice_number: invoiceNumber,
          status: 'ISSUED',
          subtotal: fromPaise(totals.subtotalPaise),
          discount: fromPaise(totals.discountPaise),
          tax: fromPaise(totals.taxPaise),
          total: fromPaise(totals.totalPaise),
          due_date:
            data.due_date ?? addDaysToISODate(getCurrentISTDate(), 7),
          notes:
            data.notes ??
            `Pharmacy dispensing charges for RX-${handoff.prescription_id.slice(0, 8).toUpperCase()} (${handoff.source_reference}).`,
          created_by: actor.userId,
          created_at: nowIso,
          updated_at: nowIso,
        }

        const newItems: InvoiceItemDetail[] = handoff.items.map((line) => {
          const calc = calculateLineTotalPaise(
            line.quantity,
            line.unit_selling_price,
            0
          )
          return {
            id: generatePreviewUuid(),
            invoice_id: invoiceId,
            description: line.is_substituted
              ? `${line.actual_dispensed_medicine_name} (Batch ${line.batch_number} · Approved Generic Substitution)`
              : `${line.actual_dispensed_medicine_name} (Batch ${line.batch_number})`,
            category: 'MEDICINE',
            quantity: line.quantity,
            unit_price: fromPaise(toPaise(line.unit_selling_price)),
            discount: 0,
            total: fromPaise(calc.totalPaise),
            created_at: nowIso,
            original_medicine_id: line.original_medicine_id,
            actual_dispensed_medicine_id: line.actual_dispensed_medicine_id,
            is_substituted: line.is_substituted,
            batch_number: line.batch_number,
            source_line_reference: line.source_line_reference,
          }
        })

        // Invoice generation NEVER touches or deducts pharmacy stock.
        state.invoices.push(newInvoice)
        state.invoiceItems.push(...newItems)
        state.invoiceSourceRefs[invoiceId] = handoff.source_reference

        return buildInvoiceDetail(newInvoice)
      } finally {
        inFlightDispensingSources.delete(data.source_reference)
      }
    },

    async listPayments(
      filters: PaymentListFilters = {}
    ): Promise<PaymentWithDetails[]> {
      assertBillingDevelopmentMockMode()
      const search = (filters.search ?? '').trim().toLowerCase()
      const methodFilter = filters.method ?? 'all'
      const dateFilter = (filters.date ?? '').trim()
      const invoiceIdFilter = (filters.invoiceId ?? '').trim()

      return state.payments
        .map((p, idx) => ({ p: enrichPayment(p), idx }))
        .filter(({ p }) => {
          if (invoiceIdFilter && p.invoice_id !== invoiceIdFilter) return false
          if (methodFilter !== 'all' && p.payment_method !== methodFilter) {
            return false
          }
          if (dateFilter) {
            const payDateIST = getBillingTodayISTDate(new Date(p.paid_at))
            if (payDateIST !== dateFilter) return false
          }
          if (search) {
            const haystack = [
              p.invoice_number,
              p.patient_name,
              p.patient_mrn,
              p.reference_number ?? '',
              p.payment_method,
              p.received_by_name,
              p.notes ?? '',
            ]
              .join(' ')
              .toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort((a, b) => {
          const diff = Date.parse(b.p.paid_at) - Date.parse(a.p.paid_at)
          return diff !== 0 ? diff : b.idx - a.idx
        })
        .map(({ p }) => p)
    },

    async recordPayment(
      input: RecordPaymentInput,
      actor: BillingActorContext
    ): Promise<RecordPaymentResult> {
      assertBillingDevelopmentMockMode()
      const parsed = recordPaymentSchema.safeParse(input)
      if (!parsed.success) {
        throw new BillingRepositoryError(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid payment details.'
        )
      }

      const data = parsed.data
      if (inFlightPaymentInvoiceIds.has(data.invoice_id)) {
        throw new BillingRepositoryError(
          'CONFLICT',
          'A payment is already being recorded for this invoice. Please refresh.'
        )
      }

      inFlightPaymentInvoiceIds.add(data.invoice_id)
      try {
        // ── PHASE 1: FULL VALIDATION BEFORE ANY MUTATION ──
        const invoice = state.invoices.find((i) => i.id === data.invoice_id)
        if (!invoice) {
          throw new BillingRepositoryError('NOT_FOUND', 'Invoice not found.')
        }

        if (!isInvoicePayableStatus(invoice.status)) {
          throw new BillingRepositoryError(
            'INELIGIBLE_INVOICE',
            `Payments cannot be recorded against an invoice with status ${invoice.status}.`
          )
        }

        const dupKey = state.payments.some(
          (p) =>
            p.idempotency_key &&
            p.idempotency_key.toLowerCase() ===
              data.idempotency_key.toLowerCase()
        )
        if (dupKey) {
          throw new BillingRepositoryError(
            'CONFLICT',
            'Duplicate payment submission detected (matching idempotency key).'
          )
        }

        const totalPaise = toPaise(invoice.total)
        const paidSoFarPaise = getInvoicePaidPaise(invoice.id)
        const outstandingPaise = Math.max(0, totalPaise - paidSoFarPaise)
        const paymentPaise = toPaise(data.amount)

        if (paymentPaise <= 0) {
          throw new BillingRepositoryError(
            'VALIDATION_ERROR',
            'Payment amount must be greater than zero.'
          )
        }

        if (paymentPaise > outstandingPaise) {
          throw new BillingRepositoryError(
            'OVERPAYMENT',
            `Payment amount (₹${fromPaise(paymentPaise).toFixed(2)}) exceeds the outstanding balance (₹${fromPaise(outstandingPaise).toFixed(2)}).`
          )
        }

        // ── PHASE 2: ATOMIC COMMIT ──
        rememberActor(actor)
        const nowIso = new Date().toISOString()

        const newPayment: MockPaymentRecord = {
          id: generatePreviewUuid(),
          invoice_id: invoice.id,
          amount: fromPaise(paymentPaise),
          payment_method: data.payment_method,
          reference_number: data.reference_number,
          notes: data.notes,
          paid_at: nowIso,
          received_by: actor.userId,
          created_at: nowIso,
          idempotency_key: data.idempotency_key,
        }

        const nextPaidPaise = paidSoFarPaise + paymentPaise
        const nextStatus: InvoiceStatus =
          nextPaidPaise >= totalPaise ? 'PAID' : 'PARTIALLY_PAID'

        state.payments.push(newPayment)
        invoice.status = nextStatus
        invoice.updated_at = nowIso

        return {
          payment: enrichPayment(newPayment),
          invoice: enrichInvoiceSummary(invoice),
        }
      } finally {
        inFlightPaymentInvoiceIds.delete(data.invoice_id)
      }
    },

    async getPatientBillingHandoff(
      patientId: string
    ): Promise<PatientBillingInvoiceView[]> {
      assertBillingDevelopmentMockMode()
      return state.invoices
        .filter((inv) => inv.patient_id === patientId && inv.status !== 'DRAFT')
        .map((inv) => {
          const detail = buildInvoiceDetail(inv)
          return {
            patient_id: inv.patient_id,
            invoice_id: inv.id,
            invoice_number: inv.invoice_number,
            status: inv.status,
            issued_at: inv.created_at,
            due_date: inv.due_date,
            subtotal: inv.subtotal,
            discount: inv.discount,
            tax: inv.tax,
            total: inv.total,
            amount_paid: detail.invoice.amount_paid,
            outstanding_balance: detail.invoice.outstanding_balance,
            items: detail.items.map((i) => ({
              id: i.id,
              description: i.description,
              category: i.category,
              quantity: i.quantity,
              unit_price: i.unit_price,
              discount: i.discount,
              total: i.total,
              is_substituted: i.is_substituted,
            })),
            payments: detail.payments.map((p) => ({
              id: p.id,
              amount: p.amount,
              payment_method: p.payment_method,
              reference_number: p.reference_number,
              paid_at: p.paid_at,
            })),
          }
        })
        .sort((a, b) => Date.parse(b.issued_at) - Date.parse(a.issued_at))
    },
  }
}

// ─── Per-Actor Isolated Dev Billing Preview Store Registry ────────────────────

const MAX_DEV_BILLING_STORES = 20
const actorScopedBillingStores = new Map<string, BillingRepository>()

export function getIsolatedMockBillingRepository(
  actorId: string
): BillingRepository {
  assertBillingDevelopmentMockMode()

  const normalized = actorId.trim()
  if (!normalized) {
    throw new BillingRepositoryError(
      'VALIDATION_ERROR',
      'An authenticated actor ID is required for isolated billing preview state.'
    )
  }

  const existing = actorScopedBillingStores.get(normalized)
  if (existing) return existing

  if (actorScopedBillingStores.size >= MAX_DEV_BILLING_STORES) {
    const oldestKey = actorScopedBillingStores.keys().next().value
    if (oldestKey) actorScopedBillingStores.delete(oldestKey)
  }

  const created = createMockBillingRepository()
  actorScopedBillingStores.set(normalized, created)
  return created
}
