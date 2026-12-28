'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FilePlus2,
  Loader2,
  Pill,
  Receipt,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { generateDispensingInvoiceAction } from '@/lib/billing/actions'
import type { DispensingBillingQueueItem } from '@/lib/billing/types'
import { formatBillingISTDateTime, formatINR } from '@/lib/billing/utils'

export function DispensingBillingClient({
  items,
}: {
  items: DispensingBillingQueueItem[]
}) {
  const router = useRouter()
  const [generatingRef, setGeneratingRef] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleGenerate(sourceReference: string) {
    setError(null)
    setGeneratingRef(sourceReference)
    startTransition(async () => {
      const res = await generateDispensingInvoiceAction({
        source_reference: sourceReference,
      })
      setGeneratingRef(null)
      if (!res.success || !res.data) {
        setError(res.error ?? 'Unable to generate invoice.')
        return
      }
      router.push(`/dashboard/billing/invoices/${res.data.invoice.id}`)
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-[#0F766E]/10 text-[#0F766E]">
            <Receipt className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Dispensing Billing Queue
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Generate medicine invoices from completed pharmacy dispensing
              handoffs. Bills actual dispensed medicines at batch selling prices
              without re-deducting inventory.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
          <span>{error}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="premium-card p-12 text-center text-sm text-muted-foreground">
          No completed dispensing handoffs available for billing.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map(({ handoff, billing_status, invoice_id, invoice_number }) => {
            const isBusy =
              isPending && generatingRef === handoff.source_reference
            return (
              <div
                key={handoff.source_reference}
                className="premium-card p-5 space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#0F172A]">
                        RX-{handoff.prescription_id.slice(0, 8).toUpperCase()}
                      </span>
                      {billing_status === 'INVOICED' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Invoiced ({invoice_number})
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          Pending Invoice
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Patient: <strong className="text-[#0F172A]">{handoff.patient_name}</strong> ({handoff.patient_mrn}) · Dispensed{' '}
                      {formatBillingISTDateTime(handoff.dispensed_at)} IST by{' '}
                      {handoff.dispensed_by_name}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      Source Key: {handoff.source_reference}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Est. Charges
                      </p>
                      <p className="text-base font-bold tabular-nums text-[#0F766E]">
                        {formatINR(handoff.estimated_total)}
                      </p>
                    </div>

                    {billing_status === 'INVOICED' && invoice_id ? (
                      <Link
                        href={`/dashboard/billing/invoices/${invoice_id}`}
                        className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View Invoice
                      </Link>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleGenerate(handoff.source_reference)}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FilePlus2 className="h-3.5 w-3.5" />
                        )}
                        Generate Invoice
                      </Button>
                    )}
                  </div>
                </div>

                {/* Actual Dispensed Medicines Table */}
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-slate-50 text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">
                          Actual Dispensed Medicine
                        </th>
                        <th className="px-3 py-2.5 font-semibold">Batch</th>
                        <th className="px-3 py-2.5 text-right font-semibold">
                          Qty
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold">
                          Batch Price
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Line Total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {handoff.items.map((line) => (
                        <tr key={line.source_line_reference}>
                          <td className="px-4 py-2.5">
                            <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                              <Pill className="h-3.5 w-3.5 text-[#0F766E]" />
                              {line.actual_dispensed_medicine_name}
                              {line.is_substituted && (
                                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                                  Approved Substitution
                                </span>
                              )}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {line.batch_number}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {line.quantity}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {formatINR(line.unit_selling_price)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                            {formatINR(line.line_total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
