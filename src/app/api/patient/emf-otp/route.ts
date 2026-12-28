import { NextResponse } from 'next/server'

import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/**
 * Authenticated patient-scoped secure OTP issuance endpoint (Migration 034).
 * Generates the 6-digit OTP and per-row salted SHA-256 digest strictly inside
 * PostgreSQL (public.issue_patient_emf_pickup_otp) — zero caller-supplied digests,
 * store operators explicitly denied (42501), plaintext never stored or logged.
 */
export async function POST(request: Request) {
  let body: { request_id?: string } = {}
  try {
    body = (await request.json()) as { request_id?: string }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  const requestId = body.request_id?.trim()
  if (!requestId) {
    return NextResponse.json({ error: 'request_id is required.' }, { status: 400 })
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>
  }

  const { data, error } = await rpcClient.rpc('issue_patient_emf_pickup_otp', {
    p_request_id: requestId,
  })

  if (error) {
    const status = error.code === '42501' ? 403 : error.code === 'P0002' ? 404 : 400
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
