import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  ContactRound,
  HeartPulse,
  Phone,
  ShieldCheck,
  UserRound,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientPortalSummary } from '@/lib/patient-portal/queries'
import {
  calculatePortalAgeYears,
  formatPortalGender,
  formatPortalISTDate,
  formatPortalISTDateTime,
} from '@/lib/patient-portal/utils'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'My Medical Profile',
}

function ProfileField({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string | null | undefined
  mono?: boolean
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={`mt-1 whitespace-pre-wrap break-words text-sm font-semibold text-[#0F172A] ${
          mono ? 'font-mono' : ''
        }`}
      >
        {value?.trim() || 'Not recorded'}
      </p>
    </div>
  )
}

export default function PatientProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-52 rounded-2xl border bg-slate-100" />
          <div className="h-44 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading your medical profile...
          </p>
        </div>
      }
    >
      <PatientProfileContent />
    </Suspense>
  )
}

async function PatientProfileContent() {
  const user = await requirePageAuth('/dashboard/patient/profile')

  let profile: Awaited<ReturnType<typeof getPatientPortalSummary>> = null
  let errorMessage = ''

  try {
    profile = await getPatientPortalSummary()
  } catch {
    errorMessage =
      'Unable to load your personal medical profile right now. Please refresh or contact hospital support.'
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/patient"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to my health portal
      </Link>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-rose-50 text-rose-700">
              <UserRound className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Personal Medical Profile
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Verified hospital demographic, contact, and allergy information
                (read-only).
              </p>
            </div>
          </div>

          {profile && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs">
              <p className="text-teal-800">Medical Record Number</p>
              <p className="font-mono text-sm font-bold text-teal-900">
                {profile.mrn}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="text-sm font-semibold text-red-800">
              Unable to load profile
            </p>
            <p className="mt-1 text-xs text-red-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Unlinked Account State */}
      {!errorMessage && !profile && (
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="your verified personal medical profile"
        />
      )}

      {/* Linked Medical Profile Sections */}
      {profile && (
        <>
          {/* Personal & Identity Information */}
          <section className="premium-card p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-teal-50 text-teal-700">
                <UserRound className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Identity &amp; Demographics
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              <ProfileField label="Full Name" value={profile.full_name} />
              <ProfileField
                label="Medical Record Number (MRN)"
                value={profile.mrn}
                mono
              />
              <ProfileField
                label="Date of Birth"
                value={`${formatPortalISTDate(profile.date_of_birth)} (${calculatePortalAgeYears(profile.date_of_birth)} yrs)`}
              />
              <ProfileField
                label="Gender"
                value={formatPortalGender(profile.gender)}
              />
              <ProfileField
                label="Blood Group"
                value={profile.blood_group || 'Not recorded'}
              />
            </div>
          </section>

          {/* Contact Information */}
          <section className="premium-card p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-sky-50 text-sky-700">
                <Phone className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Contact Information
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <ProfileField label="Phone Number" value={profile.phone} />
              <ProfileField
                label="Email on Hospital Record"
                value={profile.email || user.email || 'Not recorded'}
              />
              <div className="sm:col-span-2">
                <ProfileField
                  label="Residential Address"
                  value={profile.address}
                />
              </div>
            </div>
          </section>

          {/* Emergency Contact */}
          <section className="premium-card p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-orange-50 text-orange-700">
                <ContactRound className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Emergency Contact
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <ProfileField
                label="Contact Person"
                value={profile.emergency_contact_name}
              />
              <ProfileField
                label="Emergency Phone Number"
                value={profile.emergency_contact_phone}
              />
            </div>
          </section>

          {/* Recorded Allergies */}
          <section className="premium-card p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-rose-50 text-rose-700">
                <HeartPulse className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Recorded Allergies
              </h2>
            </div>

            <div
              className={`rounded-xl border p-4 text-sm ${
                profile.allergies?.trim()
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-border bg-slate-50/70 text-muted-foreground'
              }`}
            >
              <p className="whitespace-pre-wrap">
                {profile.allergies?.trim() ||
                  'No known allergies recorded on your hospital profile. Inform your clinician or reception staff if you have any allergies.'}
              </p>
            </div>
          </section>

          {/* Record Metadata */}
          <section className="premium-card p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="premium-icon bg-purple-50 text-purple-700">
                <CalendarDays className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Record Verification Metadata
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <ProfileField
                label="Registered On (IST)"
                value={`${formatPortalISTDateTime(profile.created_at)} IST`}
              />
              <ProfileField
                label="Last Updated (IST)"
                value={`${formatPortalISTDateTime(profile.updated_at)} IST`}
              />
            </div>
          </section>
        </>
      )}

      {/* Read-Only & Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <div>
          <p className="text-sm font-semibold text-[#0F766E]">
            Read-only hospital demographic record
          </p>
          <p className="mt-0.5 text-xs text-[#0F766E]/80">
            To protect medical record integrity, demographic details, blood
            group, and allergies can only be updated by authorized hospital
            reception or clinical staff. Please visit reception if any detail
            requires correction.
          </p>
        </div>
      </div>
    </div>
  )
}
