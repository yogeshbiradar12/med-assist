'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  MailPlus,
  Copy,
  Check,
  Clock,
  ShieldCheck,
  XCircle,
  Users,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react'

import {
  createStaffInvitationAction,
  revokeStaffInvitationAction,
} from '@/lib/invitations/actions'

import type {
  StaffRole,
  StaffInvitationSummary,
  CreatedStaffInvitation,
} from '@/types/database'

const STAFF_ROLES: {
  value: StaffRole
  label: string
}[] = [
  { value: 'DOCTOR', label: 'Doctor' },
  { value: 'NURSE', label: 'Nurse' },
  { value: 'RECEPTIONIST', label: 'Receptionist' },
  { value: 'PHARMACIST', label: 'Pharmacist' },
  { value: 'LAB_STAFF', label: 'Lab Staff' },
  { value: 'BILLING_STAFF', label: 'Billing Staff' },
]

type Props = {
  invitations: StaffInvitationSummary[]
  loadError?: string
  serverNow: string
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

function getStatus(
  invitation: StaffInvitationSummary,
  serverNow: string
) {
  if (invitation.used_at) return 'Redeemed'
  if (invitation.revoked_at) return 'Revoked'

  if (
    new Date(invitation.expires_at).getTime() <=
    new Date(serverNow).getTime()
  ) {
    return 'Expired'
  }

  return 'Pending'
}

const STATUS_STYLES = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Redeemed: 'bg-green-50 text-green-700 border-green-200',
  Revoked: 'bg-red-50 text-red-700 border-red-200',
  Expired: 'bg-slate-100 text-slate-600 border-slate-200',
}

export default function InvitationForm({
  invitations,
  loadError,
  serverNow,
}: Props) {
  const router = useRouter()

  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StaffRole>('DOCTOR')

  const [created, setCreated] =
    useState<CreatedStaffInvitation | null>(null)

  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [revokingId, setRevokingId] =
    useState<string | null>(null)

  const [isPending, startTransition] = useTransition()

  const pendingCount = invitations.filter(
    (item) => getStatus(item, serverNow) === 'Pending'
  ).length

  const redeemedCount = invitations.filter(
    (item) => getStatus(item, serverNow) === 'Redeemed'
  ).length

  const inactiveCount =
    invitations.length - pendingCount - redeemedCount

  function handleCreate(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    setError('')
    setMessage('')
    setCreated(null)
    setCopied(false)

    const formData = new FormData()
    formData.set('email', email)
    formData.set('role', role)

    startTransition(async () => {
      try {
        const result =
          await createStaffInvitationAction(formData)

        if (result.error || !result.invitation) {
          setError(
            result.error ?? 'Unable to create invitation.'
          )
          return
        }

        setCreated(result.invitation)
        setEmail('')
        setMessage('Invitation created successfully.')

        router.refresh()
      } catch {
        setError('An unexpected error occurred.')
      }
    })
  }

  async function handleCopy() {
    if (!created) return

    try {
      await navigator.clipboard.writeText(
        created.invitation_code
      )
      setCopied(true)
    } catch {
      setError(
        'Clipboard unavailable. Select and copy the code manually.'
      )
    }
  }

  function handleRevoke(id: string) {
    if (
      !window.confirm(
        'Revoke this invitation? It can no longer be redeemed.'
      )
    ) {
      return
    }

    setError('')
    setMessage('')
    setRevokingId(id)

    startTransition(async () => {
      try {
        const result =
          await revokeStaffInvitationAction(id)

        if (result.error) {
          setError(result.error)
          return
        }

        if (created?.invitation_id === id) {
          setCreated(null)
          setCopied(false)
        }

        setMessage('Invitation revoked successfully.')
        router.refresh()
      } catch {
        setError('Unable to revoke invitation.')
      } finally {
        setRevokingId(null)
      }
    })
  }

  const stats = [
    {
      label: 'Recent invitations',
      value: invitations.length,
      icon: Users,
      color: 'bg-blue-50 text-blue-700',
    },
    {
      label: 'Pending',
      value: pendingCount,
      icon: Clock,
      color: 'bg-amber-50 text-amber-700',
    },
    {
      label: 'Redeemed',
      value: redeemedCount,
      icon: ShieldCheck,
      color: 'bg-green-50 text-green-700',
    },
    {
      label: 'Expired / Revoked',
      value: inactiveCount,
      icon: XCircle,
      color: 'bg-red-50 text-red-700',
    },
  ]

  return (
    <div className="space-y-6">
      {/* Statistics */}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon

          return (
            <div
              key={stat.label}
              className="premium-card rounded-xl border bg-white p-5"
            >
              <div
                className={`premium-icon mb-3 inline-flex rounded-xl p-3 ${stat.color}`}
              >
                <Icon className="h-5 w-5" />
              </div>

              <p className="text-sm text-slate-500">
                {stat.label}
              </p>

              <p className="mt-1 text-3xl font-bold text-slate-900">
                {loadError ? '—' : stat.value}
              </p>
            </div>
          )
        })}
      </div>

      {/* Create invitation */}

      <div className="premium-card rounded-xl border bg-white p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-lg bg-teal-50 p-2 text-teal-700">
            <MailPlus className="h-5 w-5" />
          </div>

          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Create staff invitation
            </h2>

            <p className="text-sm text-slate-500">
              Invite a new hospital staff member.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleCreate}
          className="space-y-4"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="staff-email"
                className="text-sm font-medium text-slate-700"
              >
                Staff email address
              </label>

              <input
                id="staff-email"
                type="email"
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                placeholder="staff@example.com"
                required
                maxLength={254}
                disabled={isPending}
                className="premium-input w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="staff-role"
                className="text-sm font-medium text-slate-700"
              >
                Assign staff role
              </label>

              <select
                id="staff-role"
                value={role}
                onChange={(event) =>
                  setRole(event.target.value as StaffRole)
                }
                disabled={isPending}
                className="premium-input w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-teal-600"
              >
                {STAFF_ROLES.map((item) => (
                  <option
                    key={item.value}
                    value={item.value}
                  >
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Clock className="h-4 w-4" />
            Invitation expires after 48 hours.
          </p>

          <button
            type="submit"
            disabled={isPending || created !== null}
            className="premium-button inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending && !revokingId ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MailPlus className="h-4 w-4" />
            )}

            Generate secure invitation
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {message && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
          >
            <Check className="h-4 w-4" />
            {message}
          </div>
        )}

        {/* One-time invitation code */}

        {created && (
          <div className="mt-5 space-y-4 rounded-xl border border-teal-200 bg-teal-50 p-5">
            <div>
              <h3 className="font-semibold text-teal-900">
                Your secure invitation code
              </h3>

              <p className="mt-1 text-sm text-teal-800">
                Copy and share this code privately with the
                intended staff member. It cannot be retrieved
                from the database later.
              </p>
            </div>

            <div className="break-all rounded-lg border border-teal-200 bg-white p-4 font-mono text-sm text-slate-800">
              {created.invitation_code}
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleCopy}
                className="premium-button inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white"
              >
                {copied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}

                {copied ? 'Copied!' : 'Copy code'}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (
                    !copied &&
                    !window.confirm(
                      'Dismiss this code? It cannot be retrieved later.'
                    )
                  ) {
                    return
                  }

                  setCreated(null)
                  setCopied(false)
                }}
                className="rounded-lg border border-teal-200 bg-white px-4 py-2 text-sm font-medium text-teal-800"
              >
                Dismiss code
              </button>
            </div>

            <p className="text-xs text-teal-800">
              Expires: {formatDate(created.expires_at)} IST
            </p>
          </div>
        )}
      </div>

      {/* Invitation history */}

      <div className="premium-card overflow-hidden rounded-xl border bg-white">
        <div className="flex items-center justify-between gap-3 border-b p-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Invitation history
            </h2>

            <p className="text-sm text-slate-500">
              Showing up to 200 recent invitations.
            </p>
          </div>

          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(() => router.refresh())
            }}
            className="premium-outline inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-slate-600 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>

        {loadError ? (
          <div
            role="alert"
            className="p-6 text-sm text-red-600"
          >
            {loadError}
          </div>
        ) : invitations.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-12 text-center">
            <div className="rounded-xl bg-slate-100 p-4">
              <MailPlus className="h-8 w-8 text-slate-400" />
            </div>

            <h3 className="font-semibold text-slate-700">
              No invitations yet
            </h3>

            <p className="text-sm text-slate-500">
              Generate your first staff invitation above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-4">Email</th>
                  <th className="px-5 py-4">Role</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Expires (IST)</th>
                  <th className="px-5 py-4">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {invitations.map((invitation) => {
                  const status = getStatus(
                    invitation,
                    serverNow
                  )

                  return (
                    <tr
                      key={invitation.id}
                      className="transition-colors hover:bg-slate-50"
                    >
                      <td className="px-5 py-4 font-medium text-slate-800">
                        {invitation.email}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                        {STAFF_ROLES.find(
                          (item) =>
                            item.value === invitation.role
                        )?.label ?? invitation.role}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${STATUS_STYLES[status]}`}
                        >
                          {status}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-500">
                        {formatDate(invitation.expires_at)}
                      </td>

                      <td className="px-5 py-4">
                        {status === 'Pending' ? (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleRevoke(invitation.id)
                            }
                            className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            {revokingId === invitation.id && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}

                            Revoke
                          </button>
                        ) : (
                          <span className="text-slate-400">
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}