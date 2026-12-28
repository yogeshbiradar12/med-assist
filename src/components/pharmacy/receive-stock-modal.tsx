'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, PackagePlus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { receiveStockAction } from '@/lib/pharmacy/actions'
import type {
  MedicineWithStockSummary,
  PharmacySupplierOption,
} from '@/lib/pharmacy/types'
import { getTodayISTDate } from '@/lib/pharmacy/utils'
import { receiveStockSchema } from '@/lib/pharmacy/validations'

type ReceiveStockModalProps = {
  open: boolean
  activeMedicines: MedicineWithStockSummary[]
  suppliers: PharmacySupplierOption[]
  onClose: () => void
  onSuccess: (message: string) => void
}

type FormState = {
  medicine_id: string
  batch_number: string
  quantity: string
  unit_cost: string
  selling_price: string
  manufacture_date: string
  expiry_date: string
  supplier_id: string
  notes: string
}

export function ReceiveStockModal({
  open,
  activeMedicines,
  suppliers,
  onClose,
  onSuccess,
}: ReceiveStockModalProps) {
  const [form, setForm] = useState<FormState>(() => ({
    medicine_id: activeMedicines[0]?.id ?? '',
    batch_number: '',
    quantity: '',
    unit_cost: '',
    selling_price: '',
    manufacture_date: '',
    expiry_date: '',
    supplier_id: suppliers[0]?.id ?? '',
    notes: '',
  }))
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, isSubmitting, onClose])

  if (!open) return null

  const todayIST = getTodayISTDate()
  const selectedMedicine = activeMedicines.find((m) => m.id === form.medicine_id)

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
    if (submitError) setSubmitError(null)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFieldErrors({})
    setSubmitError(null)

    const payload = {
      medicine_id: form.medicine_id,
      batch_number: form.batch_number,
      quantity: Number(form.quantity),
      unit_cost: Number(form.unit_cost),
      selling_price: Number(form.selling_price),
      manufacture_date: form.manufacture_date || null,
      expiry_date: form.expiry_date,
      supplier_id: form.supplier_id || null,
      notes: form.notes || null,
    }

    const validation = receiveStockSchema.safeParse({
      ...payload,
      quantity: form.quantity,
      unit_cost: form.unit_cost,
      selling_price: form.selling_price,
    })

    if (!validation.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of validation.error.issues) {
        const field = issue.path[0]
        if (typeof field === 'string' && !nextErrors[field]) {
          nextErrors[field] = issue.message
        }
      }
      setFieldErrors(nextErrors)
      setSubmitError(
        validation.error.issues[0]?.message ??
          'Please fix the highlighted fields.'
      )
      return
    }

    setIsSubmitting(true)
    try {
      const result = await receiveStockAction(validation.data)

      if (!result.success) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors)
        }
        setSubmitError(
          result.error ?? 'Unable to receive stock. Please try again.'
        )
        return
      }

      const batch = result.data?.batch
      onSuccess(
        batch
          ? `Received ${batch.quantity} ${batch.medicine_unit} of ${batch.medicine_name} (Batch ${batch.batch_number}).`
          : 'Stock batch received and recorded in the transaction ledger.'
      )
    } catch {
      setSubmitError('A network or server error occurred. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receive-stock-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card shadow-xl animate-enter">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
              <PackagePlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="receive-stock-title"
                className="text-base font-bold text-[#0F172A]"
              >
                Receive Stock Batch
              </h2>
              <p className="text-xs text-muted-foreground">
                Add a new incoming batch for an active catalog medicine.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close receive stock modal"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-6">
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <span>{submitError}</span>
            </div>
          )}

          {activeMedicines.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              No active medicines are available in the catalog. Add or activate
              a medicine first before receiving stock.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Active Medicine */}
              <div className="sm:col-span-2">
                <label
                  htmlFor="rx-medicine"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Active Medicine <span className="text-[#DC2626]">*</span>
                </label>
                <select
                  id="rx-medicine"
                  value={form.medicine_id}
                  onChange={(e) => updateField('medicine_id', e.target.value)}
                  aria-invalid={Boolean(fieldErrors.medicine_id)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                >
                  <option value="">Select an active medicine...</option>
                  {activeMedicines.map((med) => (
                    <option key={med.id} value={med.id}>
                      {med.name}
                      {med.strength ? ` · ${med.strength}` : ''} ({med.form})
                    </option>
                  ))}
                </select>
                {fieldErrors.medicine_id && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.medicine_id}
                  </p>
                )}
              </div>

              {/* Batch Number */}
              <div>
                <label
                  htmlFor="rx-batch-no"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Batch Number <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="rx-batch-no"
                  type="text"
                  required
                  maxLength={80}
                  value={form.batch_number}
                  onChange={(e) => updateField('batch_number', e.target.value)}
                  placeholder="e.g., AMX-2026-09"
                  aria-invalid={Boolean(fieldErrors.batch_number)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.batch_number && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.batch_number}
                  </p>
                )}
              </div>

              {/* Quantity */}
              <div>
                <label
                  htmlFor="rx-quantity"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Quantity{' '}
                  {selectedMedicine ? `(${selectedMedicine.unit})` : ''}{' '}
                  <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="rx-quantity"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={form.quantity}
                  onChange={(e) => updateField('quantity', e.target.value)}
                  placeholder="e.g., 100"
                  aria-invalid={Boolean(fieldErrors.quantity)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.quantity && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.quantity}
                  </p>
                )}
              </div>

              {/* Unit Cost */}
              <div>
                <label
                  htmlFor="rx-unit-cost"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Unit Cost (₹) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="rx-unit-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={form.unit_cost}
                  onChange={(e) => updateField('unit_cost', e.target.value)}
                  placeholder="0.00"
                  aria-invalid={Boolean(fieldErrors.unit_cost)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.unit_cost && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.unit_cost}
                  </p>
                )}
              </div>

              {/* Selling Price */}
              <div>
                <label
                  htmlFor="rx-selling-price"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Selling Price (₹) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="rx-selling-price"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={form.selling_price}
                  onChange={(e) => updateField('selling_price', e.target.value)}
                  placeholder="0.00"
                  aria-invalid={Boolean(fieldErrors.selling_price)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.selling_price && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.selling_price}
                  </p>
                )}
              </div>

              {/* Manufacture Date */}
              <div>
                <label
                  htmlFor="rx-mfg-date"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Manufacture Date (Optional)
                </label>
                <input
                  id="rx-mfg-date"
                  type="date"
                  value={form.manufacture_date}
                  onChange={(e) =>
                    updateField('manufacture_date', e.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.manufacture_date)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.manufacture_date && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.manufacture_date}
                  </p>
                )}
              </div>

              {/* Expiry Date */}
              <div>
                <label
                  htmlFor="rx-exp-date"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Expiry Date (IST) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="rx-exp-date"
                  type="date"
                  min={todayIST}
                  required
                  value={form.expiry_date}
                  onChange={(e) => updateField('expiry_date', e.target.value)}
                  aria-invalid={Boolean(fieldErrors.expiry_date)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.expiry_date && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.expiry_date}
                  </p>
                )}
              </div>

              {/* Supplier */}
              <div className="sm:col-span-2">
                <label
                  htmlFor="rx-supplier"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Supplier (Optional)
                </label>
                <select
                  id="rx-supplier"
                  value={form.supplier_id}
                  onChange={(e) => updateField('supplier_id', e.target.value)}
                  aria-invalid={Boolean(fieldErrors.supplier_id)}
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                >
                  <option value="">No supplier selected</option>
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.supplier_id && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.supplier_id}
                  </p>
                )}
              </div>

              {/* Notes */}
              <div className="sm:col-span-2">
                <label
                  htmlFor="rx-notes"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Receipt Notes (Optional)
                </label>
                <textarea
                  id="rx-notes"
                  rows={2}
                  maxLength={500}
                  value={form.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  placeholder="Invoice / delivery challan reference or storage notes..."
                  className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
                />
                {fieldErrors.notes && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {fieldErrors.notes}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || activeMedicines.length === 0}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Receiving...
                </>
              ) : (
                'Receive Stock'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
