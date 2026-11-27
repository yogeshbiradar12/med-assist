import { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Register' }

export default function RegisterPage() {
  return (
    <div className="w-full max-w-md">
      <div className="rounded-xl border border-border bg-white p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#0F172A]">Create account</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Join MED ASSIST as a patient or staff member
          </p>
        </div>

        <div className="rounded-lg bg-[#0F766E]/10 border border-[#0F766E]/30 p-4 text-sm text-[#0F766E]">
          <strong>Phase 1 — Foundation</strong>
          <p className="mt-1 text-[#0F766E]/80">
            Full registration flow is implemented in Phase 2.
          </p>
        </div>

        <div className="mt-6 text-center text-sm text-muted-foreground">
          Already registered?{' '}
          <Link href="/auth/login" className="text-[#0F766E] font-medium hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  )
}
