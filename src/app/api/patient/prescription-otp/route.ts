import { NextResponse } from 'next/server'

import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/**
 * Authenticated patient-scoped hospital pharmacy collection OTP endpoint (Migration 035).
 * Generates a 6-digit salted OTP strictly inside PostgreSQL; plaintext is returned
 * exclusively to the linked patient and never stored or logged.
 */
export async function POST(request: Request) {
  let body: {
    prescription_id?: string
    authorized_attendant_name?: string | null
  } = {}
  try {
    body = (await request.json()) as {
      prescription_id?: string
      authorized_attendant_name?: string | null
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  const prescriptionId = body.prescription_id?.trim()
  if (!prescriptionId) {
    return NextResponse.json(
      { error: 'prescription_id is required.' },
      { status: 400 }
    )
  }

  const authorizedAttendantName =
    typeof body.authorized_attendant_name === 'string' &&
    body.authorized_attendant_name.trim().length > 0
      ? body.authorized_attendant_name.trim()
      : null

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 }
    )
  }

  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{
      data: unknown
      error: { code?: string; message: string } | null
    }>
  }

  const { data, error } = await rpcClient.rpc(
    'issue_patient_prescription_collection_otp',
    {
      p_prescription_id: prescriptionId,
      p_authorized_attendant_name: authorizedAttendantName,
    }
  )

  if (error) {
    const status =
      error.code === '42501' ? 403 : error.code === 'P0002' ? 404 : 400
    return NextResponse.json({ error: error.message }, { status })
  }

  return NextResponse.json(data, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
    },
  })
}
