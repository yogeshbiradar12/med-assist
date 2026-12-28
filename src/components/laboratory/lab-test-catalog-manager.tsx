'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  Save,
  X,
} from 'lucide-react'

import type { LabTest } from '@/types/database'
import {
  createLabTestAction,
  updateLabTestAction,
} from '@/lib/laboratory/actions'

type LabTestCatalogManagerProps = {
  tests: LabTest[]
  canManage: boolean
}

export function LabTestCatalogManager({
  tests,
  canManage,
}: LabTestCatalogManagerProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [mode, setMode] = useState<'closed' | 'create' | 'edit'>('closed')
  const [editingId, setEditingId] = useState<string>('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [category, setCategory] = useState('')
  const [price, setPrice] = useState('0')
  const [unit, setUnit] = useState('')
  const [normalRange, setNormalRange] = useState('')
  const [turnaroundHours, setTurnaroundHours] = useState('')
  const [description, setDescription] = useState('')
  const [isActive, setIsActive] = useState(true)

  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  if (!canManage) {
    return null
  }

  function openCreate() {
    setMode('create')
    setEditingId('')
    setName('')
    setCode('')
    setCategory('')
    setPrice('0')
    setUnit('')
    setNormalRange('')
    setTurnaroundHours('')
    setDescription('')
    setIsActive(true)
    setErrorMessage('')
    setSuccessMessage('')
  }

  function openEdit(test: LabTest) {
    setMode('edit')
    setEditingId(test.id)
    setName(test.name)
    setCode(test.code)
    setCategory(test.category)
    setPrice(String(test.price))
    setUnit(test.unit ?? '')
    setNormalRange(test.normal_range ?? '')
    setTurnaroundHours(
      test.turnaround_hours !== null ? String(test.turnaround_hours) : ''
    )
    setDescription(test.description ?? '')
    setIsActive(test.is_active)
    setErrorMessage('')
    setSuccessMessage('')
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')

    const formData = new FormData()
    if (mode === 'edit') {
      formData.set('test_id', editingId)
    }
    formData.set('name', name)
    formData.set('code', code)
    formData.set('category', category)
    formData.set('price', price)
    formData.set('unit', unit)
    formData.set('normal_range', normalRange)
    formData.set('turnaround_hours', turnaroundHours)
    formData.set('description', description)
    formData.set('is_active', isActive ? 'true' : 'false')

    startTransition(async () => {
      const res =
        mode === 'edit'
          ? await updateLabTestAction(formData)
          : await createLabTestAction(formData)

      if (res.error) {
        setErrorMessage(res.error)
        return
      }

      setSuccessMessage(
        mode === 'edit'
          ? `Updated laboratory test "${name}".`
          : `Added laboratory test "${name}" to the catalog.`
      )
      setMode('closed')
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreate}
            className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Laboratory Test
          </button>

          {tests.length > 0 && mode === 'closed' && (
            <select
              aria-label="Select a test to edit"
              defaultValue=""
              onChange={(e) => {
                const chosen = tests.find((t) => t.id === e.target.value)
                if (chosen) openEdit(chosen)
                e.target.value = ''
              }}
              className="premium-input border bg-background px-3 py-2 text-xs outline-none"
            >
              <option value="">Quick Edit Test...</option>
              {tests.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.name} ({t.is_active ? 'Active' : 'Inactive'})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {mode !== 'closed' && (
        <form
          onSubmit={handleSubmit}
          className="premium-card p-6 space-y-4 border-teal-200"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {mode === 'edit' ? (
                <Edit3 className="h-4 w-4 text-teal-700" />
              ) : (
                <Plus className="h-4 w-4 text-teal-700" />
              )}
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {mode === 'edit'
                  ? 'Edit Laboratory Test'
                  : 'Add Laboratory Test to Catalog'}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setMode('closed')}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="space-y-1 sm:col-span-5">
              <label className="block text-xs font-medium text-[#0F172A]">
                Test Name *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Serum Creatinine"
                className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-3">
              <label className="block text-xs font-medium text-[#0F172A]">
                Code *
              </label>
              <input
                type="text"
                required
                maxLength={30}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. CREAT"
                className="premium-input w-full border bg-background px-3 py-2 font-mono text-xs uppercase outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-4">
              <label className="block text-xs font-medium text-[#0F172A]">
                Category *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={category}
                onChange={(e) => setCategory(e.target.value.toUpperCase())}
                placeholder="e.g. BIOCHEMISTRY, HEMATOLOGY"
                className="premium-input w-full border bg-background px-3 py-2 text-xs uppercase outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-3">
              <label className="block text-xs font-medium text-[#0F172A]">
                Catalog Price (INR) *
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="premium-input w-full border bg-background px-3 py-2 text-xs tabular-nums outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-3">
              <label className="block text-xs font-medium text-[#0F172A]">
                Unit (Optional)
              </label>
              <input
                type="text"
                maxLength={50}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="e.g. mg/dL, mIU/L"
                className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-4">
              <label className="block text-xs font-medium text-[#0F172A]">
                Catalog Reference Info (Optional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={normalRange}
                onChange={(e) => setNormalRange(e.target.value)}
                placeholder="Authorized hospital reference text"
                className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="block text-xs font-medium text-[#0F172A]">
                TAT (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={720}
                step={1}
                value={turnaroundHours}
                onChange={(e) => setTurnaroundHours(e.target.value)}
                placeholder="e.g. 4"
                className="premium-input w-full border bg-background px-3 py-2 text-xs tabular-nums outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-9">
              <label className="block text-xs font-medium text-[#0F172A]">
                Description (Optional)
              </label>
              <input
                type="text"
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Sample preparation or clinical catalog description..."
                className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
              />
            </div>

            <div className="flex items-end sm:col-span-3">
              <label className="inline-flex items-center gap-2 rounded-xl border border-border bg-slate-50 px-3 py-2 text-xs font-medium text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                Active in Catalog
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-[11px] text-muted-foreground">
              Deactivate tests instead of deleting them so historical lab orders
              and reports remain intact. Billing integration is coordinated with
              billing staff.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode('closed')}
                disabled={isPending}
                className="premium-button-outline px-3.5 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {mode === 'edit' ? 'Save Changes' : 'Add Test'}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  )
}
