'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, Loader2, PlayCircle, XCircle } from 'lucide-react'

import type { LabOrderStatus } from '@/types/database'
import { updateLabOrderStatusAction } from '@/lib/laboratory/actions'

type LabOrderStatusActionsProps = {
  labOrderId: string
  status: LabOrderStatus
  canStartProcessing: boolean
  canCancel: boolean
}

export function LabOrderStatusActions({
  labOrderId,
  status,
  canStartProcessing,
  canCancel,
}: LabOrderStatusActionsProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [errorMessage, setErrorMessage] = useState('')

  if (status !== 'PENDING') {
    return null
  }

  if (!canStartProcessing && !canCancel) {
    return null
  }

  function handleTransition(nextStatus: 'IN_PROGRESS' | 'CANCELLED') {
    setErrorMessage('')
    const formData = new FormData()
    formData.set('lab_order_id', labOrderId)
    formData.set('status', nextStatus)

    startTransition(async () => {
      const result = await updateLabOrderStatusAction(formData)
      if (result.error) {
        setErrorMessage(result.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="space-y-2 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {canStartProcessing && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleTransition('IN_PROGRESS')}
            className="premium-button inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PlayCircle className="h-3.5 w-3.5" />
            )}
            Accept Sample &amp; Start Processing
          </button>
        )}

        {canCancel && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleTransition('CANCELLED')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" />
            Cancel Order
          </button>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  )
}
