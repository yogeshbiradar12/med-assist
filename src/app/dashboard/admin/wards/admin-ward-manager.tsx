'use client'

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus,
  Pencil,
  Bed,
  Building2,
  Layers,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Lock,
} from 'lucide-react'

import {
  createBedAction,
  createWardAction,
  updateBedAction,
  updateWardAction,
} from '@/lib/wards/actions'
import type {
  ActiveDepartmentOption,
  BedWithContext,
  WardWithDetails,
} from '@/lib/wards/queries'
import {
  COMMON_BED_TYPES,
  COMMON_WARD_TYPES,
  OPERATIONAL_BED_STATUSES,
  BED_STATUS_META,
  formatLabel,
  formatISTDateTimeShort,
} from '@/lib/wards/utils'
import { BedStatusBadge } from '@/components/wards/bed-status-badge'
import { BedStatusActions } from '@/components/wards/bed-status-actions'

const inputClass =
  'premium-input w-full border bg-background px-3 py-2 text-sm outline-none'
const labelClass = 'mb-1 block text-xs font-semibold text-foreground'

// ─── Create Ward Panel ────────────────────────────────────────────────────────

export function AddWardPanel({
  departments,
}: {
  departments: ActiveDepartmentOption[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const form = event.currentTarget
    const formData = new FormData(form)

    setPending(true)
    setError(null)
    setSuccess(null)

    try {
      const res = await createWardAction(formData)
      if (res.error) {
        setError(res.error)
      } else {
        setSuccess('Ward created successfully.')
        form.reset()
        setOpen(false)
        router.refresh()
      }
    } catch {
      setError('Unable to create ward. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev)
            setError(null)
            setSuccess(null)
          }}
          className="premium-button inline-flex items-center gap-2 px-4 py-2.5 text-sm"
        >
          {open ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {open ? 'Close Form' : 'Add Ward'}
        </button>

        {success && !open && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4" />
            {success}
          </span>
        )}
      </div>

      {open && (
        <div className="premium-card p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Create New Ward
              </h2>
              <p className="text-xs text-muted-foreground">
                Assign the ward to an active department and declare its bed
                capacity.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="new_ward_name" className={labelClass}>
                  Ward Name *
                </label>
                <input
                  id="new_ward_name"
                  name="name"
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="e.g., Surgical Ward B"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="new_ward_department" className={labelClass}>
                  Department *
                </label>
                <select
                  id="new_ward_department"
                  name="department_id"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    Select department
                  </option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name} ({dept.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="new_ward_type" className={labelClass}>
                  Ward Type *
                </label>
                <select
                  id="new_ward_type"
                  name="ward_type"
                  required
                  defaultValue="GENERAL"
                  className={inputClass}
                >
                  {COMMON_WARD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {formatLabel(type)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="new_ward_total_beds" className={labelClass}>
                  Total Bed Capacity *
                </label>
                <input
                  id="new_ward_total_beds"
                  name="total_beds"
                  type="number"
                  required
                  min={1}
                  max={500}
                  defaultValue={10}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="new_ward_floor" className={labelClass}>
                  Floor / Location
                </label>
                <input
                  id="new_ward_floor"
                  name="floor"
                  maxLength={50}
                  placeholder="e.g., Floor 2, Block B"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="new_ward_active" className={labelClass}>
                  Operational Status
                </label>
                <select
                  id="new_ward_active"
                  name="is_active"
                  defaultValue="true"
                  className={inputClass}
                >
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </select>
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setOpen(false)}
                className="premium-button-outline px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending || departments.length === 0}
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                {pending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    Create Ward
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

// ─── Inline Bed Row (with Edit Bed + Operational Status Actions) ──────────────

function AdminBedRow({ bed }: { bed: BedWithContext }) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  async function handleEditBed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const formData = new FormData(event.currentTarget)
    formData.set('bed_id', bed.id)

    setPending(true)
    setError(null)
    setSuccess(null)

    try {
      const res = await updateBedAction(formData)
      if (res.error) {
        setError(res.error)
      } else {
        setEditing(false)
        setSuccess('Bed updated.')
        router.refresh()
      }
    } catch {
      setError('Unable to update bed details.')
    } finally {
      setPending(false)
    }
  }

  return (
    <tr className="align-top transition-colors hover:bg-slate-50/70">
      <td className="px-4 py-3.5">
        {editing ? (
          <form onSubmit={handleEditBed} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                name="bed_number"
                required
                maxLength={30}
                defaultValue={bed.bed_number}
                aria-label="Bed number"
                className="premium-input w-28 border bg-background px-2.5 py-1.5 text-xs font-mono outline-none"
              />
              <select
                name="bed_type"
                defaultValue={(bed.bed_type ?? 'STANDARD').toUpperCase()}
                aria-label="Bed type"
                className="premium-input w-36 border bg-background px-2.5 py-1.5 text-xs outline-none"
              >
                {COMMON_BED_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {formatLabel(t)}
                  </option>
                ))}
                {bed.bed_type &&
                  !COMMON_BED_TYPES.includes(
                    bed.bed_type.toUpperCase() as (typeof COMMON_BED_TYPES)[number]
                  ) && (
                    <option value={bed.bed_type.toUpperCase()}>
                      {formatLabel(bed.bed_type)}
                    </option>
                  )}
              </select>
              <button
                type="submit"
                disabled={pending}
                className="premium-button inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                {pending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  'Save'
                )}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setEditing(false)
                  setError(null)
                }}
                className="premium-button-outline px-2.5 py-1.5 text-xs"
              >
                Cancel
              </button>
            </div>
            {error && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {error}
              </p>
            )}
          </form>
        ) : (
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Bed className="h-4 w-4" />
            </div>
            <div>
              <p className="font-mono font-semibold text-[#0F172A]">
                {bed.bed_number}
              </p>
              {success && (
                <p className="text-[11px] font-medium text-emerald-700">
                  {success}
                </p>
              )}
            </div>
          </div>
        )}
      </td>

      <td className="px-4 py-3.5 text-xs text-muted-foreground">
        {formatLabel(bed.bed_type)}
      </td>

      <td className="px-4 py-3.5">
        <div className="space-y-1">
          <BedStatusBadge status={bed.status} />
          {bed.has_active_admission && (
            <p className="inline-flex items-center gap-1 text-[11px] text-rose-700">
              <Lock className="h-3 w-3" />
              Active admission
              {bed.active_admitted_at
                ? ` · ${formatISTDateTimeShort(bed.active_admitted_at)}`
                : ''}
            </p>
          )}
        </div>
      </td>

      <td className="px-4 py-3.5">
        <BedStatusActions
          bedId={bed.id}
          currentStatus={bed.status}
          hasActiveAdmission={bed.has_active_admission}
          wardIsActive={bed.ward_is_active}
        />
      </td>

      <td className="px-4 py-3.5 text-right">
        {!editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(true)
              setSuccess(null)
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
        )}
      </td>
    </tr>
  )
}

// ─── Ward Card with Edit Ward, Add Bed, and Ward-wise Bed Listing ─────────────

export function AdminWardCard({
  ward,
  departments,
  totalConfiguredBedsInWard,
}: {
  ward: WardWithDetails
  departments: ActiveDepartmentOption[]
  totalConfiguredBedsInWard: number
}) {
  const router = useRouter()
  const [editingWard, setEditingWard] = useState(false)
  const [addingBed, setAddingBed] = useState(false)

  const [wardPending, setWardPending] = useState(false)
  const [wardError, setWardError] = useState<string | null>(null)
  const [wardSuccess, setWardSuccess] = useState<string | null>(null)

  const [bedPending, setBedPending] = useState(false)
  const [bedError, setBedError] = useState<string | null>(null)
  const [bedSuccess, setBedSuccess] = useState<string | null>(null)

  const remainingCapacity = Math.max(
    0,
    ward.total_beds - totalConfiguredBedsInWard
  )

  async function handleUpdateWard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (wardPending) return

    const formData = new FormData(event.currentTarget)
    formData.set('ward_id', ward.id)

    setWardPending(true)
    setWardError(null)
    setWardSuccess(null)

    try {
      const res = await updateWardAction(formData)
      if (res.error) {
        setWardError(res.error)
      } else {
        setEditingWard(false)
        setWardSuccess('Ward details updated.')
        router.refresh()
      }
    } catch {
      setWardError('Unable to update ward details.')
    } finally {
      setWardPending(false)
    }
  }

  async function handleAddBed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (bedPending) return

    const form = event.currentTarget
    const formData = new FormData(form)
    formData.set('ward_id', ward.id)

    setBedPending(true)
    setBedError(null)
    setBedSuccess(null)

    try {
      const res = await createBedAction(formData)
      if (res.error) {
        setBedError(res.error)
      } else {
        form.reset()
        setAddingBed(false)
        setBedSuccess('Bed added to ward.')
        router.refresh()
      }
    } catch {
      setBedError('Unable to add bed.')
    } finally {
      setBedPending(false)
    }
  }

  const wardTypeOptions = COMMON_WARD_TYPES.includes(
    ward.ward_type.toUpperCase() as (typeof COMMON_WARD_TYPES)[number]
  )
    ? COMMON_WARD_TYPES
    : [...COMMON_WARD_TYPES, ward.ward_type.toUpperCase()]

  return (
    <section className="premium-card overflow-hidden">
      {/* Ward Header */}
      <div className="border-b p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold text-[#0F172A]">{ward.name}</h2>
              <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                {formatLabel(ward.ward_type)}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  ward.is_active
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {ward.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-sky-700" />
                {ward.department_name}
              </span>
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5 text-teal-700" />
                {ward.floor || 'Floor not specified'}
              </span>
              <span>
                Configured:{' '}
                <strong className="text-foreground">
                  {totalConfiguredBedsInWard} / {ward.total_beds}
                </strong>{' '}
                beds
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingWard((prev) => !prev)
                setAddingBed(false)
                setWardError(null)
              }}
              className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Pencil className="h-3.5 w-3.5" />
              {editingWard ? 'Close Edit' : 'Edit Ward'}
            </button>

            <button
              type="button"
              disabled={!ward.is_active || remainingCapacity === 0}
              title={
                !ward.is_active
                  ? 'Activate ward before adding beds'
                  : remainingCapacity === 0
                    ? 'Increase ward total bed capacity to add more beds'
                    : 'Add a new bed to this ward'
              }
              onClick={() => {
                setAddingBed((prev) => !prev)
                setEditingWard(false)
                setBedError(null)
              }}
              className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              {addingBed ? 'Close Add Bed' : 'Add Bed'}
            </button>
          </div>
        </div>

        {/* Status counts & Occupancy bar */}
        <div className="mt-4 grid gap-2 sm:grid-cols-5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
            <p className="text-[11px] font-medium text-emerald-700">Available</p>
            <p className="text-lg font-bold tabular-nums text-emerald-900">
              {ward.stats.availableBeds}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2">
            <p className="text-[11px] font-medium text-rose-700">Occupied</p>
            <p className="text-lg font-bold tabular-nums text-rose-900">
              {ward.stats.occupiedBeds}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2">
            <p className="text-[11px] font-medium text-sky-700">Reserved</p>
            <p className="text-lg font-bold tabular-nums text-sky-900">
              {ward.stats.reservedBeds}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
            <p className="text-[11px] font-medium text-amber-700">
              Maintenance
            </p>
            <p className="text-lg font-bold tabular-nums text-amber-900">
              {ward.stats.maintenanceBeds}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-medium text-muted-foreground">
              Occupancy
            </p>
            <p className="text-lg font-bold tabular-nums text-[#0F172A]">
              {ward.stats.occupancyPercentage}%
            </p>
          </div>
        </div>

        {(wardSuccess || bedSuccess) && (
          <div
            role="status"
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {wardSuccess || bedSuccess}
          </div>
        )}
      </div>

      {/* Inline Edit Ward Form */}
      {editingWard && (
        <div className="border-b bg-slate-50/70 p-5">
          <h3 className="mb-3 text-sm font-semibold text-[#0F172A]">
            Edit Ward Configuration
          </h3>

          {wardError && (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{wardError}</span>
            </div>
          )}

          <form onSubmit={handleUpdateWard} className="space-y-4">
            <fieldset
              disabled={wardPending}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div>
                <label className={labelClass}>Ward Name *</label>
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={100}
                  defaultValue={ward.name}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Department *</label>
                <select
                  name="department_id"
                  required
                  defaultValue={ward.department_id}
                  className={inputClass}
                >
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name} ({dept.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Ward Type *</label>
                <select
                  name="ward_type"
                  required
                  defaultValue={ward.ward_type.toUpperCase()}
                  className={inputClass}
                >
                  {wardTypeOptions.map((type) => (
                    <option key={type} value={type}>
                      {formatLabel(type)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>
                  Total Bed Capacity * (min {Math.max(1, totalConfiguredBedsInWard)})
                </label>
                <input
                  name="total_beds"
                  type="number"
                  required
                  min={Math.max(1, totalConfiguredBedsInWard)}
                  max={500}
                  defaultValue={ward.total_beds}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Floor / Location</label>
                <input
                  name="floor"
                  maxLength={50}
                  defaultValue={ward.floor ?? ''}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Operational Status</label>
                <select
                  name="is_active"
                  defaultValue={ward.is_active ? 'true' : 'false'}
                  className={inputClass}
                >
                  <option value="true">Active</option>
                  <option value="false">Inactive (No new admissions)</option>
                </select>
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                Wards are deactivated rather than permanently deleted to
                preserve admission history.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={wardPending}
                  onClick={() => setEditingWard(false)}
                  className="premium-button-outline px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={wardPending}
                  className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  {wardPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Inline Add Bed Form */}
      {addingBed && (
        <div className="border-b bg-teal-50/40 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Add Bed to {ward.name}
            </h3>
            <span className="text-xs text-muted-foreground">
              Remaining capacity: <strong>{remainingCapacity}</strong> bed(s)
            </span>
          </div>

          {bedError && (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{bedError}</span>
            </div>
          )}

          <form onSubmit={handleAddBed} className="space-y-4">
            <fieldset
              disabled={bedPending}
              className="grid gap-3 sm:grid-cols-3"
            >
              <div>
                <label className={labelClass}>Bed Number *</label>
                <input
                  name="bed_number"
                  required
                  maxLength={30}
                  placeholder="e.g., G-07"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Bed Type</label>
                <select
                  name="bed_type"
                  defaultValue="STANDARD"
                  className={inputClass}
                >
                  {COMMON_BED_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {formatLabel(type)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Initial Operational Status</label>
                <select
                  name="status"
                  defaultValue="AVAILABLE"
                  className={inputClass}
                >
                  {OPERATIONAL_BED_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {BED_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                Bed numbers must be unique within the ward. Occupied status is
                only assigned via patient admission.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={bedPending}
                  onClick={() => setAddingBed(false)}
                  className="premium-button-outline px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bedPending}
                  className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  {bedPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Adding...
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Add Bed
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Ward-wise Bed Listing */}
      {ward.beds.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm text-muted-foreground">
          {totalConfiguredBedsInWard === 0
            ? 'No beds configured in this ward yet. Use "Add Bed" above to add beds.'
            : 'No beds in this ward match the current filter.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Bed Number
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Type
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Operational Status Control
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Edit
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ward.beds.map((bed) => (
                <AdminBedRow key={bed.id} bed={bed} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
