import { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Sign In' }

/**
 * Auth login page — full implementation deferred to Phase 2.
 * Foundation scaffold only.
 */
export default function LoginPage() {
  return (
    <div className="w-full max-w-md">
      <div className="rounded-xl border border-border bg-white p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#0F172A]">Sign in</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Access your MED ASSIST dashboard
          </p>
        </div>

        <div className="rounded-lg bg-[#0F766E]/10 border border-[#0F766E]/30 p-4 text-sm text-[#0F766E]">
          <strong>Phase 1 — Foundation</strong>
          <p className="mt-1 text-[#0F766E]/80">
            Full authentication screens are implemented in Phase 2.
            The session handling, Supabase client and middleware are ready.
          </p>
        </div>

        <div className="mt-6 text-center text-sm text-muted-foreground">
          No account?{' '}
          <Link href="/auth/register" className="text-[#0F766E] font-medium hover:underline">
            Register
          </Link>
        </div>
      </div>
    </div>
  )
}
