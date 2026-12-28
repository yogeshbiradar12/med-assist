import { FlaskConical, ShieldAlert } from 'lucide-react'
import type { InvoiceStatus, PaymentMethod } from '@/types/database'
import { INVOICE_STATUS_META, PAYMENT_METHOD_META } from '@/lib/billing/utils'

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const meta = INVOICE_STATUS_META[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  )
}

export function PaymentMethodBadge({ method }: { method: PaymentMethod }) {
  const meta = PAYMENT_METHOD_META[method]
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  )
}

export function BillingPreviewBanner() {
  return (
    <div
      role="status"
      className="print:hidden flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-200/70 text-amber-800">
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold">
            Preview Mode — Fictional Billing Data (No Database Writes)
          </p>
          <p className="text-xs text-amber-800">
            Invoices and manually recorded payments stay isolated to your local
            development session and do not charge real payment gateways.
          </p>
        </div>
      </div>
      <span className="rounded-full border border-amber-300 bg-white/80 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
        Dev Preview Only
      </span>
    </div>
  )
}

export function BillingUnavailableCard({
  title,
  reason,
  isDevelopment,
}: {
  title: string
  reason: string
  isDevelopment: boolean
}) {
  return (
    <div
      role="alert"
      className="premium-card border-amber-200 bg-amber-50/60 p-6"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-lg font-bold text-[#0F172A]">{title}</h1>
          <p className="text-sm text-muted-foreground">{reason}</p>
          {isDevelopment && (
            <p className="rounded-lg border border-amber-200 bg-white/80 px-3 py-2 font-mono text-xs text-amber-950">
              Local development preview: add{' '}
              <strong>BILLING_MOCK_MODE=true</strong> to{' '}
              <code>.env.local</code> and restart the dev server.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
