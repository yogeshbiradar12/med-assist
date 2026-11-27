import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

/**
 * GET /api/health
 * Checks application configuration and database connectivity
 * without accessing sensitive hospital records.
 */
export async function GET() {
  const checks: Record<
    string,
    { ok: boolean; message: string }
  > = {}

  const hasUrl = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL
  )

  const hasKey = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )

  checks.env_supabase_url = {
    ok: hasUrl,
    message: hasUrl
      ? 'Supabase URL configured'
      : 'Supabase URL missing',
  }

  checks.env_supabase_key = {
    ok: hasKey,
    message: hasKey
      ? 'Supabase key configured'
      : 'Supabase key missing',
  }

  if (hasUrl && hasKey) {
    try {
      const supabase = await createClient()

      const { data, error } = await supabase.rpc(
        'health_check'
      )

      const connected = !error && data === true

      checks.supabase_connection = {
        ok: connected,
        message: connected
          ? 'Supabase connection successful'
          : 'Database health check failed',
      }

      if (error) {
        console.error('Database health check:', error.code)
      }
    } catch {
      checks.supabase_connection = {
        ok: false,
        message: 'Database connection unavailable',
      }
    }
  } else {
    checks.supabase_connection = {
      ok: false,
      message: 'Supabase configuration incomplete',
    }
  }

  const allOk = Object.values(checks).every(
    (check) => check.ok
  )

  return NextResponse.json(
    {
      status: allOk ? 'ok' : 'degraded',
      checks,
      timestamp: new Date().toISOString(),
    },
    {
      status: allOk ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  )
}