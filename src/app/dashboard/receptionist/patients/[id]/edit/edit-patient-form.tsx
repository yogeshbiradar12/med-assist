
'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  UserRound,
  Phone,
  ContactRound,
  HeartPulse,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  LockKeyhole,
  RefreshCw,
} from 'lucide-react'

import {
  updatePatientAction,
  type PatientUpdateResult,
} from '@/lib/patients/actions'

type EditablePatient = {
  id: string
  mrn: string
  full_name: string
  date_of_birth: string
  gender: string
  blood_group: string | null
  phone: string
  email: string | null
  address: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  allergies: string | null
  updated_at: string
}

type Props = {
  patient: EditablePatient
}

const BASE_PATH = '/dashboard/receptionist/patients'

const BLOOD_GROUPS = [
  'A+', 'A-', 'B+', 'B-',
  'AB+', 'AB-', 'O+', 'O-',
]

const labelClass =
  'mb-2 block text-sm font-medium text-slate-700'

const inputClass = 'premium-input w-full'

export default function EditPatientForm({ patient }: Props) {
  const submittingRef = useRef(false)

  const [pending, setPending] = useState(false)

  const [result, setResult] =
    useState<PatientUpdateResult | null>(null)

  const detailsPath = `${BASE_PATH}/${patient.id}`

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (
      submittingRef.current ||
      result?.success ||
      result?.conflict
    ) {
      return
    }

    const formData = new FormData(event.currentTarget)

    submittingRef.current = true
    setPending(true)
    setResult(null)

    try {
      const response = await updatePatientAction(formData)
      setResult(response)
    } catch {
      setResult({
        error:
          'Unable to confirm the update. Reload patient details before retrying.',
        conflict: true,
      })
    } finally {
      submittingRef.current = false
      setPending(false)
    }
  }

  const formDisabled =
    pending || Boolean(result?.success || result?.conflict)

  return (
    <form onSubmit={handleSubmit} className="space-y-6">

      <input
        type="hidden"
        name="patient_id"
        value={patient.id}
      />

      <input
        type="hidden"
        name="expected_updated_at"
        value={patient.updated_at}
      />

      {result?.error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />

            <div>
              <p className="font-medium text-red-800">
                Unable to save changes
              </p>

              <p className="mt-1 text-sm text-red-700">
                {result.error}
              </p>

              {result.conflict && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="premium-button-outline mt-3 inline-flex items-center gap-2"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reload latest information
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {result?.success && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />

            <div>
              <p className="font-semibold text-emerald-800">
                Patient updated successfully
              </p>

              <p className="mt-1 text-sm text-emerald-700">
                Changes saved for MRN: {patient.mrn}
              </p>

              <Link
                href={detailsPath}
                className="premium-button mt-4 inline-flex items-center gap-2"
              >
                View patient details
              </Link>
            </div>
          </div>
        </div>
      )}

      <fieldset
        disabled={formDisabled}
        className="min-w-0 space-y-6 disabled:opacity-70"
      >

        {/* Personal information */}

        <section className="premium-card p-6">
          <div className="mb-6 flex items-center gap-3">
            <div className="premium-icon">
              <UserRound className="h-5 w-5" />
            </div>

            <h2 className="text-lg font-semibold text-slate-900">
              Personal Information
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2">

            <div>
              <label className={labelClass}>
                Medical Record Number
              </label>

              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <LockKeyhole className="h-4 w-4 text-slate-400" />

                <span className="text-sm font-medium text-slate-600">
                  {patient.mrn}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="full_name" className={labelClass}>
                Full Name *
              </label>

              <input
                id="full_name"
                name="full_name"
                className={inputClass}
                defaultValue={patient.full_name}
                required
                minLength={2}
                maxLength={100}
              />
            </div>

            <div>
              <label htmlFor="date_of_birth" className={labelClass}>
                Date of Birth *
              </label>

              <input
                id="date_of_birth"
                name="date_of_birth"
                type="date"
                className={inputClass}
                defaultValue={patient.date_of_birth}
                required
              />
            </div>

            <div>
              <label htmlFor="gender" className={labelClass}>
                Gender *
              </label>

              <select
                id="gender"
                name="gender"
                className={inputClass}
                defaultValue={patient.gender}
                required
              >
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="blood_group" className={labelClass}>
                Blood Group
              </label>

              <select
                id="blood_group"
                name="blood_group"
                className={inputClass}
                defaultValue={patient.blood_group ?? ''}
              >
                <option value="">Unknown</option>

                {BLOOD_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
            </div>

          </div>
        </section>

        {/* Contact information */}

        <section className="premium-card p-6">
          <div className="mb-6 flex items-center gap-3">
            <div className="premium-icon">
              <Phone className="h-5 w-5" />
            </div>

            <h2 className="text-lg font-semibold text-slate-900">
              Contact Information
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2">

            <div>
              <label htmlFor="phone" className={labelClass}>
                Phone Number *
              </label>

              <input
                id="phone"
                name="phone"
                type="tel"
                className={inputClass}
                defaultValue={patient.phone}
                required
                maxLength={16}
              />
            </div>

            <div>
              <label htmlFor="email" className={labelClass}>
                Email Address
              </label>

              <input
                id="email"
                name="email"
                type="email"
                className={inputClass}
                defaultValue={patient.email ?? ''}
                maxLength={254}
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="address" className={labelClass}>
                Address
              </label>

              <textarea
                id="address"
                name="address"
                className={inputClass}
                defaultValue={patient.address ?? ''}
                rows={3}
                maxLength={1000}
              />
            </div>

          </div>
        </section>

        {/* Emergency contact */}

        <section className="premium-card p-6">
          <div className="mb-6 flex items-center gap-3">
            <div className="premium-icon">
              <ContactRound className="h-5 w-5" />
            </div>

            <h2 className="text-lg font-semibold text-slate-900">
              Emergency Contact
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2">

            <div>
              <label
                htmlFor="emergency_contact_name"
                className={labelClass}
              >
                Contact Name
              </label>

              <input
                id="emergency_contact_name"
                name="emergency_contact_name"
                className={inputClass}
                defaultValue={
                  patient.emergency_contact_name ?? ''
                }
                maxLength={100}
              />
            </div>

            <div>
              <label
                htmlFor="emergency_contact_phone"
                className={labelClass}
              >
                Contact Phone
              </label>

              <input
                id="emergency_contact_phone"
                name="emergency_contact_phone"
                type="tel"
                className={inputClass}
                defaultValue={
                  patient.emergency_contact_phone ?? ''
                }
                maxLength={16}
              />
            </div>

          </div>
        </section>

        {/* Medical information */}

        <section className="premium-card p-6">
          <div className="mb-6 flex items-center gap-3">
            <div className="premium-icon">
              <HeartPulse className="h-5 w-5" />
            </div>

            <h2 className="text-lg font-semibold text-slate-900">
              Medical Information
            </h2>
          </div>

          <label htmlFor="allergies" className={labelClass}>
            Known Allergies
          </label>

          <textarea
            id="allergies"
            name="allergies"
            className={inputClass}
            defaultValue={patient.allergies ?? ''}
            rows={4}
            maxLength={2000}
            placeholder="Enter known allergies, if available"
          />

          <p className="mt-2 text-xs text-slate-500">
            Leave blank if allergy information is unknown.
          </p>
        </section>

      </fieldset>

      {/* Improved form action buttons */}

      {!result?.success && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">

          <Link
            href={detailsPath}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition-colors duration-200 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 sm:w-auto"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={formDisabled}
            aria-busy={pending}
            className="inline-flex min-h-12 w-full min-w-[180px] items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:bg-teal-800 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-teal-700 disabled:hover:shadow-sm disabled:active:scale-100 sm:w-auto"
          >
            {pending ? (
              <>
                <Loader2 className="h-5 w-5 shrink-0 animate-spin" />
                Saving Changes...
              </>
            ) : (
              <>
                <Save className="h-5 w-5 shrink-0" />
                Save Changes
              </>
            )}
          </button>

        </div>
      )}

    </form>
  )
}
