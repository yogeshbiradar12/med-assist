import 'server-only'

import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { createClient } from '@/lib/supabase/server'
import type { InvoiceStatus, PaymentMethod } from '@/types/database'
import {
  getBillingRepository,
  isBillingMockModeEnabled,
} from './repository'
import {
  BillingRepositoryError,
  type BillingDashboardSummary,
  type BillingDataSourceMode,
  type BillingPatientOption,
  type DispensingBillingQueueItem,
  type InvoiceDetailView,
  type InvoiceSummaryView,
  type PaymentWithDetails,
} from './types'
import {
  getBillingTodayISTDate,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
} from './utils'

const VALID_INVOICE_STATUSES = new Set<InvoiceStatus>(INVOICE_STATUSES)
const VALID_PAYMENT_METHODS = new Set<PaymentMethod>(PAYMENT_METHODS)

async function requireBillingUser() {
  const user = await getCurrentUser()
  if (!user || !PERMISSIONS.canManageBilling.includes(user.profile.role)) {
    throw new Error('Billing access denied.')
  }
  return user
}

// ─── Billing Dashboard Data ───────────────────────────────────────────────────

export type BillingDashboardData =
  | {
      mode: 'mock'
      summary: BillingDashboardSummary
      recentInvoices: InvoiceSummaryView[]
      recentPayments: PaymentWithDetails[]
      outstandingInvoices: InvoiceSummaryView[]
    }
  | {
      mode: 'live'
      stats: {
        draftInvoices: number | null
        pendingPayments: number | null
        paidToday: number | null
        hasQueryError: boolean
      }
      isDevelopment: boolean
    }

export async function getBillingDashboardData(): Promise<BillingDashboardData> {
  const user = await requireBillingUser()

  if (isBillingMockModeEnabled()) {
    const repo = getBillingRepository(user.id)
    const [summary, allInvoices, allPayments] = await Promise.all([
      repo.getDashboardSummary(),
      repo.listInvoices(),
      repo.listPayments(),
    ])

    const outstandingInvoices = allInvoices
      .filter(
        (inv) =>
          inv.status === 'OVERDUE' ||
          inv.status === 'PARTIALLY_PAID' ||
          inv.status === 'ISSUED'
      )
      .slice(0, 5)

    return {
      mode: 'mock',
      summary,
      recentInvoices: allInvoices.slice(0, 5),
      recentPayments: allPayments.slice(0, 5),
      outstandingInvoices,
    }
  }

  // Live mode (or production): preserve safe read-only counts in IST, no mock fallback
  const supabase = await createClient()
  const todayISTStart = `${getBillingTodayISTDate()}T00:00:00+05:30`

  const [drafts, pending, paid] = await Promise.all([
    supabase
      .from('invoices')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'DRAFT'),
    supabase
      .from('invoices')
      .select('*', { count: 'exact', head: true })
      .in('status', ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']),
    supabase
      .from('invoices')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'PAID')
      .gte('updated_at', todayISTStart),
  ])

  const hasQueryError = Boolean(drafts.error || pending.error || paid.error)

  return {
    mode: 'live',
    stats: {
      draftInvoices: drafts.error ? null : drafts.count,
      pendingPayments: pending.error ? null : pending.count,
      paidToday: paid.error ? null : paid.count,
      hasQueryError,
    },
    isDevelopment: process.env.NODE_ENV === 'development',
  }
}

// ─── Invoices List Query ──────────────────────────────────────────────────────

export type InvoicesPageResult =
  | {
      status: 'ready'
      mode: BillingDataSourceMode
      invoices: InvoiceSummaryView[]
      filters: {
        search: string
        status: 'all' | InvoiceStatus
        date: string
      }
    }
  | { status: 'unavailable'; reason: string; isDevelopment: boolean }
  | { status: 'error'; message: string }

export async function getInvoicesPageData(rawFilters: {
  q?: string
  status?: string
  date?: string
}): Promise<InvoicesPageResult> {
  const user = await requireBillingUser()

  const search =
    typeof rawFilters.q === 'string' ? rawFilters.q.trim().slice(0, 100) : ''
  const rawStatus =
    typeof rawFilters.status === 'string'
      ? rawFilters.status.trim().toUpperCase()
      : ''
  const status: 'all' | InvoiceStatus = VALID_INVOICE_STATUSES.has(
    rawStatus as InvoiceStatus
  )
    ? (rawStatus as InvoiceStatus)
    : 'all'
  const rawDate =
    typeof rawFilters.date === 'string' ? rawFilters.date.trim() : ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : ''

  try {
    const repo = getBillingRepository(user.id)
    const invoices = await repo.listInvoices({
      search: search || undefined,
      status,
      date: date || undefined,
    })

    return {
      status: 'ready',
      mode: repo.mode,
      invoices,
      filters: { search, status, date },
    }
  } catch (err) {
    if (
      err instanceof BillingRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }
    return { status: 'error', message: 'Unable to load invoices.' }
  }
}

// ─── Create Invoice Page Data ─────────────────────────────────────────────────

export type CreateInvoicePageResult =
  | {
      status: 'ready'
      mode: BillingDataSourceMode
      patients: BillingPatientOption[]
    }
  | { status: 'unavailable'; reason: string; isDevelopment: boolean }
  | { status: 'error'; message: string }

export async function getCreateInvoicePageData(): Promise<CreateInvoicePageResult> {
  const user = await requireBillingUser()
  try {
    const repo = getBillingRepository(user.id)
    const patients = await repo.listPatients()
    return { status: 'ready', mode: repo.mode, patients }
  } catch (err) {
    if (
      err instanceof BillingRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }
    return { status: 'error', message: 'Unable to initialize invoice form.' }
  }
}

// ─── Invoice Detail Query ─────────────────────────────────────────────────────

export type InvoiceDetailPageResult =
  | { status: 'ready'; mode: BillingDataSourceMode; detail: InvoiceDetailView }
  | { status: 'not_found' }
  | { status: 'unavailable'; reason: string; isDevelopment: boolean }
  | { status: 'error'; message: string }

export async function getInvoiceDetailPageData(
  invoiceId: string
): Promise<InvoiceDetailPageResult> {
  const user = await requireBillingUser()
  try {
    const repo = getBillingRepository(user.id)
    const detail = await repo.getInvoiceById(invoiceId.trim())
    if (!detail) return { status: 'not_found' }
    return { status: 'ready', mode: repo.mode, detail }
  } catch (err) {
    if (
      err instanceof BillingRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }
    return { status: 'error', message: 'Unable to load invoice details.' }
  }
}

// ─── Dispensing Billing Queue Query ───────────────────────────────────────────

export type DispensingBillingPageResult =
  | {
      status: 'ready'
      mode: BillingDataSourceMode
      items: DispensingBillingQueueItem[]
    }
  | { status: 'unavailable'; reason: string; isDevelopment: boolean }
  | { status: 'error'; message: string }

export async function getDispensingBillingQueueData(): Promise<DispensingBillingPageResult> {
  const user = await requireBillingUser()
  try {
    const repo = getBillingRepository(user.id)
    const items = await repo.listDispensingBillingQueue()
    return { status: 'ready', mode: repo.mode, items }
  } catch (err) {
    if (
      err instanceof BillingRepositoryError &&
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
      message: 'Unable to load dispensing billing queue.',
    }
  }
}

// ─── Payments List Query ──────────────────────────────────────────────────────

export type PaymentsPageResult =
  | {
      status: 'ready'
      mode: BillingDataSourceMode
      payments: PaymentWithDetails[]
      payableInvoices: InvoiceSummaryView[]
      filters: {
        search: string
        method: 'all' | PaymentMethod
        date: string
      }
    }
  | { status: 'unavailable'; reason: string; isDevelopment: boolean }
  | { status: 'error'; message: string }

export async function getPaymentsPageData(rawFilters: {
  q?: string
  method?: string
  date?: string
}): Promise<PaymentsPageResult> {
  const user = await requireBillingUser()

  const search =
    typeof rawFilters.q === 'string' ? rawFilters.q.trim().slice(0, 100) : ''
  const rawMethod =
    typeof rawFilters.method === 'string'
      ? rawFilters.method.trim().toUpperCase()
      : ''
  const method: 'all' | PaymentMethod = VALID_PAYMENT_METHODS.has(
    rawMethod as PaymentMethod
  )
    ? (rawMethod as PaymentMethod)
    : 'all'
  const rawDate =
    typeof rawFilters.date === 'string' ? rawFilters.date.trim() : ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : ''

  try {
    const repo = getBillingRepository(user.id)
    const [payments, allInvoices] = await Promise.all([
      repo.listPayments({
        search: search || undefined,
        method,
        date: date || undefined,
      }),
      repo.listInvoices(),
    ])

    const payableInvoices = allInvoices.filter(
      (inv) =>
        (inv.status === 'ISSUED' ||
          inv.status === 'PARTIALLY_PAID' ||
          inv.status === 'OVERDUE') &&
        inv.outstanding_balance > 0
    )

    return {
      status: 'ready',
      mode: repo.mode,
      payments,
      payableInvoices,
      filters: { search, method, date },
    }
  } catch (err) {
    if (
      err instanceof BillingRepositoryError &&
      (err.code === 'MOCK_MODE_DISABLED' || err.code === 'NOT_IMPLEMENTED')
    ) {
      return {
        status: 'unavailable',
        reason: err.message,
        isDevelopment: process.env.NODE_ENV === 'development',
      }
    }
    return { status: 'error', message: 'Unable to load payment records.' }
  }
}
