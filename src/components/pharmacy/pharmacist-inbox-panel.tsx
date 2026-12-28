'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  Bell,
  CheckCheck,
  Clock,
  Eye,
  Loader2,
  PackageCheck,
  UserRound,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  markAllPrescriptionNotificationsReadAction,
  markPrescriptionNotificationReadAction,
  startPrescriptionPackingAction,
} from '@/lib/pharmacy/actions'
import type {
  DispensingPrescriptionQueueItem,
  PreviewPrescriptionNotification,
} from '@/lib/pharmacy/dispensing-types'
import {
  formatPrescriptionCode,
  formatPrescriptionISTDateTime,
} from '@/lib/prescriptions/utils'
import { PackingStatusBadge, StockReadinessBadge } from './dispensing-badges'

export function PharmacistInboxPanel({
  incomingPrescriptions,
  notifications,
}: {
  incomingPrescriptions: DispensingPrescriptionQueueItem[]
  notifications: PreviewPrescriptionNotification[]
}) {
  const router = useRouter()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notifOpen, setNotifOpen] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const unreadCount = notifications.filter((n) => !n.is_read).length
  const newRxCount = incomingPrescriptions.filter(
    (rx) => rx.packing_status === 'NEW_PRESCRIPTION'
  ).length

  function handleStartPacking(prescriptionId: string) {
    setFeedback(null)
    setBusyId(prescriptionId)
    startTransition(async () => {
      const res = await startPrescriptionPackingAction(prescriptionId)
      setBusyId(null)
      if (!res.success) {
        setFeedback(res.error ?? 'Unable to start packing.')
        return
      }
      router.push(`/dashboard/pharmacist/dispensing/${prescriptionId}`)
      router.refresh()
    })
  }

  function handleMarkRead(notificationId: string) {
    startTransition(async () => {
      await markPrescriptionNotificationReadAction(notificationId)
      router.refresh()
    })
  }

  function handleMarkAllRead() {
    startTransition(async () => {
      await markAllPrescriptionNotificationsReadAction()
      router.refresh()
    })
  }

  return (
    <section
      aria-labelledby="incoming-rx-heading"
      className="premium-card overflow-hidden"
    >
      {/* Inbox Header + Preview Notification Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2
            id="incoming-rx-heading"
            className="text-sm font-semibold text-[#0F172A]"
          >
            Incoming Prescriptions Inbox
          </h2>
          <span className="rounded-full bg-[#0F766E]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
            {newRxCount} new · {incomingPrescriptions.length} pending
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setNotifOpen((prev) => !prev)}
          >
            <Bell className="h-3.5 w-3.5" />
            Notifications
            {unreadCount > 0 && (
              <span className="rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </Button>

          <Link
            href="/dashboard/pharmacist/dispensing"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Complete Dispensing Queue
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Collapsible Fictional Prescription Notifications Panel */}
      {notifOpen && (
        <div className="border-b border-border bg-slate-50/90 px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#0F172A]">
                Prescription Notifications (Preview-Only · Not Live Realtime)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Live doctor-to-pharmacist push notifications will activate after
                Supabase Realtime integration.
              </p>
            </div>
            {unreadCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isPending}
                onClick={handleMarkAllRead}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark All Read
              </Button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No prescription notifications.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border bg-white">
              {notifications.map((notif) => (
                <div
                  key={notif.id}
                  className={`flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                    !notif.is_read ? 'bg-teal-50/40' : ''
                  }`}
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">
                      {!notif.is_read && (
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#0F766E]" />
                      )}
                      {notif.title}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">{notif.body}</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {formatPrescriptionISTDateTime(notif.created_at)} IST
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {!notif.is_read && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={isPending}
                        onClick={() => handleMarkRead(notif.id)}
                      >
                        Mark Read
                      </Button>
                    )}
                    <Link
                      href={`/dashboard/pharmacist/dispensing/${notif.prescription_id}`}
                      className="premium-button-outline inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                    >
                      Open
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="alert"
          className="border-b border-red-200 bg-red-50 px-5 py-2.5 text-xs text-red-800"
        >
          {feedback}
        </div>
      )}

      {/* Incoming Prescriptions Table */}
      {incomingPrescriptions.length === 0 ? (
        <div className="px-5 py-10 text-center text-xs text-muted-foreground">
          No pending prescriptions in the inbox.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-slate-50/90 text-muted-foreground">
              <tr>
                <th className="px-5 py-3 font-semibold">
                  Prescription &amp; Date (IST)
                </th>
                <th className="px-4 py-3 font-semibold">
                  Patient / ID / Attendant
                </th>
                <th className="px-4 py-3 font-semibold">Doctor &amp; Dept</th>
                <th className="px-3 py-3 font-semibold">Items</th>
                <th className="px-3 py-3 font-semibold">Stock Readiness</th>
                <th className="px-3 py-3 font-semibold">Packing Status</th>
                <th className="px-5 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {incomingPrescriptions.slice(0, 6).map((rx) => {
                const isStarting = isPending && busyId === rx.prescription_id
                return (
                  <tr
                    key={rx.prescription_id}
                    className="align-top transition-colors hover:bg-slate-50/60"
                  >
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <p className="font-mono font-semibold text-[#0F172A]">
                        {formatPrescriptionCode(rx.prescription_id)}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {formatPrescriptionISTDateTime(rx.created_at)} IST
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-start gap-2">
                        <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                        <div>
                          <p className="font-semibold text-[#0F172A]">
                            {rx.patient_name}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {rx.patient_mrn} · ID:{' '}
                            {rx.patient_id.slice(0, 8).toUpperCase()}
                          </p>
                          {rx.attendant_name && (
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              Attendant: {rx.attendant_name}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#0F172A]">
                        Dr. {rx.doctor_name}
                      </p>
                      <p className="text-muted-foreground">
                        {rx.department_name}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5 tabular-nums font-semibold text-[#0F172A]">
                      {rx.item_count}{' '}
                      {rx.item_count === 1 ? 'medicine' : 'medicines'}
                    </td>

                    <td className="px-3 py-3.5">
                      <StockReadinessBadge readiness={rx.stock_readiness} />
                    </td>

                    <td className="px-3 py-3.5">
                      <PackingStatusBadge status={rx.packing_status} />
                      {rx.packed_by_name && (
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {rx.packed_by_name}
                        </p>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {rx.packing_status === 'NEW_PRESCRIPTION' && (
                          <Button
                            type="button"
                            size="xs"
                            disabled={isPending}
                            onClick={() =>
                              handleStartPacking(rx.prescription_id)
                            }
                          >
                            {isStarting ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <PackageCheck className="h-3 w-3" />
                            )}
                            Start Packing
                          </Button>
                        )}
                        <Link
                          href={`/dashboard/pharmacist/dispensing/${rx.prescription_id}`}
                          className="premium-button-outline inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                        >
                          <Eye className="h-3 w-3" />
                          Review
                        </Link>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
