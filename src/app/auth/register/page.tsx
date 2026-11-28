'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { registerAction } from '@/lib/auth/actions'
import { Heart, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'

const initialState = { error: undefined as string | undefined, success: false }

export default function RegisterPage() {
  const [state, formAction, isPending] = useActionState(
    async (_prev: typeof initialState, formData: FormData) => {
      const result = await registerAction(formData)
      return { error: result.error, success: result.success ?? false }
    },
    initialState
  )

  if (state?.success) {
    return (
      <div className="w-full max-w-md">
        <div className="rounded-xl border border-border bg-white p-8 shadow-sm text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-green-100 mb-4">
            <CheckCircle2 className="h-6 w-6 text-green-600" />
          </div>
          <h2 className="text-xl font-bold text-[#0F172A] mb-2">Check your email</h2>
          <p className="text-sm text-muted-foreground mb-6">
            We&apos;ve sent a confirmation link to your email address.
            Click it to activate your account and sign in.
          </p>
          <Link
            href="/auth/login"
            className="inline-flex items-center justify-center rounded-lg bg-[#0F766E] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]/90 transition-colors"
          >
            Go to Sign In
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full max-w-md">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#0F766E] mb-4">
          <Heart className="h-6 w-6 text-white" strokeWidth={2.5} />
        </div>
        <h1 className="text-2xl font-bold text-[#0F172A]">Create patient account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Register to access your personal health portal
        </p>
      </div>

      <div className="rounded-xl border border-border bg-white p-8 shadow-sm">
        <div className="mb-5 rounded-lg bg-[#0F766E]/10 border border-[#0F766E]/20 px-4 py-3">
          <p className="text-xs text-[#0F766E] font-medium">
            Patient accounts only. Staff accounts are provisioned by administrators.
          </p>
        </div>

        {state?.error && (
          <div className="mb-5 flex items-start gap-3 rounded-lg bg-red-50 border border-red-200 p-4">
            <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-sm text-red-700">{state.error}</p>
          </div>
        )}

        <form action={formAction} className="space-y-4">
          <div>
            <label htmlFor="full_name" className="block text-sm font-medium text-[#0F172A] mb-1.5">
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
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow"
              placeholder="Priya Sharma"
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-[#0F172A] mb-1.5">
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow"
              placeholder="priya@example.com"
            />
          </div>

          <div>
            <label htmlFor="phone" className="block text-sm font-medium text-[#0F172A] mb-1.5">
              Phone <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow"
              placeholder="+91 98765 43210"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-[#0F172A] mb-1.5">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-transparent transition-shadow"
              placeholder="Minimum 8 characters"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]/90 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed transition-colors mt-2"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating account…
              </>
            ) : (
              'Create account'
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link href="/auth/login" className="text-[#0F766E] font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
