import { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, Shield } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getDashboardPath } from '@/lib/rbac/config'
import ActivationForm from './activation-form'

async function ActivationContent() {
  const user = await requirePageAuth(
    '/dashboard/patient/activate-staff'
  )

  if (user.profile.role !== 'PATIENT') {
    redirect(getDashboardPath(user.profile.role))
  }

  return (
    <div className="max-w-xl space-y-6">
      <Link
        href="/dashboard/patient"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-[#0F766E]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dashboard
      </Link>

      <h1 className="text-2xl font-bold text-[#0F172A]">
        Activate Staff Account
      </h1>

      <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
        <p className="mb-4 text-sm text-muted-foreground">
          Signed in as: {user.email}
        </p>

        <div className="mb-6 flex items-start gap-2 rounded-lg border border-[#0F766E]/20 bg-[#0F766E]/10 p-4">
          <Shield className="h-4 w-4 shrink-0 text-[#0F766E]" />

          <p className="text-xs text-[#0F766E]">
            Enter the invitation code provided by your
            administrator. Your invitation must match
            your verified email address.
          </p>
        </div>

        <ActivationForm />
      </div>
    </div>
  )
}

export default function ActivateStaffPage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <ActivationContent />
    </Suspense>
  )
}