'use client'

import { Printer } from 'lucide-react'

export function PrintPrescriptionButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="premium-button inline-flex items-center gap-1.5 px-4 py-2 text-xs print:hidden"
    >
      <Printer className="h-3.5 w-3.5" />
      Print Prescription
    </button>
  )
}
