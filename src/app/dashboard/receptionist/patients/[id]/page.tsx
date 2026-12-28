
import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import {
  ArrowLeft,
  UserRound,
  Phone,
  ContactRound,
  HeartPulse,
  CalendarDays,
  ShieldCheck,
  Pencil,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientById } from '@/lib/patients/queries'
import { getPatientAccountLinkInfo } from '@/lib/patient-portal/queries'
import { PatientAccountLinkingCard } from '@/components/patients/patient-account-linking-card'

export const metadata = {
  title: 'Patient Details',
}

const BASE_PATH = '/dashboard/receptionist/patients'

type PageProps = {
  params: Promise<{
    id: string
  }>
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

function DetailField({
  label,
  value,
}: {
  label: string
  value: string | null
}) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted-foreground">
        {label}
      </p>

      <p className="mt-1 whitespace-pre-wrap break-words font-medium">
        {value?.trim() || 'Not provided'}
      </p>
    </div>
  )
}

export default function PatientDetailsPage({
  params,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-muted-foreground">
          Loading patient details...
        </div>
      }
    >
      <PatientDetailsContent params={params} />
    </Suspense>
  )
}

async function PatientDetailsContent({
  params,
}: PageProps) {
  const user = await requirePageAuth(BASE_PATH)

  const { id } = await params

  const [patient, linkInfo] = await Promise.all([
    getPatientById(id),
    getPatientAccountLinkInfo(id),
  ])

  if (!patient) {
    notFound()
  }

  return (
    <div className="space-y-6 animate-enter">

      {/* Back navigation */}

      <Link
        href={BASE_PATH}
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to patient directory
      </Link>

      {/* Patient header */}

      <div className="premium-card p-6">
        <div className="flex flex-wrap items-center gap-4">

          <div className="premium-icon shrink-0 bg-teal-50 text-teal-700">
            <UserRound className="h-6 w-6" />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="break-words text-2xl font-bold">
              {patient.full_name}
            </h1>

            <p className="mt-1 text-sm text-muted-foreground">
              Medical Record Number: {patient.mrn}
            </p>
          </div>

          {/* Edit patient button */}

          <Link
            href={`${BASE_PATH}/${patient.id}/edit`}
            prefetch={false}
            className="premium-button inline-flex shrink-0 items-center justify-center gap-2"
          >
            <Pencil className="h-4 w-4" />
            Edit Patient
          </Link>

        </div>
      </div>

      {/* Security information */}

      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4">

        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />

        <div>
          <p className="font-semibold text-teal-900">
            Protected patient record
          </p>

          <p className="mt-1 text-sm text-teal-800">
            Patient information is restricted to
            authorized hospital staff.
          </p>
        </div>

      </div>

      {/* Patient portal account linking */}

      <PatientAccountLinkingCard
        patientId={patient.id}
        patientName={patient.full_name}
        patientMrn={patient.mrn}
        linkInfo={linkInfo}
        canUnlink={user.profile.role === 'ADMIN'}
      />

      {/* Personal information */}

      <div className="premium-card p-6">

        <div className="mb-6 flex items-center gap-3">

          <div className="premium-icon bg-teal-50 text-teal-700">
            <UserRound className="h-5 w-5" />
          </div>

          <h2 className="text-lg font-semibold">
            Personal Information
          </h2>

        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">

          <DetailField
            label="Full Name"
            value={patient.full_name}
          />

          <DetailField
            label="Medical Record Number"
            value={patient.mrn}
          />

          <DetailField
            label="Date of Birth"
            value={formatDate(patient.date_of_birth)}
          />

          <DetailField
            label="Gender"
            value={
              patient.gender.charAt(0) +
              patient.gender.slice(1).toLowerCase()
            }
          />

          <DetailField
            label="Blood Group"
            value={patient.blood_group || 'Unknown'}
          />

        </div>
      </div>

      {/* Contact information */}

      <div className="premium-card p-6">

        <div className="mb-6 flex items-center gap-3">

          <div className="premium-icon bg-sky-50 text-sky-700">
            <Phone className="h-5 w-5" />
          </div>

          <h2 className="text-lg font-semibold">
            Contact Information
          </h2>

        </div>

        <div className="grid gap-6 sm:grid-cols-2">

          <DetailField
            label="Phone Number"
            value={patient.phone}
          />

          <DetailField
            label="Email Address"
            value={patient.email}
          />

          <div className="sm:col-span-2">
            <DetailField
              label="Residential Address"
              value={patient.address}
            />
          </div>

        </div>
      </div>

      {/* Emergency contact */}

      <div className="premium-card p-6">

        <div className="mb-6 flex items-center gap-3">

          <div className="premium-icon bg-orange-50 text-orange-700">
            <ContactRound className="h-5 w-5" />
          </div>

          <h2 className="text-lg font-semibold">
            Emergency Contact
          </h2>

        </div>

        <div className="grid gap-6 sm:grid-cols-2">

          <DetailField
            label="Contact Person"
            value={patient.emergency_contact_name}
          />

          <DetailField
            label="Emergency Phone Number"
            value={patient.emergency_contact_phone}
          />

        </div>
      </div>

      {/* Medical information */}

      <div className="premium-card p-6">

        <div className="mb-6 flex items-center gap-3">

          <div className="premium-icon bg-rose-50 text-rose-700">
            <HeartPulse className="h-5 w-5" />
          </div>

          <h2 className="text-lg font-semibold">
            Medical Information
          </h2>

        </div>

        <DetailField
          label="Known Allergies"
          value={
            patient.allergies ||
            'Unknown - allergy information not recorded'
          }
        />

      </div>

      {/* Registration information */}

      <div className="premium-card p-6">

        <div className="mb-6 flex items-center gap-3">

          <div className="premium-icon bg-purple-50 text-purple-700">
            <CalendarDays className="h-5 w-5" />
          </div>

          <h2 className="text-lg font-semibold">
            Registration Information
          </h2>

        </div>

        <div className="grid gap-6 sm:grid-cols-2">

          <DetailField
            label="Registered On (IST)"
            value={formatDateTime(patient.created_at)}
          />

          <DetailField
            label="Last Updated (IST)"
            value={formatDateTime(patient.updated_at)}
          />

        </div>
      </div>

    </div>
  )
}
