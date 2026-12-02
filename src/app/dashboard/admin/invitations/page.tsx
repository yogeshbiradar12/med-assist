import Link from 'next/link'
import { Suspense } from 'react'
import { ArrowLeft, ShieldCheck, MailPlus } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { listStaffInvitationsAction } from '@/lib/invitations/actions'
import InvitationForm from './invitation-form'

export default function StaffInvitationsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-slate-500">
          Loading staff invitations...
        </div>
      }
    >
      <StaffInvitationsContent />
    </Suspense>
  )
}

async function StaffInvitationsContent() {
  await requirePageAuth('/dashboard/admin/invitations')

  const { invitations, error } =
    await listStaffInvitationsAction()

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/admin"
        className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dashboard
      </Link>

      <div className="premium-card rounded-xl border bg-white p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon rounded-xl bg-teal-50 p-3 text-teal-700">
            <MailPlus className="h-7 w-7" />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Staff Invitations
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Secure invitation-based hospital staff onboarding.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />

        <div>
          <p className="font-semibold text-teal-900">
            Secure staff registration
          </p>

          <p className="mt-1 text-sm text-teal-800">
            Invitations are email-bound, single-use and expire
            after 48 hours. Staff must verify their email before
            activating their assigned role.
          </p>
        </div>
      </div>

      <InvitationForm
        invitations={invitations}
        loadError={error}
        serverNow={new Date().toISOString()}
      />
    </div>
  )
}