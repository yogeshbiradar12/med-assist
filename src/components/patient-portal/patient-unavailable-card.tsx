import Link from 'next/link'
import { ArrowLeft, ArrowRight, ShieldAlert, UserCheck } from 'lucide-react'
import type { LivePatientPortalGateResult } from '@/lib/patient-portal/preview-queries'

export function PatientUnavailableCard({
  title,
  description,
  gate,
  simulatorTab,
}: {
  title: string
  description: string
  gate: LivePatientPortalGateResult
  simulatorTab?: 'overview' | 'pharmacy' | 'emergency' | 'invoices' | 'payments'
}) {
  const simulatorHref = simulatorTab
    ? `/dashboard/admin/patient-portal-preview?tab=${simulatorTab}`
    : '/dashboard/admin/patient-portal-preview'

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/patient"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to My Health Portal
      </Link>

      <div className="premium-card p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
              {title}
            </h1>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>

        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 space-y-2"
        >
          <p className="font-semibold">
            {gate.status === 'unlinked'
              ? 'Patient Record Verification Required'
              : `Live Patient Records Pending Integration (${gate.patientName} · ${gate.patientMrn})`}
          </p>
          <p className="leading-relaxed text-amber-900">{gate.reason}</p>
        </div>

        {gate.canOpenAdminSimulator && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs text-indigo-950">
            <div className="flex items-start gap-2.5">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
              <div>
                <p className="font-semibold text-indigo-950">
                  Administrator Preview Available
                </p>
                <p className="mt-0.5 text-indigo-900">
                  Demonstrate fictional patient prescriptions, emergency pickup
                  OTP, invoices, and payments in the isolated Admin-Only Patient
                  Portal Simulator.
                </p>
              </div>
            </div>
            <Link
              href={simulatorHref}
              className="premium-button inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              Open Patient Portal Simulator
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
