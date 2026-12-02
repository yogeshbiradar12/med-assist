import { Suspense } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { ROLE_META } from '@/lib/rbac/config'
import type { UserRole } from '@/types/database'

const roles: UserRole[] = [
  'DOCTOR',
  'NURSE',
  'RECEPTIONIST',
  'PHARMACIST',
  'LAB_STAFF',
  'BILLING_STAFF',
  'PATIENT',
]

async function WorkspacesContent() {
  await requirePageAuth('/dashboard/admin/workspaces')

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/admin"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-[#0F766E]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Administrator Dashboard
      </Link>

      <h1 className="text-2xl font-bold text-[#0F172A]">
        Hospital Workspaces
      </h1>

      <p className="text-sm text-muted-foreground">
        Access hospital dashboards using your
        administrator permissions.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((role) => {
          const meta = ROLE_META[role]

          return (
            <Link
              key={role}
              href={meta.dashboardPath}
              className="premium-card rounded-xl border border-border bg-white p-5 shadow-sm"
            >
              <span className="text-2xl">
                {meta.emoji}
              </span>

              <h2 className="mt-3 font-semibold">
                {meta.label}
              </h2>

              <p className="mt-1 text-sm text-muted-foreground">
                {meta.description}
              </p>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export default function WorkspacesPage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <WorkspacesContent />
    </Suspense>
  )
}