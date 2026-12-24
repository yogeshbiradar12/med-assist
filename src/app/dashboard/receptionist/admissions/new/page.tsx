import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Bed,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getAdmissionFormData } from '@/lib/admissions/queries'
import PatientAdmissionForm from './admission-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'New Patient Admission',
}

type PageProps = {
  searchParams: Promise<{
    patientId?: string
  }>
}

export default function NewAdmissionPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading admission form...
          </p>
        </div>
      }
    >
      <NewAdmissionContent searchParams={searchParams} />
    </Suspense>
  )
}

async function NewAdmissionContent({ searchParams }: PageProps) {
  await requirePageAuth('/dashboard/receptionist/admissions/new')

  const params = await searchParams
  const preselectedPatientId =
    typeof params.patientId === 'string' ? params.patientId.trim() : ''

  let data: Awaited<ReturnType<typeof getAdmissionFormData>> | null = null
  let errorMessage = ''

  try {
    data = await getAdmissionFormData(preselectedPatientId)
  } catch {
    errorMessage =
      'Unable to load admission form data. Ensure migration 023 is applied and refresh.'
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/receptionist/admissions"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to admissions
      </Link>

      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-teal-50 text-teal-700">
            <Bed className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Admit Patient
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Admit a registered patient, assign an attending doctor, and
              allocate an available bed atomically.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="text-sm font-semibold text-teal-900">
            Atomic bed allocation &amp; duplicate admission prevention
          </p>
          <p className="mt-0.5 text-xs text-teal-800">
            Allocating an AVAILABLE bed in an active ward automatically marks it
            OCCUPIED via the database synchronization trigger. Clinical
            discharge decisions remain restricted to the assigned doctor or an
            administrator.
          </p>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : (
        data && (
          <PatientAdmissionForm
            patients={data.patients}
            doctors={data.doctors}
            wards={data.wards}
            totalAvailableBeds={data.totalAvailableBeds}
            initialPatientId={preselectedPatientId}
          />
        )
      )}
    </div>
  )
}
