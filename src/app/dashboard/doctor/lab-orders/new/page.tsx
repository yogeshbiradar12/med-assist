import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  FlaskConical,
  Info,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import {
  getEligibleLabEncounters,
  getLabTestCatalog,
} from '@/lib/laboratory/queries'
import { CreateLabOrderForm } from '@/components/laboratory/create-lab-order-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Order Laboratory Tests',
}

type PageProps = {
  searchParams: Promise<{
    encounter?: string
  }>
}

export default function NewDoctorLabOrderPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-96 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory test ordering form...
          </p>
        </div>
      }
    >
      <NewDoctorLabOrderContent searchParams={searchParams} />
    </Suspense>
  )
}

async function NewDoctorLabOrderContent({ searchParams }: PageProps) {
  const user = await requirePageAuth('/dashboard/doctor/lab-orders')
  const params = await searchParams
  const defaultEncounterId =
    typeof params.encounter === 'string' ? params.encounter.trim() : ''

  const canOrder = PERMISSIONS.canOrderLabTests.includes(user.profile.role)

  if (!canOrder) {
    return (
      <div className="space-y-6 animate-enter">
        <Link
          href="/dashboard/doctor/lab-orders"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to laboratory orders
        </Link>

        <div className="premium-card p-6">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h1 className="text-base font-semibold">
                Doctor authorization required to order laboratory tests
              </h1>
              <p className="mt-1 text-xs leading-relaxed">
                Only active authenticated doctor accounts can place clinical
                laboratory test orders. Administrator accounts have read-only
                oversight.
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  let encounters: Awaited<ReturnType<typeof getEligibleLabEncounters>> = []
  let activeTests: Awaited<ReturnType<typeof getLabTestCatalog>>['tests'] = []
  let errorMessage = ''

  try {
    const [encRes, catalogRes] = await Promise.all([
      getEligibleLabEncounters(),
      getLabTestCatalog({ activeOnly: true }),
    ])
    encounters = encRes
    activeTests = catalogRes.tests
  } catch {
    errorMessage =
      'Unable to load eligible encounters or the active laboratory test catalog.'
  }

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={
            defaultEncounterId
              ? `/dashboard/doctor/encounters/${defaultEncounterId}`
              : '/dashboard/doctor/lab-orders'
          }
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          {defaultEncounterId
            ? 'Back to clinical encounter'
            : 'Back to laboratory orders'}
        </Link>

        <Link
          href="/dashboard/doctor/lab-orders"
          className="premium-button-outline inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
        >
          <FlaskConical className="h-3.5 w-3.5" />
          All Lab Orders
        </Link>
      </div>

      <div className="premium-card p-6">
        <div className="flex items-center gap-4">
          <div className="premium-icon bg-blue-50 text-blue-700">
            <FlaskConical className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#0F172A]">
              Order Laboratory Tests
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Dr. {user.profile.full_name} · Select an active OPEN consultation
              and request diagnostic tests from the hospital laboratory catalog.
            </p>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!errorMessage && encounters.length === 0 && (
        <div className="premium-card p-8 text-center space-y-4">
          <div className="premium-icon mx-auto bg-amber-50 text-amber-700">
            <Stethoscope className="h-6 w-6" />
          </div>
          <div className="mx-auto max-w-md space-y-1.5">
            <h2 className="text-base font-semibold text-[#0F172A]">
              No OPEN clinical encounters available
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Laboratory tests must be ordered during an active{' '}
              <strong>OPEN</strong> consultation. Start a consultation from your
              appointments queue or admitted patients list first.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Link
              href="/dashboard/doctor/appointments"
              className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Appointment Queue
            </Link>
            <Link
              href="/dashboard/doctor/encounters"
              className="premium-button-outline inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Stethoscope className="h-3.5 w-3.5" />
              View Encounters
            </Link>
          </div>
        </div>
      )}

      {!errorMessage && encounters.length > 0 && activeTests.length === 0 && (
        <div className="premium-card p-8">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h2 className="text-sm font-semibold">
                No active laboratory tests in the catalog
              </h2>
              <p className="mt-1 text-xs leading-relaxed">
                Ask a hospital administrator to activate or add diagnostic tests
                in the laboratory test catalog before placing new orders.
              </p>
            </div>
          </div>
        </div>
      )}

      {!errorMessage && encounters.length > 0 && activeTests.length > 0 && (
        <CreateLabOrderForm
          encounters={encounters}
          tests={activeTests}
          defaultEncounterId={defaultEncounterId}
        />
      )}
    </div>
  )
}
