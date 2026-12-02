'use client'

import { useActionState } from 'react'
import { Loader2, AlertCircle } from 'lucide-react'
import { redeemStaffInvitationAction } from '@/lib/invitations/actions'

type State = {
  error?: string
}

const initialState: State = {}

export default function ActivationForm() {
  const [state, formAction, isPending] =
    useActionState<State, FormData>(
      async (_previous, formData) => {
        const result =
          await redeemStaffInvitationAction(formData)

        return { error: result.error }
      },
      initialState
    )

  return (
    <form action={formAction} className="space-y-4">
      {state.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />

          <p className="text-sm text-red-700">
            {state.error}
          </p>
        </div>
      )}

      <div>
        <label
          htmlFor="code"
          className="mb-1.5 block text-sm font-medium text-[#0F172A]"
        >
          Invitation code
        </label>

        <input
          id="code"
          name="code"
          type="password"
          required
          minLength={64}
          maxLength={64}
          pattern="[0-9a-f]{64}"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={isPending}
          placeholder="Enter your invitation code"
          className="w-full rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] disabled:opacity-60"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        aria-busy={isPending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]/90 disabled:opacity-60"
      >
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Activating account...
          </>
        ) : (
          'Activate Staff Account'
        )}
      </button>
    </form>
  )
}