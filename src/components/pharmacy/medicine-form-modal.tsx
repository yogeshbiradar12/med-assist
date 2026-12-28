'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, Pill, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  createMedicineAction,
  updateMedicineAction,
} from '@/lib/pharmacy/actions'
import type { MedicineWithStockSummary } from '@/lib/pharmacy/types'
import { MEDICINE_CATEGORIES, MEDICINE_FORMS } from '@/lib/pharmacy/utils'
import {
  createMedicineSchema,
  updateMedicineSchema,
} from '@/lib/pharmacy/validations'

type MedicineFormModalProps = {
  open: boolean
  mode: 'create' | 'edit'
  initialMedicine?: MedicineWithStockSummary | null
  onClose: () => void
  onSuccess: (message: string) => void
}

type FormState = {
  name: string
  generic_name: string
  brand: string
  category: string
  form: string
  strength: string
  unit: string
  requires_prescription: boolean
}

function buildInitialState(
  mode: 'create' | 'edit',
  medicine?: MedicineWithStockSummary | null
): FormState {
  if (mode === 'edit' && medicine) {
    return {
      name: medicine.name,
      generic_name: medicine.generic_name ?? '',
      brand: medicine.brand ?? '',
      category: medicine.category,
      form: medicine.form,
      strength: medicine.strength ?? '',
      unit: medicine.unit,
      requires_prescription: medicine.requires_prescription,
    }
  }

  return {
    name: '',
    generic_name: '',
    brand: '',
    category: 'ANTIBIOTIC',
    form: 'TABLET',
    strength: '',
    unit: 'tablets',
    requires_prescription: true,
  }
}

export function MedicineFormModal({
  open,
  mode,
  initialMedicine,
  onClose,
  onSuccess,
}: MedicineFormModalProps) {
  const [form, setForm] = useState<FormState>(() =>
    buildInitialState(mode, initialMedicine)
  )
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

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
    if (submitError) {
      setSubmitError(null)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFieldErrors({})
    setSubmitError(null)

    const payload = {
      name: form.name,
      generic_name: form.generic_name || null,
      brand: form.brand || null,
      category: form.category,
      form: form.form,
      strength: form.strength || null,
      unit: form.unit,
      requires_prescription: form.requires_prescription,
    }

    const validation =
      mode === 'edit' && initialMedicine
        ? updateMedicineSchema.safeParse({
            ...payload,
            id: initialMedicine.id,
          })
        : createMedicineSchema.safeParse(payload)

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
      const result =
        mode === 'edit' && initialMedicine
          ? await updateMedicineAction({
              ...payload,
              id: initialMedicine.id,
            })
          : await createMedicineAction(payload)

      if (!result.success) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors)
        }
        setSubmitError(
          result.error ?? 'Unable to save medicine. Please try again.'
        )
        return
      }

      const savedName = result.data?.name ?? form.name.trim()
      onSuccess(
        mode === 'edit'
          ? `Updated "${savedName}" in the medicine catalog.`
          : `Added "${savedName}" to the medicine catalog.`
      )
    } catch {
      setSubmitError('A network or server error occurred. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const categoryOptions = Array.from(
    new Set([...MEDICINE_CATEGORIES, ...(form.category ? [form.category] : [])])
  )
  const formOptions = Array.from(
    new Set([...MEDICINE_FORMS, ...(form.form ? [form.form] : [])])
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="medicine-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-border bg-card shadow-xl animate-enter">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F766E]/10 text-[#0F766E]">
              <Pill className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="medicine-modal-title"
                className="text-base font-bold text-[#0F172A]"
              >
                {mode === 'edit' ? 'Edit Medicine' : 'Add New Medicine'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {mode === 'edit'
                  ? 'Update catalog metadata for this medicine.'
                  : 'Register a new medicine in the hospital pharmacy catalog.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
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

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Medicine Name */}
            <div className="sm:col-span-2">
              <label
                htmlFor="med-name"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Medicine Name <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="med-name"
                name="name"
                type="text"
                required
                maxLength={200}
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                placeholder="e.g., Azithromycin 500mg"
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'med-name-err' : undefined}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
              {fieldErrors.name && (
                <p id="med-name-err" className="mt-1 text-xs text-[#DC2626]">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            {/* Generic Name */}
            <div>
              <label
                htmlFor="med-generic"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Generic Name
              </label>
              <input
                id="med-generic"
                name="generic_name"
                type="text"
                maxLength={200}
                value={form.generic_name}
                onChange={(e) => updateField('generic_name', e.target.value)}
                placeholder="e.g., Azithromycin"
                aria-invalid={Boolean(fieldErrors.generic_name)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
              {fieldErrors.generic_name && (
                <p className="mt-1 text-xs text-[#DC2626]">
                  {fieldErrors.generic_name}
                </p>
              )}
            </div>

            {/* Brand */}
            <div>
              <label
                htmlFor="med-brand"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Brand
              </label>
              <input
                id="med-brand"
                name="brand"
                type="text"
                maxLength={200}
                value={form.brand}
                onChange={(e) => updateField('brand', e.target.value)}
                placeholder="e.g., Azithral"
                aria-invalid={Boolean(fieldErrors.brand)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
              {fieldErrors.brand && (
                <p className="mt-1 text-xs text-[#DC2626]">
                  {fieldErrors.brand}
                </p>
              )}
            </div>

            {/* Category */}
            <div>
              <label
                htmlFor="med-category"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Category <span className="text-[#DC2626]">*</span>
              </label>
              <select
                id="med-category"
                name="category"
                required
                value={form.category}
                onChange={(e) => updateField('category', e.target.value)}
                aria-invalid={Boolean(fieldErrors.category)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              {fieldErrors.category && (
                <p className="mt-1 text-xs text-[#DC2626]">
                  {fieldErrors.category}
                </p>
              )}
            </div>

            {/* Form */}
            <div>
              <label
                htmlFor="med-form"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Dosage Form <span className="text-[#DC2626]">*</span>
              </label>
              <select
                id="med-form"
                name="form"
                required
                value={form.form}
                onChange={(e) => updateField('form', e.target.value)}
                aria-invalid={Boolean(fieldErrors.form)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              >
                {formOptions.map((itemForm) => (
                  <option key={itemForm} value={itemForm}>
                    {itemForm}
                  </option>
                ))}
              </select>
              {fieldErrors.form && (
                <p className="mt-1 text-xs text-[#DC2626]">
                  {fieldErrors.form}
                </p>
              )}
            </div>

            {/* Strength */}
            <div>
              <label
                htmlFor="med-strength"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Strength
              </label>
              <input
                id="med-strength"
                name="strength"
                type="text"
                maxLength={100}
                value={form.strength}
                onChange={(e) => updateField('strength', e.target.value)}
                placeholder="e.g., 500mg or 1mg/mL"
                aria-invalid={Boolean(fieldErrors.strength)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
              {fieldErrors.strength && (
                <p className="mt-1 text-xs text-[#DC2626]">
                  {fieldErrors.strength}
                </p>
              )}
            </div>

            {/* Unit */}
            <div>
              <label
                htmlFor="med-unit"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Dispensing Unit <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="med-unit"
                name="unit"
                type="text"
                required
                maxLength={50}
                value={form.unit}
                onChange={(e) => updateField('unit', e.target.value)}
                placeholder="e.g., tablets, capsules, vials"
                aria-invalid={Boolean(fieldErrors.unit)}
                className="premium-input w-full border border-input bg-background px-3 py-2 text-sm outline-none"
              />
              {fieldErrors.unit && (
                <p className="mt-1 text-xs text-[#DC2626]">
                  {fieldErrors.unit}
                </p>
              )}
            </div>
          </div>

          {/* Requires Prescription */}
          <div className="flex items-start gap-3 rounded-xl border border-border bg-slate-50/70 p-3.5">
            <input
              id="med-rx"
              name="requires_prescription"
              type="checkbox"
              checked={form.requires_prescription}
              onChange={(e) =>
                updateField('requires_prescription', e.target.checked)
              }
              className="mt-0.5 h-4 w-4 rounded border-input accent-[#0F766E]"
            />
            <label htmlFor="med-rx" className="cursor-pointer text-xs">
              <span className="block font-semibold text-[#0F172A]">
                Requires Doctor Prescription (Rx)
              </span>
              <span className="text-muted-foreground">
                Uncheck only for approved over-the-counter (OTC) medicines.
              </span>
            </label>
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : mode === 'edit' ? (
                'Save Changes'
              ) : (
                'Add Medicine'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
