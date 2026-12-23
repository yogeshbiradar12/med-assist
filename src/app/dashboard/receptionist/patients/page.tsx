
import Link from 'next/link'
import { Suspense } from 'react'
import {
  ArrowLeft,
  Users,
  UserPlus,
  Search,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
 UserRound,
 Eye,
} from 'lucide-react'

import { requirePageAuth } from '@/lib/auth/authorization'
import { getPatients } from '@/lib/patients/queries'

export const metadata = {
  title: 'Patient Directory',
}

type PageProps = {
  searchParams: Promise<{
    q?: string
    page?: string
  }>
}

const BASE_PATH = '/dashboard/receptionist/patients'

function calculateAge(dateOfBirth: string) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const year = Number(
    today.find((part) => part.type === 'year')?.value
  )
  const month = Number(
    today.find((part) => part.type === 'month')?.value
  )
  const day = Number(
    today.find((part) => part.type === 'day')?.value
  )

  const [birthYear, birthMonth, birthDay] =
    dateOfBirth.split('-').map(Number)

  let age = year - birthYear

  if (
    month < birthMonth ||
    (month === birthMonth && day < birthDay)
  ) {
    age--
  }

  return age
}

function pageLink(page: number, search: string) {
  const params = new URLSearchParams()

  if (search) params.set('q', search)

  params.set('page', String(page))

  return `${BASE_PATH}?${params.toString()}`
}

export default function PatientDirectoryPage({
  searchParams,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-muted-foreground">
          Loading patient directory...
        </div>
      }
    >
      <PatientDirectoryContent
        searchParams={searchParams}
      />
    </Suspense>
  )
}

async function PatientDirectoryContent({
  searchParams,
}: PageProps) {
  await requirePageAuth(BASE_PATH)

  const params = await searchParams

  const search =
    typeof params.q === 'string'
      ? params.q.trim().slice(0, 100)
      : ''

  const requestedPage =
    typeof params.page === 'string'
      ? Number(params.page)
      : 1

  const invalidSearch =
    search.length > 0 &&
    !/^[\p{L}\p{M}\p{N} .+'-]+$/u.test(search)

  let result: Awaited<ReturnType<typeof getPatients>> | null =
    null

  let errorMessage = ''

  if (invalidSearch) {
    errorMessage =
      'Enter a valid patient name, MRN or phone number.'
  } else {
    try {
      result = await getPatients(search, requestedPage)

      if (result.page > result.totalPages) {
        result = await getPatients(
          search,
          result.totalPages
        )
      }
    } catch {
      errorMessage =
        'Unable to load patients. Please try again.'
    }
  }

  return (
    <div className="space-y-6 animate-enter">

      <Link
        href="/dashboard/receptionist"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dashboard
      </Link>

      {/* Page header */}

      <div className="premium-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

          <div className="flex items-center gap-4">

            <div className="premium-icon bg-teal-50 text-teal-700">
              <Users className="h-6 w-6" />
            </div>

            <div>
              <h1 className="text-2xl font-bold">
                Patient Directory
              </h1>

              <p className="mt-1 text-sm text-muted-foreground">
                Search and manage registered patients.
              </p>
            </div>

          </div>

          <Link
            href={`${BASE_PATH}/new`}
            className="premium-button inline-flex items-center justify-center gap-2 px-5 py-3"
          >
            <UserPlus className="h-4 w-4" />
            Register Patient
          </Link>

        </div>
      </div>

      {/* Summary cards */}

      <div className="grid gap-4 sm:grid-cols-2">

        <div className="premium-card p-5">
          <div className="flex items-center gap-4">

            <div className="premium-icon bg-teal-50 text-teal-700">
              <Users className="h-5 w-5" />
            </div>

            <div>
              <p className="text-sm text-muted-foreground">
                {search ? 'Matching Patients' : 'Total Patients'}
              </p>

              <p className="mt-1 text-2xl font-bold">
                {result ? result.total : '—'}
              </p>
            </div>

          </div>
        </div>

        <div className="premium-card p-5">
          <div className="flex items-center gap-4">

            <div className="premium-icon bg-sky-50 text-sky-700">
              <ShieldCheck className="h-5 w-5" />
            </div>

            <div>
              <p className="text-sm text-muted-foreground">
                Access Control
              </p>

              <p className="mt-1 font-semibold">
                Authorized Staff Only
              </p>
            </div>

          </div>
        </div>

      </div>

      {/* Search and directory */}

      <div className="premium-card overflow-hidden">

        <div className="border-b p-5">

          <form
            action={BASE_PATH}
            method="get"
            className="flex flex-col gap-3 sm:flex-row"
          >

            <div className="relative flex-1">

              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

              <input
                type="search"
                name="q"
                aria-label="Search patients"
                defaultValue={search}
                maxLength={100}
                placeholder="Search by name, MRN or phone..."
                className="premium-input w-full py-3 pl-10 pr-4"
              />

            </div>

            <button
              type="submit"
              className="premium-button inline-flex items-center justify-center gap-2 px-5 py-3"
            >
              <Search className="h-4 w-4" />
              Search
            </button>

            {search && (
              <Link
                href={BASE_PATH}
                className="premium-button-outline inline-flex items-center justify-center px-5 py-3"
              >
                Clear
              </Link>
            )}

          </form>

        </div>

        {/* Error state */}

        {errorMessage && (
          <div
            role="alert"
            className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {/* Empty state */}

        {result && result.patients.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">

            <div className="premium-icon mb-4 bg-slate-100 text-slate-500">
              <Users className="h-6 w-6" />
            </div>

            <h2 className="font-semibold">
              No patients found
            </h2>

            <p className="mt-2 text-sm text-muted-foreground">
              {search
                ? 'Try searching with a different name, MRN or phone number.'
                : 'Register your first patient to get started.'}
            </p>

          </div>
        )}

        {/* Patient table */}

        {result && result.patients.length > 0 && (
          <>

            <div className="overflow-x-auto">

              <table className="w-full text-left text-sm">

                <thead className="border-b bg-slate-50 text-muted-foreground">

                  <tr>
                    <th scope="col" className="px-5 py-4 font-medium">
                      Patient
                    </th>

                    <th scope="col" className="px-5 py-4 font-medium">
                      Age
                    </th>

                    <th scope="col" className="px-5 py-4 font-medium">
                      Gender
                    </th>

                    <th scope="col" className="px-5 py-4 font-medium">
                      Blood Group
                    </th>

                    <th scope="col" className="px-5 py-4 font-medium">
                      Phone
                    </th>
                    <th scope="col" className="px-5 py-4 font-medium">
                      Actions
                    </th>
                  </tr>

                </thead>

                <tbody className="divide-y">

                  {result.patients.map((patient) => (
                    <tr
                      key={patient.id}
                      className="transition-colors hover:bg-slate-50"
                    >

                      <td className="px-5 py-4">

                        <div className="flex items-center gap-3">

                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                            <UserRound className="h-5 w-5" />
                          </div>

                          <div>
                            <p className="font-semibold">
                              {patient.full_name}
                            </p>

                            <p className="mt-1 whitespace-nowrap text-xs text-muted-foreground">
                              {patient.mrn}
                            </p>
                          </div>

                        </div>

                      </td>

                      <td className="whitespace-nowrap px-5 py-4">
                        {calculateAge(patient.date_of_birth)} yrs
                      </td>

                      <td className="px-5 py-4 capitalize">
                        {patient.gender.toLowerCase()}
                      </td>

                      <td className="px-5 py-4">
                        {patient.blood_group ? (
                          <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-medium text-rose-700">
                            {patient.blood_group}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            Unknown
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4">
                        {patient.phone}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        <Link
                       href={`${BASE_PATH}/${patient.id}`}
                       prefetch={false}
                       className="inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-700 transition-colors hover:bg-teal-100"
  >
                      <Eye className="h-4 w-4" />
                       View
                        </Link>
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

            {/* Pagination */}

            <div className="flex flex-col gap-3 border-t p-5 sm:flex-row sm:items-center sm:justify-between">

              <p className="text-sm text-muted-foreground">
                Showing{' '}
                {(result.page - 1) * result.pageSize + 1}
                {' – '}
                {Math.min(
                  result.page * result.pageSize,
                  result.total
                )}
                {' of '}
                {result.total} patients
              </p>

              <div className="flex items-center gap-3">

                {result.page > 1 ? (
                  <Link
                    href={pageLink(result.page - 1, search)}
                    aria-label="Previous page"
                    className="rounded-lg border p-2 hover:bg-slate-50"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Link>
                ) : (
                  <span className="rounded-lg border p-2 opacity-40">
                    <ChevronLeft className="h-4 w-4" />
                  </span>
                )}

                <span className="text-sm font-medium">
                  {result.page} / {result.totalPages}
                </span>

                {result.page < result.totalPages ? (
                  <Link
                    href={pageLink(result.page + 1, search)}
                    aria-label="Next page"
                    className="rounded-lg border p-2 hover:bg-slate-50"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <span className="rounded-lg border p-2 opacity-40">
                    <ChevronRight className="h-4 w-4" />
                  </span>
                )}

              </div>

            </div>

          </>
        )}

      </div>

    </div>
  )
}
