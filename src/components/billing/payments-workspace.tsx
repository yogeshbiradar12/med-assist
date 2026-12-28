'use client'

import Link from 'next/link'
import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Filter,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { PaymentMethod } from '@/types/database'
import type {
  InvoiceSummaryView,
  PaymentWithDetails,
} from '@/lib/billing/types'
import {
  formatBillingISTDateTime,
  formatINR,
  PAYMENT_METHOD_META,
  PAYMENT_METHODS,
} from '@/lib/billing/utils'
import { PaymentMethodBadge } from './billing-badges'
import { RecordPaymentModal } from './record-payment-modal'

export function PaymentsWorkspace({
  payments,
  payableInvoices,
  filters,
  openRecordOnMount = false,
}: {
  payments: PaymentWithDetails[]
  payableInvoices: InvoiceSummaryView[]
  filters: {
    search: string
    method: 'all' | PaymentMethod
    date: string
  }
  openRecordOnMount?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()

  const [searchInput, setSearchInput] = useState(filters.search)
  const [methodInput, setMethodInput] = useState(filters.method)
  const [dateInput, setDateInput] = useState(filters.date)
  const [modalOpen, setModalOpen] = useState(openRecordOnMount)
  const [feedback, setFeedback] = useState<string | null>(null)

  const hasFilters = Boolean(
    filters.search || filters.method !== 'all' || filters.date
  )

  function applyFilters(e: React.FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    if (searchInput.trim()) params.set('q', searchInput.trim())
    if (methodInput !== 'all') params.set('method', methodInput)
    if (dateInput) params.set('date', dateInput)
    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  function clearFilters() {
    setSearchInput('')
    setMethodInput('all')
    setDateInput('')
    router.push(pathname)
  }

  return (
    <div className="space-y-6">
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-emerald-100 text-emerald-700">
              <CreditCard className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Payment Management
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Record full or partial manual payments against issued invoices
                and review immutable IST payment history.
              </p>
            </div>
          </div>

          <Button type="button" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Record Payment
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="premium-card overflow-hidden">
        <div className="border-b border-border p-5">
          <form onSubmit={applyFilters} className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search invoice #, patient, MRN, or reference..."
                className="premium-input w-full border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={methodInput}
                onChange={(e) =>
                  setMethodInput(e.target.value as 'all' | PaymentMethod)
                }
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                <option value="all">All Payment Methods</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_META[m].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <input
                type="date"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                aria-label="Filter by payment date (IST)"
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>

            <div className="flex items-center gap-2 md:col-span-2">
              <Button type="submit" size="sm">
                <Filter className="h-3.5 w-3.5" />
                Apply
              </Button>
              {hasFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearFilters}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </form>
        </div>

        {payments.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-muted-foreground">
            No payment records match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-slate-50/90 text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">
                    Date &amp; Time (IST)
                  </th>
                  <th className="px-4 py-3.5 font-semibold">Invoice</th>
                  <th className="px-4 py-3.5 font-semibold">Patient</th>
                  <th className="px-4 py-3.5 font-semibold">Method</th>
                  <th className="px-4 py-3.5 font-semibold">Reference</th>
                  <th className="px-4 py-3.5 font-semibold">Recorded By</th>
                  <th className="px-5 py-3.5 text-right font-semibold">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3.5 text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-[#0F172A]">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        {formatBillingISTDateTime(pay.paid_at)} IST
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono font-semibold">
                      <Link
                        href={`/dashboard/billing/invoices/${pay.invoice_id}`}
                        className="text-[#0F766E] hover:underline"
                      >
                        {pay.invoice_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#0F172A]">
                        {pay.patient_name}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {pay.patient_mrn}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <PaymentMethodBadge method={pay.payment_method} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-muted-foreground">
                      {pay.reference_number ?? '—'}
                    </td>
                    <td className="px-4 py-3.5">{pay.received_by_name}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right text-sm font-bold tabular-nums text-emerald-700">
                      {formatINR(pay.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <RecordPaymentModal
          payableInvoices={payableInvoices}
          onClose={() => setModalOpen(false)}
          onSuccess={(msg) => {
            setModalOpen(false)
            setFeedback(msg)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
