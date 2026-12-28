import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'

import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import type { BillingRepository } from './repository'
import {
  BillingRepositoryError,
  type BillingActorContext,
  type BillingDashboardSummary,
  type BillingPatientOption,
  type CreateInvoiceInput,
  type DispensingBillingQueueItem,
  type GenerateDispensingInvoiceInput,
  type InvoiceDetailView,
  type InvoiceListFilters,
  type InvoiceSummaryView,
  type PatientBillingInvoiceView,
  type PaymentListFilters,
  type PaymentWithDetails,
  type RecordPaymentInput,
  type RecordPaymentResult,
} from './types'

type PostgrestErrorLike = {
  code?: string
  message: string
}

type DynamicRpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: PostgrestErrorLike | null }>
}

function toPaise(amount: number | string): number {
  return Math.round(Number(amount || 0) * 100)
}

function fromPaise(paise: number): number {
  return Math.round(paise) / 100
}

function throwMappedBillingError(
  error: PostgrestErrorLike,
  fallback: string
): never {
  const code = error.code ?? ''
  const msg = error.message || fallback

  if (code === '23505') throw new BillingRepositoryError('CONFLICT', msg)
  if (code === 'P0002') throw new BillingRepositoryError('NOT_FOUND', msg)
  if (code === '22023') {
    if (/overpayment/i.test(msg)) {
      throw new BillingRepositoryError('OVERPAYMENT', msg)
    }
    if (/not eligible for payment/i.test(msg)) {
      throw new BillingRepositoryError('INELIGIBLE_INVOICE', msg)
    }
    throw new BillingRepositoryError('VALIDATION_ERROR', msg)
  }
  throw new BillingRepositoryError('VALIDATION_ERROR', msg)
}

function normalizeDetail(raw: InvoiceDetailView): InvoiceDetailView {
  return {
    invoice: {
      ...raw.invoice,
      subtotal: Number(raw.invoice.subtotal),
      discount: Number(raw.invoice.discount),
      tax: Number(raw.invoice.tax),
      total: Number(raw.invoice.total),
      amount_paid: Number(raw.invoice.amount_paid),
      outstanding_balance: Number(raw.invoice.outstanding_balance),
    },
    patient: raw.patient,
    items: (raw.items ?? []).map((it) => ({
      ...it,
      quantity: Number(it.quantity),
      unit_price: Number(it.unit_price),
      discount: Number(it.discount),
      total: Number(it.total),
    })),
    payments: (raw.payments ?? []).map((p) => ({
      ...p,
      amount: Number(p.amount),
    })),
  }
}

export function createSupabaseBillingRepository(
  injectedClient?: SupabaseClient<Database>
): BillingRepository {
  async function getSupabase(): Promise<SupabaseClient<Database>> {
    if (injectedClient) return injectedClient
    return createClient()
  }

  async function callRpc<T>(
    fn: string,
    args?: Record<string, unknown>,
    fallback = `Billing RPC ${fn} failed.`
  ): Promise<T> {
    const supabase = await getSupabase()
    const rpcClient = supabase as unknown as DynamicRpcClient
    const { data, error } = await rpcClient.rpc(fn, args)
    if (error) throwMappedBillingError(error, fallback)
    return data as T
  }

  async function fetchAllDetails(invoiceId?: string): Promise<InvoiceDetailView[]> {
    const rows = await callRpc<InvoiceDetailView[]>(
      'get_billing_invoices',
      { p_invoice_id: invoiceId ?? null },
      'Failed to load billing invoices.'
    )
    return (rows ?? []).map(normalizeDetail)
  }

  const repo: BillingRepository = {
    mode: 'supabase',

    async getDashboardSummary(): Promise<BillingDashboardSummary> {
      const [details, queue] = await Promise.all([
        fetchAllDetails(),
        repo.listDispensingBillingQueue(),
      ])

      const todayIST = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())

      let totalInvoicedPaise = 0
      let totalPaidPaise = 0
      let outstandingPaise = 0
      let todaysCollectionsPaise = 0
      let outstandingCount = 0
      let partialCount = 0
      let paidCount = 0
      let draftCount = 0
      let overdueCount = 0

      for (const d of details) {
        const inv = d.invoice
        if (inv.status === 'DRAFT') draftCount += 1
        if (inv.status === 'PAID') paidCount += 1
        if (inv.status === 'PARTIALLY_PAID') partialCount += 1
        if (inv.status === 'OVERDUE') overdueCount += 1

        if (inv.status !== 'CANCELLED' && inv.status !== 'DRAFT') {
          totalInvoicedPaise += toPaise(inv.total)
          totalPaidPaise += toPaise(inv.amount_paid)
          const bal = toPaise(inv.outstanding_balance)
          outstandingPaise += bal
          if (bal > 0) outstandingCount += 1
        }

        for (const p of d.payments) {
          const paidDate = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(p.paid_at))
          if (paidDate === todayIST) {
            todaysCollectionsPaise += toPaise(p.amount)
          }
        }
      }

      return {
        total_invoices: details.length,
        outstanding_invoices_count: outstandingCount,
        partially_paid_count: partialCount,
        paid_count: paidCount,
        draft_count: draftCount,
        overdue_count: overdueCount,
        total_invoiced_amount: fromPaise(totalInvoicedPaise),
        total_payments_received: fromPaise(totalPaidPaise),
        outstanding_balance: fromPaise(outstandingPaise),
        todays_collections_ist: fromPaise(todaysCollectionsPaise),
        unbilled_dispensing_count: queue.filter(
          (q) => q.billing_status === 'UNBILLED'
        ).length,
      }
    },

    async listPatients(): Promise<BillingPatientOption[]> {
      const rows = await callRpc<BillingPatientOption[]>(
        'get_billing_patients',
        undefined,
        'Failed to load billing patients.'
      )
      return rows ?? []
    },

    async listInvoices(
      filters?: InvoiceListFilters
    ): Promise<InvoiceSummaryView[]> {
      const details = await fetchAllDetails()
      let items = details.map((d) => d.invoice)

      if (filters?.status && filters.status !== 'all') {
        items = items.filter((i) => i.status === filters.status)
      }
      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        items = items.filter(
          (i) =>
            i.invoice_number.toLowerCase().includes(q) ||
            i.patient_name.toLowerCase().includes(q) ||
            i.patient_mrn.toLowerCase().includes(q)
        )
      }
      if (filters?.date) {
        items = items.filter((i) => {
          const istDate = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(i.created_at))
          return istDate === filters.date
        })
      }
      return items
    },

    async getInvoiceById(invoiceId: string): Promise<InvoiceDetailView | null> {
      const rows = await fetchAllDetails(invoiceId)
      return rows[0] ?? null
    },

    async createInvoice(
      input: CreateInvoiceInput,
      _actor: BillingActorContext
    ): Promise<InvoiceDetailView> {
      void _actor
      const invoiceId = await callRpc<string>(
        'create_manual_invoice',
        {
          p_patient_id: input.patient_id,
          p_items: input.items,
          p_encounter_id: input.encounter_id ?? null,
          p_discount: input.discount ?? 0,
          p_tax: input.tax ?? 0,
          p_due_date: input.due_date ?? null,
          p_notes: input.notes ?? null,
          p_issue_immediately: input.issue_immediately ?? true,
        },
        'Failed to create invoice.'
      )
      const detail = await repo.getInvoiceById(invoiceId)
      if (!detail) {
        throw new BillingRepositoryError('NOT_FOUND', 'Created invoice not found.')
      }
      return detail
    },

    async listDispensingBillingQueue(): Promise<DispensingBillingQueueItem[]> {
      const rows = await callRpc<DispensingBillingQueueItem[]>(
        'get_billing_dispensing_queue',
        undefined,
        'Failed to load dispensing billing queue.'
      )
      return (rows ?? []).map((item) => ({
        ...item,
        handoff: {
          ...item.handoff,
          estimated_total: Number(item.handoff.estimated_total),
          items: (item.handoff.items ?? []).map((li) => ({
            ...li,
            unit_selling_price: Number(li.unit_selling_price),
            line_total: Number(li.line_total),
          })),
        },
      }))
    },

    async generateInvoiceFromDispensing(
      input: GenerateDispensingInvoiceInput,
      _actor: BillingActorContext
    ): Promise<InvoiceDetailView> {
      void _actor
      const rxId = input.source_reference.replace(/^DISPENSE:/i, '').trim()
      const invoiceId = await callRpc<string>(
        'generate_invoice_from_dispensing',
        {
          p_prescription_id: rxId,
          p_discount: input.discount ?? 0,
          p_tax: input.tax ?? 0,
          p_due_date: input.due_date ?? null,
          p_notes: input.notes ?? null,
        },
        'Failed to generate invoice from dispensing.'
      )
      const detail = await repo.getInvoiceById(invoiceId)
      if (!detail) {
        throw new BillingRepositoryError('NOT_FOUND', 'Generated invoice not found.')
      }
      return detail
    },

    async listPayments(
      filters?: PaymentListFilters
    ): Promise<PaymentWithDetails[]> {
      const details = await fetchAllDetails(filters?.invoiceId)
      let payments = details
        .flatMap((d) => d.payments)
        .sort((a, b) => b.paid_at.localeCompare(a.paid_at))

      if (filters?.method && filters.method !== 'all') {
        payments = payments.filter((p) => p.payment_method === filters.method)
      }
      if (filters?.search) {
        const q = filters.search.trim().toLowerCase()
        payments = payments.filter(
          (p) =>
            p.invoice_number.toLowerCase().includes(q) ||
            p.patient_name.toLowerCase().includes(q) ||
            p.patient_mrn.toLowerCase().includes(q) ||
            (p.reference_number?.toLowerCase().includes(q) ?? false)
        )
      }
      if (filters?.date) {
        payments = payments.filter((p) => {
          const istDate = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(p.paid_at))
          return istDate === filters.date
        })
      }
      return payments
    },

    async recordPayment(
      input: RecordPaymentInput,
      _actor: BillingActorContext
    ): Promise<RecordPaymentResult> {
      void _actor
      const idemKey =
        input.idempotency_key?.trim() &&
        /^[A-Za-z0-9._:-]{8,128}$/.test(input.idempotency_key.trim())
          ? input.idempotency_key.trim()
          : `pay_${randomUUID()}`

      const res = await callRpc<{ payment_id: string; invoice_id: string }>(
        'record_invoice_payment',
        {
          p_invoice_id: input.invoice_id,
          p_amount: input.amount,
          p_payment_method: input.payment_method,
          p_idempotency_key: idemKey,
          p_reference_number: input.reference_number ?? null,
          p_notes: input.notes ?? null,
        },
        'Failed to record payment.'
      )

      const detail = await repo.getInvoiceById(res.invoice_id)
      const payment = detail?.payments.find((p) => p.id === res.payment_id)
      if (!detail || !payment) {
        throw new BillingRepositoryError(
          'NOT_FOUND',
          'Payment recorded, but refreshed invoice/payment record could not be loaded.'
        )
      }

      return { payment, invoice: detail.invoice }
    },

    async getPatientBillingHandoff(
      _patientId: string
    ): Promise<PatientBillingInvoiceView[]> {
      void _patientId
      // Always derived strictly from auth.uid() inside get_patient_billing_invoices()
      const rows = await callRpc<PatientBillingInvoiceView[]>(
        'get_patient_billing_invoices',
        undefined,
        'Failed to load patient invoices.'
      )
      return (rows ?? []).map((inv) => ({
        ...inv,
        subtotal: Number(inv.subtotal),
        discount: Number(inv.discount),
        tax: Number(inv.tax),
        total: Number(inv.total),
        amount_paid: Number(inv.amount_paid),
        outstanding_balance: Number(inv.outstanding_balance),
        items: (inv.items ?? []).map((it) => ({
          ...it,
          quantity: Number(it.quantity),
          unit_price: Number(it.unit_price),
          discount: Number(it.discount),
          total: Number(it.total),
        })),
        payments: (inv.payments ?? []).map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
      }))
    },
  }

  return repo
}
