
'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { loginAction } from '@/lib/auth/actions'
import { Heart, Loader2, AlertCircle } from 'lucide-react'

type LoginState = Awaited<ReturnType<typeof loginAction>>

const initialState: LoginState = {}

export default function LoginPage() {
  const [state, formAction, isPending] = useActionState<LoginState, FormData>(
    async (_prev, formData) => {
      const result = await loginAction(formData)
      return result ?? initialState
    },
    initialState
  )

  return (
    <div className="w-full max-w-md">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#0F766E] mb-4">
          <Heart className="h-6 w-6 text-white" strokeWidth={2.5} />
        </div>

        <h1 className="text-2xl font-bold text-[#0F172A]">
          Welcome back
        </h1>

        <p className="mt-1 text-sm text-muted-foreground">
          Sign in to MED ASSIST
        </p>
      </div>

      <div className="rounded-xl border border-border bg-white p-8 shadow-sm">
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

        <form action={formAction} className="space-y-5">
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
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow"
              placeholder="you@hospital.com"
            />
          </div>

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
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow"
              placeholder="••••••••"
            />
          </div>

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
            ) : (
              'Sign in'
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          New patient?{' '}
          <Link
            href="/auth/register"
            className="text-[#0F766E] font-medium hover:underline"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  )
}
