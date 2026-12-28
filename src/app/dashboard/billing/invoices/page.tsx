import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  FilePlus2,
  FileText,
  Filter,
  Search,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getInvoicesPageData } from '@/lib/billing/queries'
import {
  formatBillingISTDate,
  formatINR,
  INVOICE_STATUS_META,
  INVOICE_STATUSES,
} from '@/lib/billing/utils'
import {
  BillingPreviewBanner,
  BillingUnavailableCard,
  InvoiceStatusBadge,
} from '@/components/billing/billing-badges'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Invoices' }

const ROUTE_PATH = '/dashboard/billing/invoices'

type PageProps = {
  searchParams: Promise<{ q?: string; status?: string; date?: string }>
}

export default function BillingInvoicesPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-72 rounded-2xl border bg-slate-100" />
        </div>
      }
    >
      <InvoicesContent searchParams={searchParams} />
    </Suspense>
  )
}

async function InvoicesContent({ searchParams }: PageProps) {
  await requirePageAuth(ROUTE_PATH)
  const params = await searchParams
  const result = await getInvoicesPageData({
    q: params.q,
    status: params.status,
    date: params.date,
  })

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/billing"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to billing overview
      </Link>

      {result.status === 'unavailable' && (
        <BillingUnavailableCard
          title="Invoice Management Unavailable"
          reason={result.reason}
          isDevelopment={result.isDevelopment}
        />
      )}

      {result.status === 'error' && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
          <span>{result.message}</span>
        </div>
      )}

      {result.status === 'ready' && (
        <>
          {result.mode === 'mock' && <BillingPreviewBanner />}

          <div className="premium-card p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div className="premium-icon bg-[#0F766E]/10 text-[#0F766E]">
                  <FileText className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-[#0F172A]">
                    Invoices
                  </h1>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Search, filter, inspect balances, and print hospital billing
                    invoices.
                  </p>
                </div>
              </div>

              <Link
                href="/dashboard/billing/invoices/new"
                className="premium-button inline-flex items-center gap-1.5 self-start px-4 py-2 text-xs sm:self-auto"
              >
                <FilePlus2 className="h-4 w-4" />
                Create Invoice
              </Link>
            </div>
          </div>

          <div className="premium-card overflow-hidden">
            <div className="border-b border-border p-5">
              <form action={ROUTE_PATH} method="get" className="grid gap-3 md:grid-cols-12">
                <div className="relative md:col-span-5">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    name="q"
                    defaultValue={result.filters.search}
                    placeholder="Search invoice #, patient name, or MRN..."
                    className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <select
                    name="status"
                    defaultValue={
                      result.filters.status === 'all' ? '' : result.filters.status
                    }
                    className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                  >
                    <option value="">All Statuses</option>
                    {INVOICE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {INVOICE_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <input
                    type="date"
                    name="date"
                    defaultValue={result.filters.date}
                    aria-label="Filter by invoice date (IST)"
                    className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div className="flex items-center gap-2 md:col-span-2">
                  <button
                    type="submit"
                    className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                  >
                    <Filter className="h-3.5 w-3.5" />
                    Filter
                  </button>
                  {(result.filters.search ||
                    result.filters.status !== 'all' ||
                    result.filters.date) && (
                    <Link
                      href={ROUTE_PATH}
                      className="premium-button-outline inline-flex items-center px-3 py-2 text-xs"
                    >
                      Clear
                    </Link>
                  )}
                </div>
              </form>
            </div>

            {result.invoices.length === 0 ? (
              <div className="px-6 py-14 text-center text-sm text-muted-foreground">
                No invoices match your filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-slate-50/90 text-muted-foreground">
                    <tr>
                      <th className="px-5 py-3.5 font-semibold">Invoice #</th>
                      <th className="px-4 py-3.5 font-semibold">Patient</th>
                      <th className="px-4 py-3.5 font-semibold">Date (IST)</th>
                      <th className="px-4 py-3.5 font-semibold">Status</th>
                      <th className="px-4 py-3.5 text-right font-semibold">
                        Total
                      </th>
                      <th className="px-4 py-3.5 text-right font-semibold">
                        Paid
                      </th>
                      <th className="px-4 py-3.5 text-right font-semibold">
                        Balance
                      </th>
                      <th className="px-5 py-3.5 text-right font-semibold">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {result.invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono font-semibold text-[#0F172A]">
                          {inv.invoice_number}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#0F172A]">
                            {inv.patient_name}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {inv.patient_mrn}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-muted-foreground">
                          {formatBillingISTDate(inv.created_at)}
                        </td>
                        <td className="px-4 py-3.5">
                          <InvoiceStatusBadge status={inv.status} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold tabular-nums text-[#0F172A]">
                          {formatINR(inv.total)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-emerald-700">
                          {formatINR(inv.amount_paid)}
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3.5 text-right font-bold tabular-nums ${
                            inv.outstanding_balance > 0
                              ? 'text-[#DC2626]'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatINR(inv.outstanding_balance)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <Link
                            href={`/dashboard/billing/invoices/${inv.id}`}
                            className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
