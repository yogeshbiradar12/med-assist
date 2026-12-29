'use server'

import { revalidatePath } from 'next/cache'

import { getCurrentUser } from '@/lib/auth/authorization'
import { PERMISSIONS } from '@/lib/rbac/config'
import { getBillingRepository } from './repository'
import {
  BillingRepositoryError,
  type CreateInvoiceInput,
  type GenerateDispensingInvoiceInput,
  type InvoiceDetailView,
  type RecordPaymentInput,
  type RecordPaymentResult,
} from './types'
import {
  createInvoiceSchema,
  generateDispensingInvoiceSchema,
  recordPaymentSchema,
} from './validations'

export type BillingMutationResult<T> = {
  success?: boolean
  data?: T
  error?: string
  fieldErrors?: Record<string, string>
}

async function requireAuthorizedBillingActor() {
  const user = await getCurrentUser()
  if (!user) {
    return { error: 'Please sign in to access hospital billing.', actor: null }
  }
  if (!PERMISSIONS.canManageBilling.includes(user.profile.role)) {
    return {
      error:
        'Unauthorized: only authorized billing staff and administrators can perform billing operations.',
      actor: null,
    }
  }
  return {
    error: null,
    actor: { userId: user.id, fullName: user.profile.full_name },
  }
}

function extractFieldErrors(
  issues: { path: PropertyKey[]; message: string }[]
): Record<string, string> {
  const fieldErrors: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path.map(String).join('.')
    if (key && !fieldErrors[key]) {
      fieldErrors[key] = issue.message
    }
  }
  return fieldErrors
}

function mapBillingError(err: unknown): string {
  if (err instanceof BillingRepositoryError) {
    return err.message
  }
  return 'An unexpected error occurred while processing the billing operation.'
}

function revalidateBillingViews(invoiceId?: string) {
  revalidatePath('/dashboard/billing')
  revalidatePath('/dashboard/billing/invoices')
  revalidatePath('/dashboard/billing/dispensing')
  revalidatePath('/dashboard/billing/payments')
  if (invoiceId) {
    revalidatePath(`/dashboard/billing/invoices/${invoiceId}`)
  }
}

// ─── Create Invoice Action ────────────────────────────────────────────────────

export async function createInvoiceAction(
  input: CreateInvoiceInput
): Promise<BillingMutationResult<InvoiceDetailView>> {
  const auth = await requireAuthorizedBillingActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = createInvoiceSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid invoice input.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getBillingRepository(auth.actor.userId)
    const created = await repo.createInvoice(parsed.data, auth.actor)
    revalidateBillingViews(created.invoice.id)
    return { success: true, data: created }
  } catch (err) {
    return { error: mapBillingError(err) }
  }
}

// ─── Generate Invoice From Dispensing Handoff Action ──────────────────────────

export async function generateDispensingInvoiceAction(
  input: GenerateDispensingInvoiceInput
): Promise<BillingMutationResult<InvoiceDetailView>> {
  const auth = await requireAuthorizedBillingActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = generateDispensingInvoiceSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Invalid dispensing billing request.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getBillingRepository(auth.actor.userId)
    const created = await repo.generateInvoiceFromDispensing(
      parsed.data,
      auth.actor
    )
    revalidateBillingViews(created.invoice.id)
    return { success: true, data: created }
  } catch (err) {
    return { error: mapBillingError(err) }
  }
}

// ─── Record Payment Action ────────────────────────────────────────────────────

export async function recordPaymentAction(
  input: RecordPaymentInput
): Promise<BillingMutationResult<RecordPaymentResult>> {
  const auth = await requireAuthorizedBillingActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const parsed = recordPaymentSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid payment input.',
      fieldErrors: extractFieldErrors(parsed.error.issues),
    }
  }

  try {
    const repo = getBillingRepository(auth.actor.userId)
    const result = await repo.recordPayment(parsed.data, auth.actor)
    revalidateBillingViews(result.invoice.id)
    return { success: true, data: result }
  } catch (err) {
    return { error: mapBillingError(err) }
  }
}

export async function generateConsultationInvoiceAction(
  encounterId: string
): Promise<BillingMutationResult<{ invoice_id: string }>> {
  const auth = await requireAuthorizedBillingActor()
  if (auth.error || !auth.actor) return { error: auth.error ?? 'Unauthorized' }

  const cleanId = encounterId?.trim()
  if (!cleanId) return { error: 'Valid completed encounter ID is required.' }

  const { createClient } = await import('@/lib/supabase/server')
  const supabase = await createClient()
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data: string | null; error: { message: string } | null }>
  }

  const { data, error } = await rpcClient.rpc('generate_consultation_invoice', {
    p_encounter_id: cleanId,
    p_fee: 300.0,
  })

  if (error || !data) {
    return {
      error:
        error?.message ?? 'Unable to generate ₹300 consultation invoice.',
    }
  }

  revalidateBillingViews(data)
  revalidatePath('/dashboard/patient/invoices')
  revalidatePath(`/dashboard/patient/invoices/${data}`)
  return { success: true, data: { invoice_id: data } }
}
