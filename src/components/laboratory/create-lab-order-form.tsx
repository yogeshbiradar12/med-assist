'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  Bed,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Info,
  Loader2,
  Search,
  Stethoscope,
} from 'lucide-react'

import type { ClinicalEncounterSummary, LabTest } from '@/types/database'
import { createLabOrderAction } from '@/lib/laboratory/actions'
import { formatEncounterISTDateTime } from '@/lib/encounters/utils'
import {
  EncounterStatusBadge,
  EncounterTypeBadge,
} from '@/components/encounters/encounter-badges'

type CreateLabOrderFormProps = {
  encounters: ClinicalEncounterSummary[]
  tests: LabTest[]
  defaultEncounterId?: string
}

export function CreateLabOrderForm({
  encounters,
  tests,
  defaultEncounterId = '',
}: CreateLabOrderFormProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const initialEncounter =
    encounters.find((e) => e.encounter_id === defaultEncounterId) ??
    encounters[0] ??
    null

  const [selectedEncounterId, setSelectedEncounterId] = useState(
    initialEncounter?.encounter_id ?? ''
  )
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([])
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogCategory, setCatalogCategory] = useState('')
  const [notes, setNotes] = useState('')
  const [isReviewing, setIsReviewing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const selectedEncounter =
    encounters.find((e) => e.encounter_id === selectedEncounterId) ?? null

  const categories = useMemo(
    () =>
      Array.from(new Set(tests.map((t) => t.category.toUpperCase()))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [tests]
  )

  const filteredTests = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase()
    return tests.filter((t) => {
      if (catalogCategory && t.category.toUpperCase() !== catalogCategory) {
        return false
      }
      if (!q) return true
      return (
        t.name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.description ?? '').toLowerCase().includes(q)
      )
    })
  }, [tests, catalogSearch, catalogCategory])

  const selectedTests = useMemo(
    () => tests.filter((t) => selectedTestIds.includes(t.id)),
    [tests, selectedTestIds]
  )

  function toggleTest(testId: string) {
    setErrorMessage('')
    setIsReviewing(false)
    setSelectedTestIds((prev) => {
      if (prev.includes(testId)) {
        return prev.filter((id) => id !== testId)
      }
      if (prev.length >= 20) {
        setErrorMessage('A single laboratory order cannot exceed 20 tests.')
        return prev
      }
      return [...prev, testId]
    })
  }

  function handleEnterReview() {
    if (!selectedEncounter) {
      setErrorMessage('Please select an eligible OPEN clinical encounter.')
      return
    }
    if (selectedTestIds.length === 0) {
      setErrorMessage('Select at least one laboratory test to order.')
      return
    }
    setErrorMessage('')
    setIsReviewing(true)
  }

  function handleConfirmSubmit() {
    if (!selectedEncounter || selectedTestIds.length === 0 || isPending) return

    setErrorMessage('')
    const formData = new FormData()
    formData.set('encounter_id', selectedEncounter.encounter_id)
    formData.set('patient_id', selectedEncounter.patient_id)
    formData.set('test_ids_json', JSON.stringify(selectedTestIds))
    formData.set('notes', notes.trim())

    startTransition(async () => {
      const result = await createLabOrderAction(formData)

      if (result.error || !result.recordId) {
        setErrorMessage(
          result.error ?? 'Unable to create laboratory order. Please try again.'
        )
        setIsReviewing(false)
        return
      }

      router.push(
        `/dashboard/doctor/lab-orders/${result.recordId}?created=1`
      )
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      {/* Step 1: Select Eligible OPEN Encounter */}
      <section className="premium-card p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="premium-icon bg-teal-50 text-teal-700">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              1. Select Active Clinical Encounter
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Laboratory tests are ordered during an OPEN consultation. Once
              ordered, lab processing and result reporting continue
              independently even after the consultation completes.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="lab-encounter-select"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Eligible OPEN Clinical Encounter *
          </label>
          <select
            id="lab-encounter-select"
            value={selectedEncounterId}
            onChange={(e) => {
              setSelectedEncounterId(e.target.value)
              setErrorMessage('')
              setIsReviewing(false)
            }}
            disabled={isPending}
            className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
          >
            {encounters.map((enc) => (
              <option key={enc.encounter_id} value={enc.encounter_id}>
                {enc.patient_name} ({enc.patient_mrn}) — {enc.encounter_type} ·{' '}
                Started {formatEncounterISTDateTime(enc.started_at)} IST
              </option>
            ))}
          </select>
        </div>

        {selectedEncounter && (
          <div className="rounded-xl border border-border bg-slate-50/80 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {selectedEncounter.patient_name}
                </p>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                  {selectedEncounter.patient_mrn}
                </span>
                <EncounterTypeBadge
                  type={selectedEncounter.encounter_type}
                  compact
                />
                <EncounterStatusBadge status={selectedEncounter.status} />
              </div>

              <span className="font-mono text-[11px] text-muted-foreground">
                Encounter {selectedEncounter.encounter_id.slice(0, 8).toUpperCase()}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="capitalize">
                Gender: {selectedEncounter.patient_gender.toLowerCase()}
              </span>
              {selectedEncounter.ward_name && selectedEncounter.bed_number && (
                <span className="inline-flex items-center gap-1 font-medium text-sky-900">
                  <Bed className="h-3.5 w-3.5 text-sky-700" />
                  {selectedEncounter.ward_name} · Bed{' '}
                  {selectedEncounter.bed_number}
                </span>
              )}
              {selectedEncounter.diagnosis?.trim() && (
                <span>
                  Working Diagnosis:{' '}
                  <strong className="text-foreground">
                    {selectedEncounter.diagnosis}
                  </strong>
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Active Laboratory Test Catalog Selection */}
      <section className="premium-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="premium-icon bg-blue-50 text-blue-700">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                2. Select Active Laboratory Tests ({selectedTestIds.length}{' '}
                selected)
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Choose one or more tests from the active hospital laboratory
                catalog.
              </p>
            </div>
          </div>

          {selectedTestIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedTestIds([])
                setIsReviewing(false)
              }}
              className="text-xs font-medium text-rose-700 hover:underline"
            >
              Clear selection
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-8">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search by test name, code (e.g. CBC, HBA1C), or category..."
              className="premium-input w-full border bg-background py-2 pl-9 pr-3 text-sm outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <select
              value={catalogCategory}
              onChange={(e) => setCatalogCategory(e.target.value)}
              className="premium-input w-full border bg-background px-3 py-2 text-sm outline-none"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredTests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50 px-5 py-6 text-center text-xs text-muted-foreground">
            No active laboratory tests match your search filter.
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTests.map((test) => {
              const checked = selectedTestIds.includes(test.id)
              return (
                <button
                  key={test.id}
                  type="button"
                  disabled={isPending}
                  onClick={() => toggleTest(test.id)}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3.5 text-left transition-colors ${
                    checked
                      ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600/30'
                      : 'border-border bg-white hover:border-teal-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-semibold text-[#0F172A]">
                        {test.name}
                      </p>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        {test.code}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {test.category}
                      {test.unit ? ` · Unit: ${test.unit}` : ''}
                    </p>
                    {test.turnaround_hours && (
                      <p className="inline-flex items-center gap-1 text-[10px] text-slate-600">
                        <Clock className="h-3 w-3" />
                        TAT: ~{test.turnaround_hours}h
                      </p>
                    )}
                  </div>

                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${
                      checked
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Step 3: Clinical Reason / Instructions & Confirmation */}
      <section className="premium-card p-6 space-y-5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="lab-order-notes"
              className="block text-xs font-semibold text-[#0F172A]"
            >
              3. Clinical Reason / Instructions (Optional)
            </label>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {notes.trim().length} / 1000
            </span>
          </div>
          <textarea
            id="lab-order-notes"
            rows={3}
            maxLength={1000}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value)
              setIsReviewing(false)
            }}
            disabled={isPending}
            placeholder="e.g. Fasting sample required, clinical indication, urgency instructions for laboratory staff..."
            className="premium-input w-full border bg-background px-3 py-2 text-sm outline-none"
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
          <p>
            Submitting creates a <strong>PENDING</strong> laboratory order for
            the hospital lab queue. Billing charges are coordinated separately
            with billing staff.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {isReviewing ? (
          <div className="rounded-xl border-2 border-teal-600/30 bg-teal-50/40 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <ClipboardCheck className="h-5 w-5 text-teal-700" />
              Confirm Laboratory Order
            </div>

            {selectedEncounter && (
              <p className="text-xs text-slate-700">
                Ordering <strong>{selectedTests.length}</strong>{' '}
                {selectedTests.length === 1 ? 'test' : 'tests'} for{' '}
                <strong>
                  {selectedEncounter.patient_name} (
                  {selectedEncounter.patient_mrn})
                </strong>{' '}
                under encounter{' '}
                <span className="font-mono">
                  {selectedEncounter.encounter_id.slice(0, 8).toUpperCase()}
                </span>
                .
              </p>
            )}

            <ul className="divide-y rounded-lg border border-border bg-white text-xs">
              {selectedTests.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between px-3.5 py-2.5"
                >
                  <span className="font-semibold text-[#0F172A]">
                    {t.name}{' '}
                    <span className="font-mono font-normal text-muted-foreground">
                      ({t.code})
                    </span>
                  </span>
                  <span className="text-muted-foreground">{t.category}</span>
                </li>
              ))}
            </ul>

            {notes.trim() && (
              <p className="text-xs text-slate-700">
                <strong>Clinical Notes:</strong> {notes.trim()}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsReviewing(false)}
                disabled={isPending}
                className="premium-button-outline px-4 py-2 text-xs"
              >
                Edit Selection
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                disabled={isPending}
                className="premium-button inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Submitting Order...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Confirm &amp; Submit Lab Order
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end border-t border-border pt-4">
            <button
              type="button"
              onClick={handleEnterReview}
              disabled={isPending || selectedTestIds.length === 0}
              className="premium-button inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:opacity-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              Review Lab Order ({selectedTestIds.length}{' '}
              {selectedTestIds.length === 1 ? 'test' : 'tests'})
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
