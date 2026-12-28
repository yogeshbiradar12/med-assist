'use client'

import { useState } from 'react'
import { Check, Copy, KeyRound, Loader2 } from 'lucide-react'

export function PatientLiveOtpButton({ requestId }: { requestId: string }) {
  const [loading, setLoading] = useState(false)
  const [otp, setOtp] = useState<string | null>(null)
  const [expiresAt, setExpiresAt] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRequestOtp() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/patient/emf-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_id: requestId }),
      })
      const json = (await res.json()) as {
        otp_code?: string
        expires_at?: string
        error?: string
      }
      if (!res.ok || !json.otp_code) {
        setError(json.error ?? 'Unable to generate pickup OTP.')
        return
      }
      setOtp(json.otp_code)
      setExpiresAt(json.expires_at ?? null)
    } catch {
      setError('Network error while generating pickup OTP.')
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy() {
    if (!otp) return
    try {
      await navigator.clipboard.writeText(otp)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
      {otp ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-teal-900">
              One-Time Pickup OTP (valid 15 min · share only at store counter)
            </p>
            <p className="mt-0.5 font-mono text-2xl font-bold tracking-[0.25em] text-[#0F766E]">
              {otp}
            </p>
            {expiresAt && (
              <p className="mt-0.5 text-[11px] text-teal-800">
                Expires: {new Date(expiresAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-teal-50"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy OTP'}
            </button>
            <button
              type="button"
              onClick={handleRequestOtp}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D655E] disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              Reissue
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-teal-900">
            Order is ready for pickup. Generate your secure 6-digit collection OTP when at the store.
          </p>
          <button
            type="button"
            onClick={handleRequestOtp}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0D655E] disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            Generate Pickup OTP
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-xs font-medium text-[#DC2626]">{error}</p>}
    </div>
  )
}
