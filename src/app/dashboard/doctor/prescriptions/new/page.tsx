import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Info,
  Pill,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  getActiveCatalogMedicines,
  getEligiblePrescriptionEncounters,
} from '@/lib/prescriptions/queries'
import { CreatePrescriptionForm } from '@/components/prescriptions/create-prescription-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Create Prescription',
}

type PageProps = {
  searchParams: Promise<{
    encounter?: string
  }>
}

export default function NewPrescriptionPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading prescription form and pharmacy catalog...
          </p>
        </div>
      }
    >
      <NewPrescriptionContent searchParams={searchParams} />
    </Suspense>
  )
}

async function NewPrescriptionContent({ searchParams }: PageProps) {
  const user = await requirePageAuth('/dashboard/doctor/prescriptions')
  const params = await searchParams
  const defaultEncounterId =
    typeof params.encounter === 'string' ? params.encounter.trim() : ''

  const canIssue = PERMISSIONS.canIssuePrescriptions.includes(user.profile.role)

  if (!canIssue) {
    return (
      <div className="space-y-6 animate-enter">
        <Link
          href="/dashboard/doctor/prescriptions"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to prescriptions
        </Link>

        <div className="premium-card p-6">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h1 className="text-base font-semibold">
                Doctor authorization required to issue prescriptions
              </h1>
              <p className="mt-1 text-xs leading-relaxed">
                Only active authenticated doctor accounts can generate clinical
                prescriptions. Administrator accounts have read-only oversight
                of issued prescriptions.
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  let encounters: Awaited<
    ReturnType<typeof getEligiblePrescriptionEncounters>
  > = []
  let medicines: Awaited<ReturnType<typeof getActiveCatalogMedicines>> = []
  let errorMessage = ''

  try {
    const [encRes, medRes] = await Promise.all([
      getEligiblePrescriptionEncounters(),
      getActiveCatalogMedicines(),
    ])
    encounters = encRes
    medicines = medRes
  } catch {
    errorMessage =
      'Unable to load eligible encounters or the active medicine catalog right now.'
  }

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={
            defaultEncounterId
              ? `/dashboard/doctor/encounters/${defaultEncounterId}`
              : '/dashboard/doctor/prescriptions'
          }
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          {defaultEncounterId
            ? 'Back to clinical encounter'
            : 'Back to prescriptions'}
        </Link>

        <Link
          href="/dashboard/doctor/prescriptions"
          className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
        >
          <Pill className="h-3.5 w-3.5" />
          All Prescriptions
        </Link>
      </div>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-emerald-50 text-emerald-700">
            <Pill className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Create Clinical Prescription
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Dr. {user.profile.full_name} · Select an active OPEN consultation
              and prescribe medicines from the verified hospital pharmacy
              catalog.
            </p>
          </div>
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

      {/* No Eligible Open Encounters Empty State */}
      {!errorMessage && encounters.length === 0 && (
        <div className="premium-card p-8 text-center space-y-4">
          <div className="premium-icon mx-auto bg-amber-50 text-amber-700">
            <Stethoscope className="h-6 w-6" />
          </div>
          <div className="mx-auto max-w-md space-y-1.5">
            <h2 className="text-base font-semibold text-[#0F172A]">
              No OPEN clinical encounters available
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Prescriptions can only be issued during an active{' '}
              <strong>OPEN</strong> consultation (and, for inpatients, while the
              admission is currently <strong>ADMITTED</strong>). Start a
              consultation from your appointments queue or admitted patients
              list first.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Link
              href="/dashboard/doctor/appointments"
              className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Appointment Queue
            </Link>
            <Link
              href="/dashboard/doctor/encounters"
              className="premium-button-outline inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Stethoscope className="h-3.5 w-3.5" />
              View Encounters
            </Link>
          </div>
        </div>
      )}

      {/* Empty Pharmacy Medicine Catalog State */}
      {!errorMessage && encounters.length > 0 && medicines.length === 0 && (
        <div className="premium-card p-8">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">
                No active medicines available in the pharmacy catalog
              </h2>
              <p className="text-xs leading-relaxed">
                The hospital medicine master catalog (`public.medicines`)
                currently has no active entries. Prescriptions cannot be created
                until pharmacy staff or seed data populate active catalog
                medicines. Coordinate with the pharmacy module administrator
                before prescribing.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Prescription Creation Form */}
      {!errorMessage && encounters.length > 0 && medicines.length > 0 && (
        <CreatePrescriptionForm
          encounters={encounters}
          medicines={medicines}
          defaultEncounterId={defaultEncounterId}
        />
      )}
    </div>
  )
}
