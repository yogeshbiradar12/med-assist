'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  AlertTriangle,
  Bed,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Loader2,
  Pill,
  Plus,
  Search,
  Stethoscope,
  Trash2,
} from 'lucide-react'

import type {
  CatalogMedicineOption,
  ClinicalEncounterSummary,
} from '@/types/database'
import { createPrescriptionAction } from '@/lib/prescriptions/actions'
import { formatEncounterISTDateTime } from '@/lib/encounters/utils'
import {
  EncounterStatusBadge,
  EncounterTypeBadge,
} from '@/components/encounters/encounter-badges'

type DraftItem = {
  key: string
  medicine_id: string
  dosage: string
  frequency: string
  duration_days: string
  quantity: string
  instructions: string
}

function createEmptyItem(index: number): DraftItem {
  return {
    key: `item-${index}-${Date.now()}`,
    medicine_id: '',
    dosage: '',
    frequency: '',
    duration_days: '5',
    quantity: '10',
    instructions: '',
  }
}

type CreatePrescriptionFormProps = {
  encounters: ClinicalEncounterSummary[]
  medicines: CatalogMedicineOption[]
  defaultEncounterId?: string
}

export function CreatePrescriptionForm({
  encounters,
  medicines,
  defaultEncounterId = '',
}: CreatePrescriptionFormProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const initialEncounter =
    encounters.find((e) => e.encounter_id === defaultEncounterId) ??
    encounters[0] ??
    null

  const [selectedEncounterId, setSelectedEncounterId] = useState(
    initialEncounter?.encounter_id ?? ''
  )
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogCategory, setCatalogCategory] = useState('')
  const [items, setItems] = useState<DraftItem[]>(() => [createEmptyItem(0)])
  const [notes, setNotes] = useState('')
  const [isReviewing, setIsReviewing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const selectedEncounter =
    encounters.find((e) => e.encounter_id === selectedEncounterId) ?? null

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const m of medicines) {
      if (m.category) set.add(m.category)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [medicines])

  const filteredMedicines = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase()
    return medicines.filter((m) => {
      if (catalogCategory && m.category !== catalogCategory) return false
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        (m.generic_name ?? '').toLowerCase().includes(q) ||
        (m.brand ?? '').toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.form.toLowerCase().includes(q) ||
        (m.strength ?? '').toLowerCase().includes(q)
      )
    })
  }, [medicines, catalogSearch, catalogCategory])

  const medicineById = useMemo(() => {
    const map = new Map<string, CatalogMedicineOption>()
    for (const m of medicines) {
      map.set(m.id, m)
    }
    return map
  }, [medicines])

  const selectedMedicineIds = useMemo(
    () => new Set(items.map((i) => i.medicine_id).filter(Boolean)),
    [items]
  )

  function updateItem(key: string, field: keyof DraftItem, value: string) {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, [field]: value } : item
      )
    )
    setErrorMessage('')
    setIsReviewing(false)
  }

  function addItemRow() {
    if (items.length >= 25) return
    setItems((prev) => [...prev, createEmptyItem(prev.length)])
    setIsReviewing(false)
  }

  function quickAddMedicine(medicineId: string) {
    setErrorMessage('')
    setIsReviewing(false)

    if (selectedMedicineIds.has(medicineId)) {
      setErrorMessage(
        'This medicine is already in the prescription. Adjust its quantity or instructions in the existing row.'
      )
      return
    }

    const emptyRow = items.find((i) => !i.medicine_id)
    if (emptyRow) {
      updateItem(emptyRow.key, 'medicine_id', medicineId)
      return
    }

    if (items.length >= 25) {
      setErrorMessage('A single prescription cannot exceed 25 medicine items.')
      return
    }

    setItems((prev) => [
      ...prev,
      {
        ...createEmptyItem(prev.length),
        medicine_id: medicineId,
      },
    ])
  }

  function removeItemRow(key: string) {
    if (items.length <= 1) return
    setItems((prev) => prev.filter((item) => item.key !== key))
    setIsReviewing(false)
    setErrorMessage('')
  }

  function validateDraftLocally(): string | null {
    if (!selectedEncounter) {
      return 'Please select an eligible OPEN clinical encounter.'
    }
    if (items.length === 0) {
      return 'Add at least one medicine to create a prescription.'
    }

    const seen = new Set<string>()
    for (let i = 0; i < items.length; i++) {
      const row = items[i]
      const label = `Medicine #${i + 1}`

      if (!row.medicine_id) {
        return `${label}: Please select a medicine from the active pharmacy catalog.`
      }
      if (seen.has(row.medicine_id)) {
        return `${label}: Duplicate medicine selected. Combine into a single item.`
      }
      seen.add(row.medicine_id)

      if (!row.dosage.trim()) {
        return `${label}: Enter the prescribed dosage.`
      }
      if (!row.frequency.trim()) {
        return `${label}: Enter the administration frequency.`
      }
      const duration = Number(row.duration_days)
      if (
        !Number.isInteger(duration) ||
        duration < 1 ||
        duration > 365
      ) {
        return `${label}: Duration must be a whole number between 1 and 365 days.`
      }
      const qty = Number(row.quantity)
      if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
        return `${label}: Quantity must be a positive whole number (1–10,000).`
      }
      if (row.instructions.trim().length < 2) {
        return `${label}: Enter administration instructions (at least 2 characters).`
      }
    }

    return null
  }

  function handleEnterReview() {
    const err = validateDraftLocally()
    if (err) {
      setErrorMessage(err)
      return
    }
    setErrorMessage('')
    setIsReviewing(true)
  }

  function handleConfirmSubmit() {
    if (!selectedEncounter || isPending) return

    const err = validateDraftLocally()
    if (err) {
      setErrorMessage(err)
      setIsReviewing(false)
      return
    }

    setErrorMessage('')

    const payload = items.map((row) => ({
      medicine_id: row.medicine_id,
      dosage: row.dosage.trim(),
      frequency: row.frequency.trim(),
      duration_days: Number(row.duration_days),
      quantity: Number(row.quantity),
      instructions: row.instructions.trim(),
    }))

    const formData = new FormData()
    formData.set('encounter_id', selectedEncounter.encounter_id)
    formData.set('patient_id', selectedEncounter.patient_id)
    formData.set('notes', notes.trim())
    formData.set('items_json', JSON.stringify(payload))

    startTransition(async () => {
      const result = await createPrescriptionAction(formData)

      if (result.error || !result.prescriptionId) {
        setErrorMessage(
          result.error ?? 'Unable to issue prescription. Please try again.'
        )
        setIsReviewing(false)
        return
      }

      router.push(
        `/dashboard/doctor/prescriptions/${result.prescriptionId}?created=1`
      )
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      {/* Step 1: Select Eligible OPEN Clinical Encounter */}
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
              Prescriptions can only be issued during your own OPEN
              consultations. Patient identity is derived automatically from the
              selected encounter.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="rx-encounter-select"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Eligible OPEN Clinical Encounter *
          </label>
          <select
            id="rx-encounter-select"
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
                {enc.ward_name && enc.bed_number
                  ? ` · ${enc.ward_name} Bed ${enc.bed_number}`
                  : ''}
              </option>
            ))}
          </select>
        </div>

        {selectedEncounter && (
          <div className="rounded-xl border border-border bg-slate-50/80 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {selectedEncounter.patient_name}
                </p>
                <span className="rounded bg-white px-2 py-0.5 font-mono text-xs font-medium text-slate-700 border border-slate-200">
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
              <span>
                Blood Group:{' '}
                <strong className="text-foreground">
                  {selectedEncounter.patient_blood_group || 'Unknown'}
                </strong>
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

            {selectedEncounter.patient_allergies?.trim() && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>
                  <strong>Recorded Patient Allergies:</strong>{' '}
                  {selectedEncounter.patient_allergies}
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Step 2: Active Pharmacy Catalog Browser */}
      <section className="premium-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="premium-icon bg-sky-50 text-sky-700">
              <Search className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                2. Search Active Pharmacy Catalog ({medicines.length})
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Search verified catalog medicines maintained by pharmacy and click
                to add them to the prescription below.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-8">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search by medicine name, generic name, brand, strength, or form..."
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
                  {cat.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredMedicines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50 px-5 py-6 text-center text-xs text-muted-foreground">
            No active catalog medicines match your search filter.
          </div>
        ) : (
          <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMedicines.slice(0, 30).map((med) => {
              const alreadyAdded = selectedMedicineIds.has(med.id)
              return (
                <button
                  key={med.id}
                  type="button"
                  disabled={alreadyAdded || isPending}
                  onClick={() => quickAddMedicine(med.id)}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                    alreadyAdded
                      ? 'border-emerald-200 bg-emerald-50/70 opacity-80 cursor-default'
                      : 'border-border bg-white hover:border-teal-300 hover:bg-teal-50/40'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#0F172A]">
                      {med.name}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {med.generic_name || med.brand || med.category} ·{' '}
                      {med.form}
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-teal-800">
                      {med.category.replace(/_/g, ' ')} · Unit: {med.unit}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold ${
                      alreadyAdded
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-teal-50 text-teal-700'
                    }`}
                  >
                    {alreadyAdded ? 'Added' : '+ Add'}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Step 3: Prescription Items & Instructions */}
      <section className="premium-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="premium-icon bg-emerald-50 text-emerald-700">
              <Pill className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                3. Prescribed Medicines ({items.length})
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Specify clinician-entered dosage, frequency, duration, quantity,
                and administration instructions for each medicine.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={addItemRow}
            disabled={items.length >= 25 || isPending}
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Medicine Row
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-4">
          {items.map((row, index) => {
            const med = row.medicine_id
              ? medicineById.get(row.medicine_id)
              : undefined

            return (
              <div
                key={row.key}
                className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A]">
                    Medicine #{index + 1}
                    {med ? ` — ${med.name}` : ''}
                  </span>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeItemRow(row.key)}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-12">
                  {/* Medicine Select */}
                  <div className="space-y-1 sm:col-span-6">
                    <label
                      htmlFor={`med-${row.key}`}
                      className="block text-xs font-medium text-[#0F172A]"
                    >
                      Medicine *
                    </label>
                    <select
                      id={`med-${row.key}`}
                      value={row.medicine_id}
                      onChange={(e) =>
                        updateItem(row.key, 'medicine_id', e.target.value)
                      }
                      disabled={isPending}
                      className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
                    >
                      <option value="">Select from active catalog...</option>
                      {medicines.map((m) => (
                        <option
                          key={m.id}
                          value={m.id}
                          disabled={
                            selectedMedicineIds.has(m.id) &&
                            row.medicine_id !== m.id
                          }
                        >
                          {m.name} ({m.form}
                          {m.generic_name ? ` · ${m.generic_name}` : ''})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Dosage */}
                  <div className="space-y-1 sm:col-span-3">
                    <label
                      htmlFor={`dosage-${row.key}`}
                      className="block text-xs font-medium text-[#0F172A]"
                    >
                      Dosage *
                    </label>
                    <input
                      id={`dosage-${row.key}`}
                      type="text"
                      maxLength={100}
                      value={row.dosage}
                      onChange={(e) =>
                        updateItem(row.key, 'dosage', e.target.value)
                      }
                      disabled={isPending}
                      placeholder="e.g. 500mg / 1 tab"
                      className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
                    />
                  </div>

                  {/* Frequency */}
                  <div className="space-y-1 sm:col-span-3">
                    <label
                      htmlFor={`freq-${row.key}`}
                      className="block text-xs font-medium text-[#0F172A]"
                    >
                      Frequency *
                    </label>
                    <input
                      id={`freq-${row.key}`}
                      type="text"
                      maxLength={100}
                      value={row.frequency}
                      onChange={(e) =>
                        updateItem(row.key, 'frequency', e.target.value)
                      }
                      disabled={isPending}
                      placeholder="e.g. Twice daily (BD)"
                      className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
                    />
                  </div>

                  {/* Duration Days */}
                  <div className="space-y-1 sm:col-span-3">
                    <label
                      htmlFor={`dur-${row.key}`}
                      className="block text-xs font-medium text-[#0F172A]"
                    >
                      Duration (Days) *
                    </label>
                    <input
                      id={`dur-${row.key}`}
                      type="number"
                      min={1}
                      max={365}
                      step={1}
                      value={row.duration_days}
                      onChange={(e) =>
                        updateItem(row.key, 'duration_days', e.target.value)
                      }
                      disabled={isPending}
                      className="premium-input w-full border bg-background px-3 py-2 text-xs tabular-nums outline-none"
                    />
                  </div>

                  {/* Quantity */}
                  <div className="space-y-1 sm:col-span-3">
                    <label
                      htmlFor={`qty-${row.key}`}
                      className="block text-xs font-medium text-[#0F172A]"
                    >
                      Quantity{med ? ` (${med.unit})` : ''} *
                    </label>
                    <input
                      id={`qty-${row.key}`}
                      type="number"
                      min={1}
                      max={10000}
                      step={1}
                      value={row.quantity}
                      onChange={(e) =>
                        updateItem(row.key, 'quantity', e.target.value)
                      }
                      disabled={isPending}
                      className="premium-input w-full border bg-background px-3 py-2 text-xs tabular-nums outline-none"
                    />
                  </div>

                  {/* Administration Instructions */}
                  <div className="space-y-1 sm:col-span-6">
                    <label
                      htmlFor={`inst-${row.key}`}
                      className="block text-xs font-medium text-[#0F172A]"
                    >
                      Administration Instructions *
                    </label>
                    <input
                      id={`inst-${row.key}`}
                      type="text"
                      maxLength={500}
                      value={row.instructions}
                      onChange={(e) =>
                        updateItem(row.key, 'instructions', e.target.value)
                      }
                      disabled={isPending}
                      placeholder="e.g. Take orally after meals with water"
                      className="premium-input w-full border bg-background px-3 py-2 text-xs outline-none"
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Additional Prescription Notes */}
        <div className="space-y-1.5 pt-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="rx-notes"
              className="block text-xs font-semibold text-[#0F172A]"
            >
              Additional Prescription Notes (Optional)
            </label>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {notes.trim().length} / 1000
            </span>
          </div>
          <textarea
            id="rx-notes"
            rows={3}
            maxLength={1000}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value)
              setIsReviewing(false)
            }}
            disabled={isPending}
            placeholder="General patient guidance, follow-up reminders, or pharmacist notes..."
            className="premium-input w-full border bg-background px-3 py-2 text-sm outline-none"
          />
        </div>

        {/* Pharmacy Contract Notice */}
        <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
          <p>
            Issuing creates a <strong>PENDING</strong> prescription in the
            hospital pharmacy queue. Inventory deduction and dispensing are
            handled separately by pharmacy staff. Once issued, prescription
            items cannot be altered.
          </p>
        </div>

        {/* Review & Confirmation Panel */}
        {isReviewing ? (
          <div className="rounded-xl border-2 border-teal-600/30 bg-teal-50/40 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <ClipboardCheck className="h-5 w-5 text-teal-700" />
              Review Prescription Before Issuing
            </div>

            {selectedEncounter && (
              <p className="text-xs text-slate-700">
                Issuing for{' '}
                <strong>
                  {selectedEncounter.patient_name} (
                  {selectedEncounter.patient_mrn})
                </strong>{' '}
                under{' '}
                <strong>{selectedEncounter.encounter_type}</strong> encounter{' '}
                <span className="font-mono">
                  {selectedEncounter.encounter_id.slice(0, 8).toUpperCase()}
                </span>
                .
              </p>
            )}

            <div className="overflow-x-auto rounded-lg border border-border bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Medicine</th>
                    <th className="px-3 py-2 font-medium">Dosage</th>
                    <th className="px-3 py-2 font-medium">Frequency</th>
                    <th className="px-3 py-2 font-medium">Duration</th>
                    <th className="px-3 py-2 font-medium">Qty</th>
                    <th className="px-3 py-2 font-medium">Instructions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((row) => {
                    const med = medicineById.get(row.medicine_id)
                    return (
                      <tr key={row.key}>
                        <td className="px-3 py-2 font-semibold text-[#0F172A]">
                          {med?.name ?? 'Medicine'}
                        </td>
                        <td className="px-3 py-2">{row.dosage}</td>
                        <td className="px-3 py-2">{row.frequency}</td>
                        <td className="px-3 py-2 tabular-nums">
                          {row.duration_days} days
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {row.quantity} {med?.unit ?? ''}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {row.instructions}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {notes.trim() && (
              <p className="text-xs text-slate-700">
                <strong>Additional Notes:</strong> {notes.trim()}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsReviewing(false)}
                disabled={isPending}
                className="premium-button-outline px-4 py-2 text-xs"
              >
                Edit Items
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
                    Issuing Prescription...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Confirm &amp; Issue Prescription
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
              disabled={isPending}
              className="premium-button inline-flex items-center gap-2 px-5 py-2.5 text-xs"
            >
              <ClipboardCheck className="h-4 w-4" />
              Review Prescription ({items.length}{' '}
              {items.length === 1 ? 'item' : 'items'})
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
