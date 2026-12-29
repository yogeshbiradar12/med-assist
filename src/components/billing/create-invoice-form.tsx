'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, FilePlus2, Loader2, Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { createInvoiceAction } from '@/lib/billing/actions'
import type { BillingPatientOption } from '@/lib/billing/types'
import {
  calculateInvoiceTotalsPaise,
  calculateLineTotalPaise,
  formatINR,
  fromPaise,
  INVOICE_ITEM_CATEGORIES,
} from '@/lib/billing/utils'

type LineDraft = {
  key: string
  description: string
  category: string
  quantity: string
  unit_price: string
  discount: string
}

function makeEmptyLine(index: number): LineDraft {
  return {
    key: `line-${index}-${Date.now()}`,
    description: index === 0 ? 'Doctor Consultation Fee' : '',
    category: 'CONSULTATION',
    quantity: '1',
    unit_price: index === 0 ? '300' : '',
    discount: '0',
  }
}

export function CreateInvoiceForm({
  patients,
}: {
  patients: BillingPatientOption[]
}) {
  const router = useRouter()
  const [patientId, setPatientId] = useState(patients[0]?.id ?? '')
  const [items, setItems] = useState<LineDraft[]>([makeEmptyLine(0)])
  const [discount, setDiscount] = useState('0')
  const [tax, setTax] = useState('0')
  const [dueDate, setDueDate] = useState('')
  const [notes, setNotes] = useState('')
  const [issueImmediately, setIssueImmediately] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function updateItem(index: number, patch: Partial<LineDraft>) {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    )
    setError(null)
  }

  function addLine() {
    setItems((prev) => [...prev, makeEmptyLine(prev.length)])
  }

  function removeLine(index: number) {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev))
  }

  // Display-only preview totals (server always recomputes authoritatively in integer paise)
  const previewTotals = calculateInvoiceTotalsPaise(
    items.map((i) => ({
      quantity: Number(i.quantity) || 0,
      unit_price: Number(i.unit_price) || 0,
      discount: Number(i.discount) || 0,
    })),
    Number(discount) || 0,
    Number(tax) || 0
  )

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    startTransition(async () => {
      const res = await createInvoiceAction({
        patient_id: patientId,
        items: items.map((i) => ({
          description: i.description,
          category: i.category,
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price),
          discount: Number(i.discount) || 0,
        })),
        discount: Number(discount) || 0,
        tax: Number(tax) || 0,
        due_date: dueDate || null,
        notes: notes || null,
        issue_immediately: issueImmediately,
      })

      if (!res.success || !res.data) {
        setError(res.error ?? 'Unable to create invoice. Please check all fields.')
        return
      }

      router.push(`/dashboard/billing/invoices/${res.data.invoice.id}`)
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="premium-card p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="premium-icon bg-[#0F766E]/10 text-[#0F766E]">
            <FilePlus2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">Create Invoice</h1>
            <p className="text-xs text-muted-foreground">
              Totals are calculated authoritatively on the server in exact
              integer paise.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <span>{error}</span>
          </div>
        )}

        {/* Patient & Due Date */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="inv-patient"
              className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
            >
              Patient (Fictional Registry) *
            </label>
            <select
              id="inv-patient"
              required
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({p.mrn})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="inv-due"
              className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
            >
              Due Date (Optional — defaults to +7 days IST)
            </label>
            <input
              id="inv-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
            />
          </div>
        </div>

        {/* Line Items */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Invoice Line Items ({items.length})
            </h2>
            <Button type="button" variant="outline" size="xs" onClick={addLine}>
              <Plus className="h-3.5 w-3.5" />
              Add Line Item
            </Button>
          </div>

          <div className="space-y-3">
            {items.map((item, idx) => {
              const lineCalc = calculateLineTotalPaise(
                Number(item.quantity) || 0,
                Number(item.unit_price) || 0,
                Number(item.discount) || 0
              )
              return (
                <div
                  key={item.key}
                  className="grid gap-3 rounded-xl border border-border bg-slate-50/60 p-3.5 md:grid-cols-12"
                >
                  <div className="md:col-span-4">
                    <label className="mb-1 block text-[11px] font-semibold">
                      Description *
                    </label>
                    <input
                      required
                      value={item.description}
                      onChange={(e) =>
                        updateItem(idx, { description: e.target.value })
                      }
                      placeholder="e.g., Cardiology OPD Consultation"
                      className="premium-input w-full border border-input bg-background px-2.5 py-1.5 text-xs outline-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold">
                      Category *
                    </label>
                    <select
                      value={item.category}
                      onChange={(e) =>
                        updateItem(idx, { category: e.target.value })
                      }
                      className="premium-input w-full border border-input bg-background px-2 py-1.5 text-xs outline-none"
                    >
                      {INVOICE_ITEM_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-1">
                    <label className="mb-1 block text-[11px] font-semibold">
                      Qty *
                    </label>
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      required
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(idx, { quantity: e.target.value })
                      }
                      className="premium-input w-full border border-input bg-background px-2 py-1.5 text-xs outline-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold">
                      Unit Price (₹) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={item.unit_price}
                      onChange={(e) =>
                        updateItem(idx, { unit_price: e.target.value })
                      }
                      placeholder="0.00"
                      className="premium-input w-full border border-input bg-background px-2 py-1.5 text-xs outline-none"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="mb-1 block text-[11px] font-semibold">
                      Disc. (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.discount}
                      onChange={(e) =>
                        updateItem(idx, { discount: e.target.value })
                      }
                      className="premium-input w-full border border-input bg-background px-2 py-1.5 text-xs outline-none"
                    />
                  </div>
                  <div className="flex items-end justify-between md:col-span-2">
                    <div className="text-right">
                      <p className="text-[10px] text-muted-foreground">
                        Line Total
                      </p>
                      <p className="text-xs font-bold tabular-nums text-[#0F172A]">
                        {formatINR(fromPaise(Math.max(0, lineCalc.totalPaise)))}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => removeLine(idx)}
                      aria-label="Remove line item"
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-[#DC2626] disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Invoice Discount, Tax, Notes & Totals Summary */}
        <div className="grid gap-6 border-t border-border pt-5 md:grid-cols-12">
          <div className="space-y-3 md:col-span-7">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Invoice Discount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Tax (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={tax}
                  onChange={(e) => setTax(e.target.value)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">
                Notes (Optional)
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Billing remarks or insurance notes..."
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={issueImmediately}
                onChange={(e) => setIssueImmediately(e.target.checked)}
                className="h-4 w-4 accent-[#0F766E]"
              />
              Issue immediately (uncheck to save as DRAFT)
            </label>
          </div>

          <div className="rounded-xl border border-border bg-slate-50/80 p-4 text-xs space-y-2 md:col-span-5">
            <p className="font-semibold uppercase tracking-wider text-muted-foreground">
              Estimated Totals
            </p>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="font-medium tabular-nums">
                {formatINR(fromPaise(previewTotals.subtotalPaise))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span className="font-medium tabular-nums text-emerald-700">
                − {formatINR(fromPaise(previewTotals.discountPaise))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax</span>
              <span className="font-medium tabular-nums">
                + {formatINR(fromPaise(previewTotals.taxPaise))}
              </span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-[#0F172A]">
              <span>Grand Total</span>
              <span className="tabular-nums text-[#0F766E]">
                {formatINR(fromPaise(Math.max(0, previewTotals.totalPaise)))}
              </span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push('/dashboard/billing/invoices')}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {issueImmediately ? 'Create & Issue Invoice' : 'Save Draft Invoice'}
          </Button>
        </div>
      </div>
    </form>
  )
}
