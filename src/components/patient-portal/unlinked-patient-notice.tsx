import { AlertTriangle, ShieldCheck } from 'lucide-react'

type UnlinkedPatientNoticeProps = {
  userName: string
  userEmail?: string
  contextLabel?: string
}

export function UnlinkedPatientNotice({
  userName,
  userEmail,
  contextLabel = 'your medical records',
}: UnlinkedPatientNoticeProps) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div className="space-y-2">
          <p className="text-sm font-semibold text-amber-900">
            Hospital medical record not yet linked
          </p>
          <p className="text-xs leading-relaxed text-amber-800">
            Your portal account (<strong>{userName}</strong>
            {userEmail ? ` · ${userEmail}` : ''}) is not yet linked to a
            verified hospital patient record. Please visit hospital reception
            with valid identification so an authorized receptionist or
            administrator can create or verify your Medical Record Number (MRN)
            and link your account.
          </p>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-900">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            For patient privacy, accounts are never linked automatically —
            once verified and linked by reception, {contextLabel} will appear
            here automatically.
          </p>
        </div>
      </div>
    </div>
  )
}
