import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CalendarPlus,
  ShieldCheck,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatientBookingFormData } from '@/lib/appointments/queries'
import { UnlinkedPatientNotice } from '@/components/patient-portal/unlinked-patient-notice'
import PatientBookingForm from './patient-booking-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Request Appointment',
}

export default function PatientBookAppointmentPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-52 rounded-2xl border bg-slate-100" />
          <div className="h-52 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading available doctors and schedules...
          </p>
        </div>
      }
    >
      <PatientBookAppointmentContent />
    </Suspense>
  )
}

async function PatientBookAppointmentContent() {
  const user = await requirePageAuth('/dashboard/patient/appointments/new')

  let data: Awaited<ReturnType<typeof getPatientBookingFormData>> | null = null
  let errorMessage = ''

  try {
    data = await getPatientBookingFormData()
  } catch {
    errorMessage =
      'Unable to load appointment booking schedules right now. Please ensure migration 029 is applied or contact hospital support.'
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/patient/appointments"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to my appointments
      </Link>

      {/* Page Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <CalendarPlus className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Book an Appointment
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Request a 30-minute consultation slot (IST). Hospital reception
                will verify and confirm your request.
              </p>
            </div>
          </div>

          {data?.linkedPatient && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs">
              <p className="text-teal-800">Medical Record Number</p>
              <p className="font-mono text-sm font-bold text-teal-900">
                {data.linkedPatient.mrn}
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
              Unable to load booking options
            </p>
            <p className="mt-1 text-xs text-red-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Staff Preview Notice */}
      {data && data.isStaffPreview && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-5 text-sm text-sky-900">
          <p className="font-semibold">Patient self-service booking portal</p>
          <p className="mt-1 text-xs text-sky-800">
            Only verified, linked PATIENT accounts can submit self-service
            appointment requests. As hospital staff, use direct reception
            booking instead.
          </p>
          <Link
            href="/dashboard/receptionist/appointments/new"
            className="premium-button mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs"
          >
            Go to Reception Booking
          </Link>
        </div>
      )}

      {/* Unlinked Patient Account Notice */}
      {data && !data.isStaffPreview && !data.linkedPatient && (
        <UnlinkedPatientNotice
          userName={user.profile.full_name}
          userEmail={user.email}
          contextLabel="self-service appointment booking"
        />
      )}

      {/* Self-Service Booking Form */}
      {data && data.canSubmitRequest && data.linkedPatient && (
        <PatientBookingForm
          patient={data.linkedPatient}
          doctors={data.doctors}
          departments={data.departments}
          bookedSlots={data.bookedSlots}
          ownPendingRequestSlots={data.ownPendingRequestSlots}
          pendingRequestCount={data.pendingRequestCount}
          todayIST={data.todayIST}
          serverNowIso={data.serverNowIso}
        />
      )}

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
        <p className="text-xs text-[#0F766E]">
          Appointment requests are automatically linked to your verified
          hospital medical record and reviewed by authorized reception staff.
        </p>
      </div>
    </div>
  )
}
