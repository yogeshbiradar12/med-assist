'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Stethoscope,
  Loader2,
  AlertCircle,
  Clock,
} from 'lucide-react'

import {
  startIpdConsultationAction,
  startOpdConsultationAction,
} from '@/lib/encounters/actions'
import { formatISTTime } from '@/lib/appointments/utils'

type Props =
  | {
      mode: 'opd'
      appointmentId: string
      scheduledAt: string
      serverNowIso: string
      label?: string
      variant?: 'primary' | 'outline'
    }
  | {
      mode: 'ipd'
      admissionId: string
      label?: string
      variant?: 'primary' | 'outline'
    }

export function StartConsultationButton(props: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() =>
    props.mode === 'opd' ? Date.parse(props.serverNowIso) : 0
  )

  const isOpd = props.mode === 'opd'
  const scheduledMs = isOpd ? Date.parse(props.scheduledAt) : 0

  useEffect(() => {
    if (!isOpd) return
    const interval = window.setInterval(() => {
      setNowMs(Date.now())
    }, 30_000)
    return () => window.clearInterval(interval)
  }, [isOpd])

  const opdTimeArrived = !isOpd || (Number.isFinite(scheduledMs) && scheduledMs <= nowMs)

  async function handleStart() {
    if (pending || !opdTimeArrived) return

    setPending(true)
    setError(null)

    try {
      const res =
        props.mode === 'opd'
          ? await startOpdConsultationAction(props.appointmentId)
          : await startIpdConsultationAction(props.admissionId)

      if (res.error || !res.encounterId) {
        setError(res.error ?? 'Unable to open consultation.')
      } else {
        router.push(`/dashboard/doctor/encounters/${res.encounterId}`)
      }
    } catch {
      setError('Could not start consultation. Please refresh and try again.')
    } finally {
      setPending(false)
    }
  }

  const buttonClass =
    props.variant === 'outline'
      ? 'premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs'
      : 'premium-button inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs'

  const defaultLabel =
    props.mode === 'opd' ? 'Start Consultation' : 'Start IPD Consultation'

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending || !opdTimeArrived}
          title={
            opdTimeArrived
              ? props.label ?? defaultLabel
              : isOpd
                ? `Available at ${formatISTTime(props.scheduledAt)} IST`
                : undefined
          }
          onClick={handleStart}
          className={buttonClass}
        >
          {pending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Stethoscope className="h-3.5 w-3.5" />
          )}
          {pending ? 'Opening...' : props.label ?? defaultLabel}
        </button>

        {isOpd && !opdTimeArrived && (
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock className="h-3 w-3" />
            Starts {formatISTTime(props.scheduledAt)}
          </span>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="inline-flex items-center gap-1 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  )
}
