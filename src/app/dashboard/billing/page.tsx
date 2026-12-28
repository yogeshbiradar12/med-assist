import Link from 'next/link'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  IndianRupee,
  Receipt,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getBillingDashboardData } from '@/lib/billing/queries'
import {
  formatBillingISTDate,
  formatBillingISTDateTime,
  formatINR,
  getBillingTodayISTDate,
} from '@/lib/billing/utils'
import { StatCard } from '@/components/dashboard/shell'
import {
  BillingPreviewBanner,
  InvoiceStatusBadge,
  PaymentMethodBadge,
} from '@/components/billing/billing-badges'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Billing Dashboard' }

export default async function BillingDashboardPage() {
  const user = await requirePageAuth('/dashboard/billing')
  const data = await getBillingDashboardData()
  const todayIST = getBillingTodayISTDate()

  return (
    <div className="space-y-6 animate-enter">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Billing Overview</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Welcome, {user.profile.full_name}. Here&apos;s the hospital billing
          and collections summary.
        </p>
      </div>

      {/* ─── MOCK PREVIEW MODE ────────────────────────────────────────────── */}
      {data.mode === 'mock' && (
        <>
          <BillingPreviewBanner />

          {/* Interactive Invoice Count KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Invoices"
              value={data.summary.total_invoices}
              icon={FileText}
              note={`${data.summary.draft_count} draft · ${data.summary.unbilled_dispensing_count} unbilled Rx`}
              href="/dashboard/billing/invoices"
            />
            <StatCard
              label="Outstanding Invoices"
              value={data.summary.outstanding_invoices_count}
              icon={AlertCircle}
              bg="bg-orange-100"
              color="text-orange-700"
              note={`${data.summary.overdue_count} overdue`}
              href={
                data.summary.overdue_count > 0
                  ? '/dashboard/billing/invoices?status=OVERDUE'
                  : '/dashboard/billing/invoices?status=ISSUED'
              }
            />
            <StatCard
              label="Partially Paid"
              value={data.summary.partially_paid_count}
              icon={Clock}
              bg="bg-amber-100"
              color="text-amber-700"
              note="Balance remaining"
              href="/dashboard/billing/invoices?status=PARTIALLY_PAID"
            />
            <StatCard
              label="Fully Paid"
              value={data.summary.paid_count}
              icon={CheckCircle2}
              bg="bg-emerald-100"
              color="text-emerald-700"
              note="Settled invoices"
              href="/dashboard/billing/invoices?status=PAID"
            />
          </div>

          {/* Interactive Financial Totals KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Invoiced"
              value={formatINR(data.summary.total_invoiced_amount)}
              icon={IndianRupee}
              bg="bg-sky-100"
              color="text-sky-700"
              note="Excluding cancelled"
              href="/dashboard/billing/invoices"
            />
            <StatCard
              label="Payments Received"
              value={formatINR(data.summary.total_payments_received)}
              icon={CreditCard}
              bg="bg-emerald-100"
              color="text-emerald-700"
              note="Cumulative receipts"
              href="/dashboard/billing/payments"
            />
            <StatCard
              label="Outstanding Balance"
              value={formatINR(data.summary.outstanding_balance)}
              icon={AlertTriangle}
              bg="bg-red-100"
              color="text-[#DC2626]"
              note="Uncollected receivables"
              href="/dashboard/billing/payments?action=record"
            />
            <StatCard
              label="Today's Collections (IST)"
              value={formatINR(data.summary.todays_collections_ist)}
              icon={Activity}
              note="Asia/Kolkata calendar day"
              href={`/dashboard/billing/payments?date=${todayIST}`}
            />
          </div>

          {/* Alerts: Unbilled Dispensing + Overdue / Outstanding */}
          <div className="grid gap-3 md:grid-cols-2">
            {data.summary.unbilled_dispensing_count > 0 && (
              <Link
                href="/dashboard/billing/dispensing"
                className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 smooth-interaction hover:border-amber-300"
              >
                <div className="flex items-start gap-3">
                  <Receipt className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <p className="text-sm font-semibold text-amber-950">
                      {data.summary.unbilled_dispensing_count} completed
                      pharmacy{' '}
                      {data.summary.unbilled_dispensing_count === 1
                        ? 'dispensing awaits'
                        : 'dispensings await'}{' '}
                      invoicing
                    </p>
                    <p className="mt-0.5 text-xs text-amber-800">
                      Review Dispensing Billing Queue to generate medicine
                      invoices.
                    </p>
                  </div>
                </div>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              </Link>
            )}

            {data.outstandingInvoices.length > 0 && (
              <Link
                href="/dashboard/billing/invoices?status=OVERDUE"
                className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50/80 p-4 smooth-interaction hover:border-red-300"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
                  <div>
                    <p className="text-sm font-semibold text-red-950">
                      {data.summary.outstanding_invoices_count} outstanding{' '}
                      {data.summary.outstanding_invoices_count === 1
                        ? 'invoice'
                        : 'invoices'}{' '}
                      ({formatINR(data.summary.outstanding_balance)} due)
                    </p>
                    <p className="mt-0.5 text-xs text-red-800">
                      {data.summary.overdue_count} overdue · Follow up or record
                      counter payments.
                    </p>
                  </div>
                </div>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              </Link>
            )}
          </div>

          {/* Recent Invoices & Recent Payments */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="premium-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Recent Invoices
                </h2>
                <Link
                  href="/dashboard/billing/invoices"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  View All <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-border">
                {data.recentInvoices.map((inv) => (
                  <Link
                    key={inv.id}
                    href={`/dashboard/billing/invoices/${inv.id}`}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs transition-colors hover:bg-slate-50/70"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#0F172A]">
                        {inv.invoice_number}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {inv.patient_name} ·{' '}
                        {formatBillingISTDate(inv.created_at)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold tabular-nums text-[#0F172A]">
                        {formatINR(inv.total)}
                      </p>
                      <div className="mt-1">
                        <InvoiceStatusBadge status={inv.status} />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            <section className="premium-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Recent Payments
                </h2>
                <Link
                  href="/dashboard/billing/payments"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  View History <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-border">
                {data.recentPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {pay.patient_name}{' '}
                        <span className="font-mono text-muted-foreground">
                          ({pay.invoice_number})
                        </span>
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {formatBillingISTDateTime(pay.paid_at)} IST
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold tabular-nums text-emerald-700">
                        {formatINR(pay.amount)}
                      </p>
                      <div className="mt-1">
                        <PaymentMethodBadge method={pay.payment_method} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {/* ─── LIVE / NON-MOCK MODE (FAIL-CLOSED, NO MOCK FALLBACK) ─────────── */}
      {data.mode === 'live' && (
        <>
          {data.stats.hasQueryError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <span>Some live billing statistics are currently unavailable.</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Draft Invoices"
              value={data.stats.draftInvoices ?? 'Unavailable'}
              icon={FileText}
              href="/dashboard/billing/invoices?status=DRAFT"
            />
            <StatCard
              label="Pending Payments"
              value={data.stats.pendingPayments ?? 'Unavailable'}
              icon={AlertCircle}
              bg="bg-orange-100"
              color="text-orange-700"
              note="Issued / partially paid / overdue"
              href="/dashboard/billing/payments"
            />
            <StatCard
              label="Paid Today (IST)"
              value={data.stats.paidToday ?? 'Unavailable'}
              icon={CreditCard}
              bg="bg-green-100"
              color="text-green-700"
              href="/dashboard/billing/invoices?status=PAID"
            />
            <StatCard
              label="Live Billing RPCs"
              value="Pending"
              icon={Activity}
              bg="bg-sky-100"
              color="text-sky-700"
              note="Awaiting migration 027+"
            />
          </div>

          <div
            role="status"
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700"
          >
            <p className="font-semibold text-[#0F172A]">
              Live Billing Write &amp; Payment RPCs Pending Supabase Integration
            </p>
            <p className="mt-1">
              Invoice creation and payment recording require coordinated
              Supabase RPCs (027+).
              {data.isDevelopment && (
                <>
                  {' '}
                  For local fictional preview, add{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px]">
                    BILLING_MOCK_MODE=true
                  </code>{' '}
                  to <code>.env.local</code> and restart the dev server.
                </>
              )}
            </p>
          </div>
        </>
      )}
    </div>
  )
}
