import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  CalendarPlus,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getBookingFormData } from '@/lib/appointments/queries'
import AppointmentBookingForm from './booking-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Book Appointment',
}

type PageProps = {
  searchParams: Promise<{
    patientId?: string
  }>
}

export default function BookAppointmentPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading appointment booking form...
          </p>
        </div>
      }
    >
      <BookAppointmentContent searchParams={searchParams} />
    </Suspense>
  )
}

async function BookAppointmentContent({ searchParams }: PageProps) {
  await requirePageAuth('/dashboard/receptionist/appointments/new')

  const params = await searchParams
  const preselectedPatientId =
    typeof params.patientId === 'string' ? params.patientId.trim() : ''

  let data: Awaited<ReturnType<typeof getBookingFormData>> | null = null
  let errorMessage = ''

  try {
    data = await getBookingFormData(preselectedPatientId)
  } catch {
    errorMessage =
      'Unable to load booking data right now. Please refresh and try again.'
  }

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/receptionist/appointments"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to appointments
      </Link>

      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-teal-50 text-teal-700">
            <CalendarPlus className="h-6 w-6" />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Book New Appointment
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Schedule a 30-minute consultation with an active doctor based on
              live availability.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
        <div>
          <p className="font-semibold text-teal-900">
            Schedule integrity &amp; overlap protection
          </p>
          <p className="mt-1 text-sm text-teal-800">
            All appointments are validated in Asia/Kolkata (IST) against doctor
            schedules, session capacity limits, and overlapping doctor or
            patient bookings.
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
          <AppointmentBookingForm
            patients={data.patients}
            doctors={data.doctors}
            departments={data.departments}
            bookedSlots={data.bookedSlots}
            todayIST={data.todayIST}
            serverNowIso={data.serverNowIso}
            initialPatientId={preselectedPatientId}
          />
        )
      )}
    </div>
  )
}
