

'use client'

import { Suspense, useActionState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { loginAction } from '@/lib/auth/actions'
import { ROLE_META } from '@/lib/rbac/config'
import type { UserRole } from '@/types/database'
import {
  Heart,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Shield,
  Stethoscope,
  Activity,
  ClipboardList,
  Pill,
  FlaskConical,
  CreditCard,
} from 'lucide-react'

// ─── Portal Configuration ──────────────────────

const PORTALS = {
  admin: {
    role: 'ADMIN',
    icon: Shield,
  },
  doctor: {
    role: 'DOCTOR',
    icon: Stethoscope,
  },
  nurse: {
    role: 'NURSE',
    icon: Activity,
  },
  receptionist: {
    role: 'RECEPTIONIST',
    icon: ClipboardList,
  },
  pharmacist: {
    role: 'PHARMACIST',
    icon: Pill,
  },
  lab: {
    role: 'LAB_STAFF',
    icon: FlaskConical,
  },
  billing: {
    role: 'BILLING_STAFF',
    icon: CreditCard,
  },
  patient: {
    role: 'PATIENT',
    icon: Heart,
  },
} as const

type PortalSlug = keyof typeof PORTALS

type LoginState = Awaited<
  ReturnType<typeof loginAction>
>

const initialState: LoginState = {}

// ─── Login Form ─────────────────────────────────

function LoginForm() {
  const searchParams = useSearchParams()
  const selectedSlug = searchParams.get('role')

  const validPortal =
    selectedSlug !== null &&
    Object.prototype.hasOwnProperty.call(
      PORTALS,
      selectedSlug
    )

  const portal = validPortal
    ? PORTALS[selectedSlug as PortalSlug]
    : null

  const selectedRole: UserRole | null =
    portal?.role ?? null

  const meta = selectedRole
    ? ROLE_META[selectedRole]
    : null

  const Icon = portal?.icon ?? Heart

  const [state, formAction, isPending] =
    useActionState<LoginState, FormData>(
      async (_prev, formData) => {
        const result = await loginAction(formData)
        return result ?? initialState
      },
      initialState
    )

  const invalidPortal =
    selectedSlug !== null && !validPortal

  const isPatient = selectedRole === 'PATIENT'

  // ─── Invalid Portal ─────────────────────────

  if (invalidPortal) {
    return (
      <div className="w-full max-w-md text-center">
        <div className="rounded-xl border border-border bg-white p-8 shadow-sm">
          <AlertCircle className="mx-auto mb-4 h-10 w-10 text-red-600" />

          <h1 className="text-xl font-bold text-[#0F172A]">
            Invalid portal
          </h1>

          <p className="mt-3 text-sm text-muted-foreground">
            Please select a valid role from the
            MED ASSIST homepage.
          </p>

          <Link
            href="/#roles"
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Choose Your Portal
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full max-w-md">

      {/* Back to homepage */}

      <Link
        href="/#roles"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-[#0F766E] transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to portals
      </Link>

      {/* Role-specific header */}

      <div className="text-center mb-8">
        <div
          className={`inline-flex items-center justify-center w-14 h-14 rounded-xl mb-4 ${
            meta?.bg ?? 'bg-[#0F766E]/10'
          }`}
        >
          <Icon
            className={`h-7 w-7 ${
              meta?.color ?? 'text-[#0F766E]'
            }`}
            strokeWidth={2}
          />
        </div>

        <h1 className="text-2xl font-bold text-[#0F172A]">
          {meta
            ? `${meta.label} Portal`
            : 'Welcome back'}
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          {meta
            ? `Sign in to your ${meta.label.toLowerCase()} workspace`
            : 'Sign in to MED ASSIST'}
        </p>

        {meta && (
          <p className="mt-1 text-xs text-muted-foreground">
            {meta.description}
          </p>
        )}
      </div>

      {/* Login card */}

      <div className="rounded-xl border border-border bg-white p-8 shadow-sm">

        {/* Error message */}

        {state?.error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-lg bg-red-50 border border-red-200 p-4"
          >
            <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />

            <p className="text-sm text-red-700">
              {state.error}
            </p>
          </div>
        )}

        <form
          action={formAction}
          className="space-y-5"
        >

          {/* Selected portal role */}

          {selectedRole && (
            <input
              type="hidden"
              name="expected_role"
              value={selectedRole}
            />
          )}

          {/* Email address */}

          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-[#0F172A] mb-1.5"
            >
              Email address
            </label>

            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={isPending}
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow disabled:opacity-60"
              placeholder={
                isPatient
                  ? 'Enter your email'
                  : 'you@hospital.com'
              }
            />
          </div>

          {/* Password */}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="password"
                className="block text-sm font-medium text-[#0F172A]"
              >
                Password
              </label>

              <Link
                href="/auth/forgot-password"
                className="text-xs text-[#0F766E] hover:underline"
              >
                Forgot password?
              </Link>
            </div>

            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              disabled={isPending}
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow disabled:opacity-60"
              placeholder="••••••••"
            />
          </div>

          {/* Role-specific sign-in button */}

          <button
            type="submit"
            disabled={isPending}
            aria-busy={isPending}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]/90 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in…
              </>
            ) : meta ? (
              `Sign in as ${meta.label}`
            ) : (
              'Sign in'
            )}
          </button>
        </form>

        {/* Patient registration */}

        {(!selectedRole || isPatient) && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            New patient?{' '}

            <Link
              href="/auth/register"
              className="text-[#0F766E] font-medium hover:underline"
            >
              Create an account
            </Link>
          </p>
        )}

       {/* Staff onboarding */}

{selectedRole &&
  !isPatient &&
  selectedRole !== 'ADMIN' && (
    <div className="mt-6 border-t border-border pt-5 text-center">
      <p className="text-sm font-medium text-[#0F172A]">
        New hospital employee?
      </p>

      <Link
        href="/auth/staff-register"
        className="mt-2 inline-block text-sm font-medium text-[#0F766E] hover:underline"
      >
        Register with invitation
      </Link>

      <div className="mt-3">
        <Link
          href="/auth/login"
          className="text-xs text-muted-foreground hover:underline"
        >
          Already registered? Sign in to activate
        </Link>
      </div>
    </div>
)}

{selectedRole === 'ADMIN' && (
  <div className="mt-6 border-t border-border pt-5 text-center">
    <p className="text-xs text-muted-foreground">
      Administrator accounts are securely provisioned.
      Public administrator registration is unavailable.
    </p>
  </div>
)}

        {/* Security notice */}

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Shield className="h-4 w-4 text-[#0F766E]" />

          <span>
            {selectedRole && !isPatient
              ? 'Authorized hospital personnel only'
              : 'Protected account access'}
          </span>
        </div>
      </div>
    </div>
  )
}

// ─── Loading Fallback ───────────────────────────

function LoginLoading() {
  return (
    <div className="flex w-full max-w-md flex-col items-center justify-center py-16">
      <Loader2 className="h-8 w-8 animate-spin text-[#0F766E]" />

      <p className="mt-4 text-sm text-muted-foreground">
        Loading your portal…
      </p>
    </div>
  )
}

// ─── Page Export ────────────────────────────────

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginLoading />}>
      <LoginForm />
    </Suspense>
  )
}
