'use client'

import { useState } from 'react'
import { Check, Copy, KeyRound, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'

type IssuedOtp = {
  otp_code: string
  expires_at: string
  max_attempts: number
  authorized_attendant_name: string | null
}

export function PatientRxCollectionOtpCard({
  prescriptionId,
  prescriptionStatus,
}: {
  prescriptionId: string
  prescriptionStatus: string
}) {
  const [loading, setLoading] = useState(false)
  const [attendantName, setAttendantName] = useState('')
  const [otp, setOtp] = useState<IssuedOtp | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (prescriptionStatus === 'CANCELLED') {
    return null
  }

  const isDispensed = prescriptionStatus === 'DISPENSED'

  async function handleGenerateOtp() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/patient/prescription-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prescription_id: prescriptionId,
          authorized_attendant_name: attendantName.trim() || null,
        }),
      })
      const payload = (await res.json()) as Partial<IssuedOtp> & {
        error?: string
      }
      if (!res.ok || !payload.otp_code) {
        setError(
          payload.error ??
            'Collection OTP is available once the pharmacy prepares or dispenses your prescription.'
        )
        return
      }
      setOtp({
        otp_code: payload.otp_code,
        expires_at: payload.expires_at ?? '',
        max_attempts: Number(payload.max_attempts ?? 5),
        authorized_attendant_name: payload.authorized_attendant_name ?? null,
      })
    } catch {
      setError('Unable to reach OTP service. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy() {
    if (!otp) return
    try {
      await navigator.clipboard.writeText(otp.otp_code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API unavailable in non-secure context
    }
  }

  return (
    <section className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F766E]/10 text-[#0F766E]">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Hospital Pharmacy Collection OTP
            </h2>
            <p className="text-xs text-muted-foreground">
              {isDispensed
                ? 'Generate this single-use 6-digit code to verify identity at the pharmacy counter (available once your invoice is generated; payment is completed after OTP verification).'
                : 'Collection OTP unlocks once the pharmacy completes dispensing and your hospital invoice is generated.'}
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          disabled={loading || !isDispensed}
          onClick={handleGenerateOtp}
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Generating...
            </>
          ) : otp ? (
            'Regenerate OTP'
          ) : (
            'Generate Collection OTP'
          )}
        </Button>
      </div>

      <div className="mt-3">
        <label
          htmlFor={`rx-attendant-${prescriptionId}`}
          className="mb-1 block text-[11px] font-medium text-slate-700"
        >
          Authorize an Attendant to Collect (Optional — leave blank if you are
          collecting personally)
        </label>
        <input
          id={`rx-attendant-${prescriptionId}`}
          type="text"
          maxLength={120}
          value={attendantName}
          onChange={(e) => setAttendantName(e.target.value)}
          placeholder="Full name of authorized attendant (e.g., family member)"
          className="premium-input w-full max-w-md border border-teal-200 bg-white px-3 py-1.5 text-xs outline-none"
        />
      </div>

      {error && (
        <p role="alert" className="mt-2.5 text-xs text-amber-800">
          {error}
        </p>
      )}

      {otp && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-200 bg-white px-4 py-3">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              Single-Use Counter Collection Code
            </p>
            <p className="font-mono text-2xl font-bold tracking-[0.25em] text-[#0F766E]">
              {otp.otp_code}
            </p>
            {otp.expires_at && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Expires{' '}
                {new Date(otp.expires_at).toLocaleTimeString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                IST · Max {otp.max_attempts} verification attempts
              </p>
            )}
            {otp.authorized_attendant_name && (
              <p className="mt-1 text-[11px] font-medium text-[#0F172A]">
                Authorized Attendant: {otp.authorized_attendant_name}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleCopy}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Code
              </>
            )}
          </Button>
        </div>
      )}
    </section>
  )
}
