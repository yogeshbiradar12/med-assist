import Link from 'next/link'
import { Suspense } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Filter,
  ListChecks,
  Search,
  ShieldCheck,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getLabTestCatalog } from '@/lib/laboratory/queries'
import { formatCatalogPrice } from '@/lib/laboratory/utils'
import { LabTestCatalogManager } from '@/components/laboratory/lab-test-catalog-manager'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Laboratory Test Catalog',
}

const BASE_PATH = '/dashboard/lab/tests'

type PageProps = {
  searchParams: Promise<{
    q?: string
    category?: string
    status?: string
  }>
}

export default function LabTestsCatalogPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-24 rounded-2xl border bg-slate-100" />
          <div className="h-72 rounded-2xl border bg-slate-100" />
          <p className="text-sm text-muted-foreground">
            Loading laboratory test catalog...
          </p>
        </div>
      }
    >
      <LabTestsCatalogContent searchParams={searchParams} />
    </Suspense>
  )
}

async function LabTestsCatalogContent({ searchParams }: PageProps) {
  const user = await requirePageAuth(BASE_PATH)
  const params = await searchParams

  const search = typeof params.q === 'string' ? params.q.trim() : ''
  const category =
    typeof params.category === 'string' ? params.category.trim() : ''
  const status = typeof params.status === 'string' ? params.status.trim() : 'all'

  let catalog: Awaited<ReturnType<typeof getLabTestCatalog>> | null = null
  let errorMessage = ''

  try {
    catalog = await getLabTestCatalog({ search, category, status })
  } catch {
    errorMessage =
      'Unable to load the laboratory test catalog right now. Please refresh.'
  }

  const tests = catalog?.tests ?? []
  const allTests = catalog?.allTests ?? []
  const categories = catalog?.categories ?? []
  const canManageCatalog = catalog?.canManageCatalog ?? false
  const hasFilters = Boolean(search || category || (status && status !== 'all'))

  return (
    <div className="space-y-6 animate-enter">
      <Link
        href="/dashboard/lab"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to laboratory overview
      </Link>

      {/* Header */}
      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="premium-icon bg-teal-50 text-teal-700">
              <ListChecks className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0F172A]">
                Laboratory Test Catalog
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {user.profile.full_name} · Master directory of diagnostic
                laboratory tests, units, and turnaround times.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
              {catalog?.activeCount ?? 0} Active
            </span>
            <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 font-semibold text-slate-700">
              {catalog?.inactiveCount ?? 0} Inactive
            </span>
          </div>
        </div>
      </div>

      {/* Role Notice */}
      {!canManageCatalog && (
        <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
          <p className="text-xs text-teal-900">
            Viewing the hospital laboratory test directory in read-only mode.
            Administrators manage adding, editing, and activating/deactivating
            catalog entries.
          </p>
        </div>
      )}

      {/* Admin Add / Edit Manager */}
      {catalog && (
        <LabTestCatalogManager tests={allTests} canManage={canManageCatalog} />
      )}

      {/* Filter & Directory Table */}
      <div className="premium-card overflow-hidden">
        <div className="border-b p-5">
          <form action={BASE_PATH} method="get" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-6">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  name="q"
                  defaultValue={search}
                  maxLength={100}
                  placeholder="Search test name, code, or description..."
                  className="premium-input w-full border bg-background py-2.5 pl-9 pr-3 text-sm outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <select
                  name="category"
                  defaultValue={category}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <select
                  name="status"
                  defaultValue={status}
                  className="premium-input w-full border bg-background px-3 py-2.5 text-sm outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="inactive">Inactive Only</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Filter className="h-3.5 w-3.5" />
                Apply Filters
              </button>
              {hasFilters && (
                <Link
                  href={BASE_PATH}
                  className="premium-button-outline inline-flex items-center px-3.5 py-2 text-xs"
                >
                  Clear Filters
                </Link>
              )}
            </div>
          </form>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {catalog && tests.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <ListChecks className="h-6 w-6" />
            </div>
            <h2 className="font-semibold text-[#0F172A]">
              No laboratory tests found
            </h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              {hasFilters
                ? 'No catalog tests match your current search or filter.'
                : 'No laboratory tests have been configured yet.'}
            </p>
          </div>
        )}

        {catalog && tests.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Test &amp; Code
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Category
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Unit &amp; Reference Info
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    TAT
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Catalog Price
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {tests.map((test) => (
                  <tr key={test.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-[#0F172A]">
                        {test.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {test.code}
                      </p>
                      {test.description?.trim() && (
                        <p className="mt-1 max-w-xs text-[11px] text-slate-600">
                          {test.description}
                        </p>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 font-medium text-slate-700">
                      {test.category}
                    </td>

                    <td className="px-5 py-4 text-slate-700">
                      <p>Unit: {test.unit || '—'}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Ref: {test.normal_range || 'Not specified'}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 tabular-nums text-slate-700">
                      {test.turnaround_hours ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {test.turnaround_hours}h
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 font-medium tabular-nums text-[#0F172A]">
                      {formatCatalogPrice(test.price)}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      {test.is_active ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                          Inactive
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
