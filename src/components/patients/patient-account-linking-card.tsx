'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  MailCheck,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlink,
  UserCheck,
} from 'lucide-react'

import type {
  EligiblePatientAccountLookup,
  PatientAccountLinkInfo,
} from '@/types/database'
import {
  linkPatientAccountAction,
  lookupEligiblePatientAccountAction,
  unlinkPatientAccountAction,
} from '@/lib/patient-portal/actions'
import { formatPortalISTDateTime } from '@/lib/patient-portal/utils'

type PatientAccountLinkingCardProps = {
  patientId: string
  patientName: string
  patientMrn: string
  linkInfo: PatientAccountLinkInfo | null
  canUnlink: boolean
}

export function PatientAccountLinkingCard({
  patientId,
  patientName,
  patientMrn,
  linkInfo,
  canUnlink,
}: PatientAccountLinkingCardProps) {
  const router = useRouter()

  const [emailInput, setEmailInput] = useState('')
  const [lookupResult, setLookupResult] =
    useState<EligiblePatientAccountLookup | null>(null)
  const [lookupNotFound, setLookupNotFound] = useState(false)
  const [identityVerified, setIdentityVerified] = useState(false)

  const [showUnlinkPanel, setShowUnlinkPanel] = useState(false)
  const [unlinkReason, setUnlinkReason] = useState('')

  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const [isLookingUp, startLookupTransition] = useTransition()
  const [isLinking, startLinkTransition] = useTransition()
  const [isUnlinking, startUnlinkTransition] = useTransition()

  function handleLookup(e: React.FormEvent) {
    e.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    setLookupResult(null)
    setLookupNotFound(false)
    setIdentityVerified(false)

    startLookupTransition(async () => {
      const res = await lookupEligiblePatientAccountAction(emailInput)
      if (res.error) {
        setErrorMessage(res.error)
        return
      }
      if (res.notFound) {
        setLookupNotFound(true)
        return
      }
      if (res.account) {
        setLookupResult(res.account)
      }
    })
  }

  function handleLinkAccount(e: React.FormEvent) {
    e.preventDefault()
    if (!lookupResult || !lookupResult.is_eligible) return

    setErrorMessage('')
    setSuccessMessage('')

    const formData = new FormData()
    formData.set('patient_id', patientId)
    formData.set('account_email', lookupResult.email)
    formData.set('identity_verified', identityVerified ? 'true' : 'false')

    startLinkTransition(async () => {
      const res = await linkPatientAccountAction(formData)
      if (res.error) {
        setErrorMessage(res.error)
        return
      }
      setSuccessMessage(
        `Verified portal account (${res.linked?.linked_email}) is now linked to ${patientName} (${patientMrn}).`
      )
      setLookupResult(null)
      setLookupNotFound(false)
      setEmailInput('')
      setIdentityVerified(false)
      router.refresh()
    })
  }

  function handleUnlinkAccount(e: React.FormEvent) {
    e.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')

    const formData = new FormData()
    formData.set('patient_id', patientId)
    formData.set('reason', unlinkReason)

    startUnlinkTransition(async () => {
      const res = await unlinkPatientAccountAction(formData)
      if (res.error) {
        setErrorMessage(res.error)
        return
      }
      setSuccessMessage(
        `Portal account unlinked from ${patientName} (${patientMrn}). Action recorded in audit logs.`
      )
      setShowUnlinkPanel(false)
      setUnlinkReason('')
      router.refresh()
    })
  }

  const isLinked = Boolean(linkInfo?.is_linked && linkInfo.linked_user_id)

  return (
    <section className="premium-card p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`premium-icon ${
              isLinked
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#0F172A]">
              Patient Portal Account Linking
            </h2>
            <p className="text-xs text-muted-foreground">
              Connect this hospital medical record ({patientMrn}) to a verified
              PATIENT portal account after in-person identity verification.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            isLinked
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {isLinked ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Portal Linked
            </>
          ) : (
            <>
              <ShieldAlert className="h-3.5 w-3.5" />
              Not Linked
            </>
          )}
        </span>
      </div>

      {/* Feedback alerts */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* State 1: Already Linked */}
      {isLinked && linkInfo && (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">
                  Portal Account Name
                </p>
                <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                  {linkInfo.account_full_name || 'Unknown'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Verified Email Address
                </p>
                <p className="mt-1 break-all font-mono text-xs font-medium text-[#0F172A]">
                  {linkInfo.account_email || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Account Status</p>
                <p className="mt-1 text-xs font-semibold text-emerald-800">
                  {linkInfo.account_is_active ? 'Active' : 'Inactive'} ·{' '}
                  {linkInfo.email_verified_at
                    ? `Verified ${formatPortalISTDateTime(linkInfo.email_verified_at)} IST`
                    : 'Verification pending'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700" />
              Direct account reassignment is restricted to prevent unauthorized
              medical record exposure.
            </span>

            {canUnlink && !showUnlinkPanel && (
              <button
                type="button"
                onClick={() => {
                  setErrorMessage('')
                  setSuccessMessage('')
                  setShowUnlinkPanel(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                Admin Unlink Account
              </button>
            )}
          </div>

          {canUnlink && showUnlinkPanel && (
            <form
              onSubmit={handleUnlinkAccount}
              className="space-y-3 rounded-xl border border-red-200 bg-red-50/50 p-4"
            >
              <p className="text-xs font-semibold text-red-900">
                Administrator Unlink Confirmation (Audited)
              </p>
              <p className="text-xs text-red-800">
                Unlinking immediately revokes this portal user&apos;s access to{' '}
                <strong>{patientName}</strong> ({patientMrn}). Provide an audit
                reason below.
              </p>
              <div>
                <label
                  htmlFor="unlink-reason"
                  className="block text-xs font-medium text-red-900"
                >
                  Audit Reason *
                </label>
                <textarea
                  id="unlink-reason"
                  required
                  minLength={5}
                  maxLength={300}
                  rows={2}
                  value={unlinkReason}
                  onChange={(e) => setUnlinkReason(e.target.value)}
                  placeholder="e.g., Linked to wrong email address during front-desk verification"
                  className="premium-input mt-1 w-full bg-white text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={isUnlinking || unlinkReason.trim().length < 5}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                >
                  {isUnlinking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Unlink className="h-3.5 w-3.5" />
                  )}
                  Confirm Unlink
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowUnlinkPanel(false)
                    setUnlinkReason('')
                  }}
                  className="premium-button-outline px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* State 2: Not Linked */}
      {!isLinked && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-700">
            Accounts are <strong>never</strong> auto-linked by name, phone,
            email, or MRN. Verify the patient&apos;s identity at reception, look
            up their registered portal email below, and confirm the link.
          </div>

          {/* Step 1: Exact Email Lookup */}
          <form
            onSubmit={handleLookup}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="email"
                required
                maxLength={254}
                aria-label="Registered patient portal email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="Enter patient's registered portal email (e.g., patient@example.com)"
                className="premium-input w-full py-2.5 pl-10 pr-4 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={isLookingUp || !emailInput.trim()}
              className="premium-button-outline inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              {isLookingUp ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MailCheck className="h-4 w-4" />
              )}
              Verify Account
            </button>
          </form>

          {/* Lookup: Not Found */}
          {lookupNotFound && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <p className="font-semibold">No portal account found</p>
              <p className="mt-1 text-amber-800">
                Ask the patient to sign up at MED ASSIST and complete email
                verification first, then re-check their exact email address.
              </p>
            </div>
          )}

          {/* Lookup: Account Preview & Confirmation */}
          {lookupResult && (
            <div
              className={`space-y-4 rounded-xl border p-4 ${
                lookupResult.is_eligible
                  ? 'border-teal-200 bg-teal-50/50'
                  : 'border-red-200 bg-red-50/60'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <UserCheck
                    className={`h-5 w-5 ${
                      lookupResult.is_eligible
                        ? 'text-teal-700'
                        : 'text-red-600'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {lookupResult.full_name}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {lookupResult.email}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-slate-700">
                    Role: {lookupResult.role}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 ${
                      lookupResult.is_email_verified
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {lookupResult.is_email_verified
                      ? 'Email Verified'
                      : 'Email Unverified'}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 ${
                      lookupResult.is_active
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    {lookupResult.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              {!lookupResult.is_eligible ? (
                <p className="text-xs font-medium text-red-800">
                  {lookupResult.ineligibility_reason ||
                    'This account is not eligible to be linked to a patient record.'}
                </p>
              ) : (
                <form onSubmit={handleLinkAccount} className="space-y-3">
                  <label className="flex items-start gap-2.5 rounded-lg border border-teal-200 bg-white p-3 text-xs text-[#0F172A]">
                    <input
                      type="checkbox"
                      checked={identityVerified}
                      onChange={(e) => setIdentityVerified(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span>
                      I have verified this patient&apos;s identity in person and
                      confirm that verified portal account{' '}
                      <strong className="font-mono">
                        {lookupResult.email}
                      </strong>{' '}
                      belongs to <strong>{patientName}</strong> ({patientMrn}).
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={isLinking || !identityVerified}
                      className="premium-button inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-50"
                    >
                      {isLinking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      Confirm &amp; Link Portal Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLookupResult(null)
                        setIdentityVerified(false)
                      }}
                      className="premium-button-outline px-3.5 py-2 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
