
import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { ArrowLeft, Pencil, ShieldCheck } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientById } from '@/lib/patients/queries'
import EditPatientForm from './edit-patient-form'

export const metadata: Metadata = {
  title: 'Edit Patient',
}

const BASE_PATH = '/dashboard/receptionist/patients'

type PageProps = {
  params: Promise<{ id: string }>
}

async function EditPatientContent({ params }: PageProps) {
  await requirePageAuth(BASE_PATH)

  const { id } = await params
  const patient = await getPatientById(id)

  if (!patient) {
    notFound()
  }

  return (
    <div className="space-y-6">
      <Link
        href={`${BASE_PATH}/${patient.id}`}
        className="premium-button-outline inline-flex items-center gap-2"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to patient details
      </Link>

      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon">
            <Pencil className="h-6 w-6" />
          </div>

          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">
              Edit Patient
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Update information for {patient.full_name}
            </p>
          </div>
        </div>
      </div>

      <div className="premium-card flex items-start gap-3 p-4">
        <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-teal-600" />

        <div>
          <p className="font-medium text-slate-900">
            Secure patient editing
          </p>

          <p className="mt-1 text-sm text-slate-500">
            Medical Record Number and patient identity
            cannot be modified. All saved changes are
            recorded in the audit log.
          </p>
        </div>
      </div>

      <EditPatientForm
        key={`${patient.id}:${patient.updated_at}`}
        patient={patient}
      />
    </div>
  )
}

export default function EditPatientPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="premium-card p-6 text-sm text-slate-500">
          Loading patient information...
        </div>
      }
    >
      <EditPatientContent {...props} />
    </Suspense>
  )
}
