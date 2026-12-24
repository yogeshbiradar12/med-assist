
'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { loginAction } from '@/lib/auth/actions'
import {
  Heart,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Shield,
} from 'lucide-react'

type LoginState = Awaited<ReturnType<typeof loginAction>>

const initialState: LoginState = {}

const inputClass =
  'w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] disabled:opacity-60'

export default function LoginPage() {
  const [state, formAction, isPending] =
    useActionState<LoginState, FormData>(
      async (_prev, formData) => {
        const result = await loginAction(formData)
        return result ?? initialState
      },
      initialState
    )

  return (
    <div className="w-full max-w-md">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-[#0F766E]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to homepage
      </Link>

      <div className="mb-8 text-center">
        <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-xl bg-[#0F766E]/10">
          <Heart className="h-7 w-7 text-[#0F766E]" />
        </div>

        <h1 className="text-2xl font-bold text-[#0F172A]">
          Welcome back
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          Sign in to your MED ASSIST account
        </p>
      </div>

      <div className="rounded-xl border border-border bg-white p-8 shadow-sm">
        {state.error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <p className="text-sm text-red-700">
              {state.error}
            </p>
          </div>
        )}

        <form action={formAction} className="space-y-5">
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-sm font-medium text-[#0F172A]"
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
              className={inputClass}
              placeholder="Enter your email"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="password"
                className="text-sm font-medium text-[#0F172A]"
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
              className={inputClass}
              placeholder="Enter your password"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            aria-busy={isPending}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]/90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
         Don&apos;t have an account?{' '}
          <Link
            href="/auth/register"
            className="font-medium text-[#0F766E] hover:underline"
          >
            Register
          </Link>
        </p>

        <div className="mt-6 border-t border-border pt-5 text-center">
          <Link
            href="/auth/staff-register"
            className="text-sm font-medium text-[#0F766E] hover:underline"
          >
            Register with staff invitation
          </Link>
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Shield className="h-4 w-4 text-[#0F766E]" />
          <span>Protected account access</span>
        </div>
      </div>
    </div>
  )
}
