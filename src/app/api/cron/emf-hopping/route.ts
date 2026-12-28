import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'

import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || secret.length < 16) return false

  const authHeader = request.headers.get('authorization') ?? ''
  const expected = `Bearer ${secret}`
  const a = Buffer.from(authHeader)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/**
 * Server-side automatic timeout-hopping worker endpoint.
 * Supports BOTH GET (Vercel Cron requirement) and POST (external schedulers).
 * Invokes public.reconcile_expired_emf_offers(NULL) (FOR UPDATE SKIP LOCKED).
 */
async function handleReconcile(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = await createClient()
  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data: number | null; error: { message: string } | null }>
  }

  const { data, error } = await rpcClient.rpc('reconcile_expired_emf_offers', {
    p_request_id: null,
  })

  if (error) {
    return NextResponse.json(
      { error: 'Failed to reconcile expired EMF offers.' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    ok: true,
    hopped_count: Number(data ?? 0),
    reconciled_at: new Date().toISOString(),
  })
}

export async function GET(request: Request) {
  return handleReconcile(request)
}

export async function POST(request: Request) {
  return handleReconcile(request)
}
