
'use client'

import { useState, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import {
  registerAction,
  verifyEmailOtpAction,
  resendEmailOtpAction,
} from '@/lib/auth/actions'
import {
  Stethoscope,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Shield,
  MailCheck,
  RefreshCw,
} from 'lucide-react'

const inputClass =
  'w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow disabled:opacity-60'

const labelClass =
  'block text-sm font-medium text-[#0F172A] mb-1.5'

const buttonClass =
  'w-full flex items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0F766E]/90 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed transition-colors'

export default function StaffRegisterPage() {
  const [step, setStep] = useState<'register' | 'verify'>(
    'register'
  )

  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const [pending, setPending] = useState(false)
  const [resending, setResending] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  const busyRef = useRef(false)

  useEffect(() => {
    if (cooldown <= 0) return

    const timer = window.setTimeout(() => {
      setCooldown((current) => Math.max(0, current - 1))
    }, 1000)

    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function handleRegister(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (busyRef.current) return

    const formData = new FormData(event.currentTarget)

    const submittedEmail = String(
      formData.get('email') ?? ''
    ).trim().toLowerCase()

    formData.set('email', submittedEmail)

    busyRef.current = true
    setPending(true)
    setError('')
    setMessage('')

    try {
      const result = await registerAction(formData)

      if (result.error) {
        setError(result.error)
        return
      }

      if (result.success) {
        setEmail(submittedEmail)
        setOtp('')
        setCooldown(60)
        setStep('verify')
      }
    } catch {
      setError(
        'Unable to complete registration. Please try again.'
      )
    } finally {
      busyRef.current = false
      setPending(false)
    }
  }

  async function handleVerify(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (busyRef.current) return

    setError('')
    setMessage('')

    if (!/^\d{8}$/.test(otp)) {
      setError('Please enter a valid eight-digit code.')
      return
    }

    const formData = new FormData()

    formData.set('email', email)
    formData.set('otp', otp)

    busyRef.current = true
    setPending(true)

    try {
      const result = await verifyEmailOtpAction(formData)

      if (result?.error) {
        setError(result.error)
      }
    } catch {
      setError(
        'Unable to complete verification. If your email is already verified, please sign in.'
      )
    } finally {
      busyRef.current = false
      setPending(false)
    }
  }

  async function handleResend() {
    if (busyRef.current || cooldown > 0) return

    busyRef.current = true
    setResending(true)
    setError('')
    setMessage('')

    const formData = new FormData()
    formData.set('email', email)

    try {
      const result = await resendEmailOtpAction(formData)

      if (result.error) {
        setError(result.error)
        return
      }

      if (result.success) {
        setOtp('')
        setCooldown(60)

        setMessage(
          'If your account is awaiting verification, a new code will be sent to your email.'
        )
      }
    } catch {
      setError(
        'Unable to resend the code. Please try again.'
      )
    } finally {
      busyRef.current = false
      setResending(false)
    }
  }

  function handleChangeEmail() {
    if (busyRef.current) return

    setStep('register')
    setOtp('')
    setError('')
    setMessage('')
  }

  const isBusy = pending || resending

  // ─── Email OTP Verification Screen ───

  if (step === 'verify') {
    return (
      <div className="w-full max-w-md">

        <div className="rounded-xl border border-border bg-white p-8 shadow-sm">

          <div className="text-center mb-6">

            <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0F766E]/10 mb-4">
              <MailCheck
                className="h-8 w-8 text-[#0F766E]"
                strokeWidth={2}
              />
            </div>

            <h1 className="text-2xl font-bold text-[#0F172A]">
              Verify Your Email
            </h1>

            <p className="mt-2 text-sm text-muted-foreground">
              If your account is eligible, an eight-digit
              verification code will be sent to:
            </p>

            <p className="mt-2 break-all text-sm font-semibold text-[#0F766E]">
              {email}
            </p>

          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />

              <p className="text-sm text-red-700">
                {error}
              </p>
            </div>
          )}

          {message && (
            <div
              role="status"
              className="mb-5 flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 p-4"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-green-600" />

              <p className="text-sm text-green-700">
                {message}
              </p>
            </div>
          )}

          <form
            onSubmit={handleVerify}
            className="space-y-5"
          >

            <div>
              <label
                htmlFor="otp"
                className={labelClass}
              >
                Verification code
              </label>

              <input
                id="otp"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{8}"
                maxLength={8}
                required
                disabled={isBusy}
                value={otp}
                onChange={(event) =>
                  setOtp(
                    event.target.value
                      .replace(/\D/g, '')
                      .slice(0, 8)
                  )
                }
                placeholder="00000000"
                className={`${inputClass} h-16 text-center text-3xl font-bold tracking-[0.4em]`}
              />

              <p className="mt-2 text-xs text-muted-foreground text-center">
                Enter the eight-digit code from your email.
              </p>
            </div>

            <button
              type="submit"
              disabled={isBusy || otp.length !== 8}
              aria-busy={pending}
              className={buttonClass}
            >
              {pending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <Shield className="h-4 w-4" />
                  Verify Email
                </>
              )}
            </button>

          </form>

          <div className="mt-6 text-center">

            <p className="text-sm text-muted-foreground">
              Didn&apos;t receive the code?
            </p>

            <button
              type="button"
              onClick={handleResend}
              disabled={isBusy || cooldown > 0}
              className="mt-2 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#0F766E] hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {resending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : cooldown > 0 ? (
                `Resend OTP in ${cooldown}s`
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Resend OTP
                </>
              )}
            </button>

            <p className="mt-3 text-xs text-muted-foreground">
              Check your spam folder if the email has
              not arrived.
            </p>

          </div>

          <div className="mt-6 flex items-start gap-2 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/5 p-3">

            <Shield className="h-4 w-4 shrink-0 mt-0.5 text-[#0F766E]" />

            <p className="text-xs text-[#0F766E]">
              Email verification is required only once
              during registration. After activating your
              staff invitation, use your email and
              password to sign in.
            </p>

          </div>

          <div className="mt-6 border-t border-border pt-5 space-y-3 text-center">

            <button
              type="button"
              onClick={handleChangeEmail}
              disabled={isBusy}
              className="inline-flex items-center justify-center gap-2 text-sm font-medium text-muted-foreground hover:text-[#0F766E] disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Change email address
            </button>

            <p className="text-sm text-muted-foreground">
              Already verified your email?{' '}
              <Link
                href="/auth/login"
                className="font-medium text-[#0F766E] hover:underline"
              >
                Sign In
              </Link>
            </p>

          </div>

        </div>

      </div>
    )
  }

  // ─── Staff Registration Screen ───

  return (
    <div className="w-full max-w-md">

      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-[#0F766E] transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to homepage
      </Link>

      <div className="text-center mb-8">

        <div className="inline-flex h-14 w-14 items-center justify-center rounded-xl bg-[#0F766E]/10 mb-4">
          <Stethoscope
            className="h-7 w-7 text-[#0F766E]"
            strokeWidth={2.5}
          />
        </div>

        <h1 className="text-2xl font-bold text-[#0F172A]">
          Create Staff Account
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          Register using your invited email address
        </p>

      </div>

      <div className="rounded-xl border border-border bg-white p-8 shadow-sm">

        <div className="mb-5 flex items-start gap-2 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 px-4 py-3">

          <Shield className="h-4 w-4 shrink-0 mt-0.5 text-[#0F766E]" />

          <p className="text-xs font-medium text-[#0F766E]">
            Register using your invited email address.
            Verify your email with a one-time code and
            redeem your invitation to activate staff
            permissions.
          </p>

        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />

            <p className="text-sm text-red-700">
              {error}
            </p>
          </div>
        )}

        <form
          onSubmit={handleRegister}
          className="space-y-4"
        >

          <div>
            <label
              htmlFor="full_name"
              className={labelClass}
            >
              Full name
            </label>

            <input
              id="full_name"
              name="full_name"
              type="text"
              autoComplete="name"
              required
              minLength={2}
              maxLength={100}
              disabled={pending}
              className={inputClass}
              placeholder="Enter your full name"
            />
          </div>

          <div>
            <label
              htmlFor="email"
              className={labelClass}
            >
              Email address
            </label>

            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              defaultValue={email}
              disabled={pending}
              className={inputClass}
              placeholder="Enter your invited email"
            />
          </div>

          <div>
            <label
              htmlFor="phone"
              className={labelClass}
            >
              Phone{' '}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>

            <input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              disabled={pending}
              className={inputClass}
              placeholder="+919876543210"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className={labelClass}
            >
              Password
            </label>

            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              disabled={pending}
              className={inputClass}
              placeholder="Minimum 8 characters"
            />

            <p className="mt-1.5 text-xs text-muted-foreground">
              Use a strong, unique password.
            </p>
          </div>

          <button
            type="submit"
            disabled={pending}
            aria-busy={pending}
            className={`${buttonClass} mt-2`}
          >
            {pending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating account...
              </>
            ) : (
              <>
                <MailCheck className="h-4 w-4" />
                Create Account &amp; Send OTP
              </>
            )}
          </button>

        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{' '}

          <Link
            href="/auth/login"
            className="font-medium text-[#0F766E] hover:underline"
          >
            Sign In
          </Link>
        </p>

        <div className="mt-6 border-t border-border pt-5 text-center">

          <p className="text-xs text-muted-foreground">
            Staff permissions are activated only after
            email verification and successful invitation
            redemption.
          </p>

        </div>

      </div>

    </div>
  )
}
