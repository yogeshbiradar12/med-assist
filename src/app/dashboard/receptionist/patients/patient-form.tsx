'use client'

import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import {
  User,
  UserPlus,
  Phone,
  HeartPulse,
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
} from 'lucide-react'

import {
  registerPatientAction,
  type PatientRegistrationResult,
} from '@/lib/patients/actions'

const inputClass =
  'premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none'

const labelClass =
  'mb-1.5 block text-sm font-medium'

const bloodGroups = [
  'A+', 'A-', 'B+', 'B-',
  'AB+', 'AB-', 'O+', 'O-',
]

export default function PatientForm() {
  const formRef = useRef<HTMLFormElement>(null)
  const submittingRef = useRef(false)

  const [pending, setPending] = useState(false)

  const [result, setResult] =
    useState<PatientRegistrationResult | null>(null)

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (submittingRef.current || result?.success) {
      return
    }

    const formData = new FormData(event.currentTarget)

    submittingRef.current = true
    setPending(true)
    setResult(null)

    try {
      const response =
        await registerPatientAction(formData)

      setResult(response)

      if (response.success) {
        formRef.current?.reset()
      }
    } catch {
      setResult({
        error:
          'Registration could not be confirmed. Check the patient records before retrying.',
      })
    } finally {
      submittingRef.current = false
      setPending(false)
    }
  }

  function clearForm() {
    if (submittingRef.current) return

    formRef.current?.reset()
    setResult(null)
  }

  return (
    <div className="space-y-5">

      {/* Registration success */}

      {result?.success && result.patient && (
        <div
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 p-5"
        >
          <div className="flex items-start gap-3">

            <CheckCircle2 className="h-6 w-6 shrink-0 text-green-700" />

            <div>
              <h2 className="font-semibold text-green-900">
                Patient registered successfully
              </h2>

              <p className="mt-2 text-sm text-green-800">
                Medical Record Number
              </p>

              <p className="mt-1 font-mono text-xl font-bold text-green-900">
                {result.patient.patient_mrn}
              </p>

              <button
                type="button"
                onClick={clearForm}
                className="premium-button mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm"
              >
                <UserPlus className="h-4 w-4" />
                Register another patient
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Registration errors */}

      {result?.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p className="text-sm">{result.error}</p>
        </div>
      )}

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        autoComplete="off"
        aria-busy={pending}
        className="space-y-5"
      >

        <fieldset
          disabled={pending || result?.success === true}
          className="min-w-0 space-y-5 disabled:opacity-70"
        >

          {/* Personal information */}

          <section className="premium-card p-5 sm:p-6">

            <div className="mb-5 flex items-center gap-3">

              <div className="premium-icon bg-teal-50 text-teal-700">
                <User className="h-5 w-5" />
              </div>

              <h2 className="font-semibold">
                Personal Information
              </h2>

            </div>

            <div className="grid gap-4 sm:grid-cols-2">

              <div>
                <label
                  htmlFor="full_name"
                  className={labelClass}
                >
                  Full Name *
                </label>

                <input
                  id="full_name"
                  name="full_name"
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="Enter patient full name"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="date_of_birth"
                  className={labelClass}
                >
                  Date of Birth *
                </label>

                <input
                  id="date_of_birth"
                  name="date_of_birth"
                  type="date"
                  required
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="gender"
                  className={labelClass}
                >
                  Gender *
                </label>

                <select
                  id="gender"
                  name="gender"
                  defaultValue=""
                  required
                  className={inputClass}
                >
                  <option value="" disabled>
                    Select gender
                  </option>

                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="blood_group"
                  className={labelClass}
                >
                  Blood Group
                </label>

                <select
                  id="blood_group"
                  name="blood_group"
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="">Unknown</option>

                  {bloodGroups.map(group => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </select>
              </div>

            </div>
          </section>

          {/* Contact information */}

          <section className="premium-card p-5 sm:p-6">

            <div className="mb-5 flex items-center gap-3">

              <div className="premium-icon bg-sky-50 text-sky-700">
                <Phone className="h-5 w-5" />
              </div>

              <h2 className="font-semibold">
                Contact Information
              </h2>

            </div>

            <div className="grid gap-4 sm:grid-cols-2">

              <div>
                <label
                  htmlFor="phone"
                  className={labelClass}
                >
                  Phone Number *
                </label>

                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  required
                  maxLength={16}
                  placeholder="Enter phone number"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="email"
                  className={labelClass}
                >
                  Email Address
                </label>

                <input
                  id="email"
                  name="email"
                  type="email"
                  maxLength={254}
                  placeholder="Enter email address"
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">

                <label
                  htmlFor="address"
                  className={labelClass}
                >
                  Address
                </label>

                <textarea
                  id="address"
                  name="address"
                  rows={3}
                  maxLength={1000}
                  placeholder="Enter residential address"
                  className={inputClass}
                />

              </div>

            </div>
          </section>

          {/* Emergency contact */}

          <section className="premium-card p-5 sm:p-6">

            <div className="mb-5 flex items-center gap-3">

              <div className="premium-icon bg-orange-50 text-orange-700">
                <HeartPulse className="h-5 w-5" />
              </div>

              <h2 className="font-semibold">
                Emergency Contact
              </h2>

            </div>

            <div className="grid gap-4 sm:grid-cols-2">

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
                  maxLength={100}
                  placeholder="Enter contact name"
                  className={inputClass}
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
                  maxLength={16}
                  placeholder="Enter contact number"
                  className={inputClass}
                />
              </div>

            </div>
          </section>

          {/* Medical information */}

          <section className="premium-card p-5 sm:p-6">

            <div className="mb-5 flex items-center gap-3">

              <div className="premium-icon bg-purple-50 text-purple-700">
                <ClipboardList className="h-5 w-5" />
              </div>

              <h2 className="font-semibold">
                Medical Information
              </h2>

            </div>

            <label
              htmlFor="allergies"
              className={labelClass}
            >
              Known Allergies
            </label>

            <textarea
              id="allergies"
              name="allergies"
              rows={4}
              maxLength={2000}
              placeholder="Record reported allergies, if known"
              className={inputClass}
            />

            <p className="mt-2 text-xs text-muted-foreground">
              Leave blank if allergy information is unknown.
            </p>

          </section>

          {/* Form controls */}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">

            <p className="text-xs text-muted-foreground">
              Fields marked with * are required.
            </p>

            <div className="flex flex-wrap gap-3">

              <button
                type="button"
                onClick={clearForm}
                disabled={pending}
                className="premium-button-outline inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm"
              >
                <RotateCcw className="h-4 w-4" />
                Clear Form
              </button>

              <button
                type="submit"
                disabled={pending || result?.success === true}
                className="premium-button inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm"
              >
                {pending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Registering...
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    Register Patient
                  </>
                )}
              </button>

            </div>

          </div>

        </fieldset>

      </form>

    </div>
  )
}