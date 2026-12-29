'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Loader2, Stethoscope } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { generateConsultationInvoiceAction } from '@/lib/billing/actions'

export type CompletedConsultationBillingItem = {
  encounter_id: string
  patient_id: string
  patient_name: string
  patient_mrn: string
  doctor_name: string
  encounter_type: string
  ended_at: string
  billing_status: 'INVOICED' | 'UNBILLED'
  invoice_id: string | null
  invoice_number: string | null
  invoice_status: string | null
}

export function ConsultationBillingPanel({
  encounters,
}: {
  encounters: CompletedConsultationBillingItem[]
}) {
  const router = useRouter()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  if (encounters.length === 0) return null

  function handleGenerate(encounterId: string) {
    setError(null)
    setBusyId(encounterId)
    startTransition(async () => {
      const res = await generateConsultationInvoiceAction(encounterId)
      setBusyId(null)
      if (!res.success || !res.data?.invoice_id) {
        setError(res.error ?? 'Unable to generate consultation invoice.')
        return
      }
      router.push(`/dashboard/billing/invoices/${res.data.invoice_id}`)
      router.refresh()
    })
  }

  return (
    <section className="premium-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Stethoscope className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Completed Consultations — Doctor Consultation Fee (₹300)
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Generate a duplicate-safe ₹300 consultation invoice linked to the
              completed encounter.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-red-800"
        >
          {error}
        </p>
      )}

      <div className="divide-y divide-border">
        {encounters.slice(0, 8).map((enc) => {
          const isBusy = isPending && busyId === enc.encounter_id
          return (
            <div
              key={enc.encounter_id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
            >
              <div>
                <p className="font-semibold text-[#0F172A]">
                  {enc.patient_name}{' '}
                  <span className="font-mono font-normal text-muted-foreground">
                    ({enc.patient_mrn})
                  </span>
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Dr. {enc.doctor_name} · Completed{' '}
                  {new Date(enc.ended_at).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                  })}{' '}
                  IST
                </p>
              </div>

              {enc.billing_status === 'INVOICED' && enc.invoice_id ? (
                <Link
                  href={`/dashboard/billing/invoices/${enc.invoice_id}`}
                  className="premium-button-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  {enc.invoice_number} ({enc.invoice_status})
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  disabled={isPending}
                  onClick={() => handleGenerate(enc.encounter_id)}
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    'Generate ₹300 Invoice'
                  )}
                </Button>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
