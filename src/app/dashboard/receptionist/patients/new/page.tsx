import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  UserPlus,
  ShieldCheck,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import PatientForm from '../patient-form'
export const metadata = {
  title: 'Patient Registration',
}

export default function PatientRegistrationPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-muted-foreground">
          Loading patient registration...
        </div>
      }
    >
      <PatientRegistrationContent />
    </Suspense>
  )
}

async function PatientRegistrationContent() {
  await requirePageAuth(
  '/dashboard/receptionist/patients/new'
)

  return (
    <div className="space-y-6 animate-enter">

      <Link
       href="/dashboard/receptionist/patients"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to patient directory
      </Link>

      <div className="premium-card p-6">
        <div className="flex items-center gap-4">

          <div className="premium-icon bg-teal-50 text-teal-700">
            <UserPlus className="h-6 w-6" />
          </div>

          <div>
            <h1 className="text-2xl font-bold">
              Patient Registration
            </h1>

            <p className="mt-1 text-sm text-muted-foreground">
              Register a new patient and generate
              their Medical Record Number.
            </p>
          </div>

        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4">

        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />

        <div>
          <p className="font-semibold text-teal-900">
            Secure patient registration
          </p>

          <p className="mt-1 text-sm text-teal-800">
            Medical Record Numbers are generated
            automatically. Registration is restricted
            to authorized hospital staff.
          </p>
        </div>

      </div>

      <PatientForm />

    </div>
  )
}