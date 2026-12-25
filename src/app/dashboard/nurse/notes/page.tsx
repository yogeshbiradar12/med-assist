import Link from 'next/link'
import { Suspense } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bed,
  ClipboardList,
  Clock,
  Filter,
  Heart,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import {
  getNurseAssignedPatients,
  getNursingNotes,
} from '@/lib/nursing/queries'
import {
  formatNursingISTDateTime,
  getCurrentISTDateTimeLocal,
} from '@/lib/nursing/utils'
import { RecordNursingNoteForm } from '@/components/nursing/record-note-form'
import { EncounterStatusBadge } from '@/components/encounters/encounter-badges'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Nursing Notes',
}

const BASE_PATH = '/dashboard/nurse/notes'

type PageProps = {
  searchParams: Promise<{
    q?: string
    patient?: string
    encounter?: string
  }>
}

export default function NurseNotesPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-24 rounded-2xl border bg-slate-100"
              />
            ))}
          </div>
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading nursing notes workspace...
          </p>
        </div>
      }
    >
      <NurseNotesContent searchParams={searchParams} />
    </Suspense>
  )
}

async function NurseNotesContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const patientId =
    typeof params.patient === 'string' ? params.patient.trim() : ''
  const encounterId =
    typeof params.encounter === 'string' ? params.encounter.trim() : ''

  let assignedData: Awaited<ReturnType<typeof getNurseAssignedPatients>> | null =
    null
  let notesHistory: Awaited<ReturnType<typeof getNursingNotes>> = []
  let errorMessage = ''

  try {
    const [assignedRes, notesRes] = await Promise.all([
      getNurseAssignedPatients(),
      getNursingNotes({
        patientId: patientId || undefined,
        search: search || undefined,
      }),
    ])
    assignedData = assignedRes
    notesHistory = notesRes
  } catch {
    errorMessage =
      'Unable to load nursing notes right now. Ensure migration 025 is applied and refresh.'
  }

  const allPatients = assignedData?.allPatients ?? []
  const stats = assignedData?.stats
  const hasFilters = Boolean(search || patientId)
  const defaultNotedAtLocal = getCurrentISTDateTimeLocal()

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/nurse"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to nursing overview
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/nurse/patients"
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Heart className="h-3.5 w-3.5" />
            Assigned Patients
          </Link>
          <Link
            href="/dashboard/nurse/vitals"
            className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Activity className="h-3.5 w-3.5" />
            Record Vitals
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Header */}
      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-teal-50 text-teal-700">
            <ClipboardList className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">Nursing Notes</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {user.profile.full_name} · Document bedside care activities,
              patient observations, and shift handovers.
            </p>
          </div>
        </div>
      </div>

      {/* Scope Banner */}
      {stats && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <div>
            <p className="text-sm font-semibold text-teal-900">
              {stats.isAdminScope
                ? 'Administrator nursing documentation overview'
                : stats.assignedDepartmentName
                  ? `Scoped to assigned department: ${stats.assignedDepartmentName}`
                  : 'No active department assigned to your staff profile'}
            </p>
            <p className="mt-0.5 text-xs text-teal-800">
              {stats.isAdminScope
                ? 'Viewing and authoring nursing notes across active inpatient admissions.'
                : stats.assignedDepartmentName
                  ? `Showing and recording append-only nursing notes for currently admitted patients in ${stats.assignedDepartmentName}.`
                  : 'An administrator must assign an active department to your staff profile before you can record nursing notes.'}
            </p>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Active Inpatients
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#0F172A]">
            {stats ? stats.activeInpatients : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Open Encounters Ready
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
            {stats ? stats.openIpdEncounters : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Notes Recorded Today
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-teal-700">
            {stats ? stats.notesToday : '—'}
          </p>
        </div>

        <div className="premium-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Notes Matching View
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
            {notesHistory.length}
          </p>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Add Nursing Note Form */}
      {assignedData && (
        <RecordNursingNoteForm
          patients={allPatients}
          defaultPatientId={patientId}
          defaultEncounterId={encounterId}
          defaultNotedAtLocal={defaultNotedAtLocal}
        />
      )}

      {/* Nursing Note History */}
      <section className="premium-card overflow-hidden">
        <div className="border-b p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Nursing Note History ({notesHistory.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Permanent append-only care records ordered from most recent to
              oldest.
            </p>
          </div>

          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-7">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search note text, patient name, MRN, ward, or author..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-5">
                <select
                  name="patient"
                  defaultValue={patientId}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Assigned Patients</option>
                  {allPatients.map((pt) => (
                    <option key={pt.patient_id} value={pt.patient_id}>
                      {pt.patient_name} ({pt.patient_mrn}) · {pt.ward_name} Bed{' '}
                      {pt.bed_number}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Filter className="h-3.5 w-3.5" />
                Apply Filters
              </button>
              {hasFilters && (
                <Link
                  href={BASE_PATH}
                  className="premium-button-outline inline-flex items-center px-3.5 py-2 text-xs"
                >
                  Clear Filters
                </Link>
              )}
            </div>
          </form>
        </div>

        {notesHistory.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="premium-icon mb-3 bg-slate-100 text-slate-500">
              <ClipboardList className="h-6 w-6" />
            </div>
            <h3 className="font-semibold text-[#0F172A]">
              No nursing notes found
            </h3>
            <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
              {hasFilters
                ? 'No nursing notes match your current search or patient filter.'
                : 'Nursing observations documented for active inpatients in your department will appear here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y">
            {notesHistory.map((item) => (
              <article key={item.note_id} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {item.patient_name}
                    </p>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                      {item.patient_mrn}
                    </span>
                    {item.ward_name && item.bed_number && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                        <Bed className="h-3.5 w-3.5" />
                        {item.ward_name} · Bed {item.bed_number}
                      </span>
                    )}
                    <EncounterStatusBadge status={item.encounter_status} />
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" />
                    {formatNursingISTDateTime(item.noted_at)} IST
                  </span>
                </div>

                <p className="whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-sm leading-relaxed text-slate-800">
                  {item.note}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <UserRound className="h-3.5 w-3.5 text-teal-700" />
                    Authored by {item.nurse_name}
                  </span>
                  <span className="font-mono text-[11px]">
                    Encounter {item.encounter_id.slice(0, 8).toUpperCase()}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
