import type { ComponentType } from 'react'
import { Clock } from 'lucide-react'

export { DashboardShell } from './shell-client'

// ─── Stat Card ─────────────────────────────────────────

export function StatCard({
  label,
  value,
  icon: Icon,
  color = 'text-[#0F766E]',
  bg = 'bg-[#0F766E]/10',
  note,
}: {
  label: string
  value: string | number
  icon: ComponentType<{ className?: string }>
  color?: string
  bg?: string
  note?: string
}) {
  return (
    <div className="premium-card group relative h-full overflow-hidden p-5 sm:p-6">

      {/* Decorative accent */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-40 ${bg}`}
      />

      <div className="relative flex items-start justify-between gap-4">

        {/* Statistic information */}
        <div className="min-w-0 flex-1">

          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
          </p>

          <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-card-foreground break-words">
            {value}
          </p>

          {note && (
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {note}
            </p>
          )}

        </div>

        {/* Premium icon container */}
        <div
          aria-hidden="true"
          className={`premium-icon h-12 w-12 rounded-2xl shadow-sm transition-transform duration-200 motion-safe:group-hover:scale-105 motion-reduce:transition-none ${bg}`}
        >
          <Icon className={`h-6 w-6 ${color}`} />
        </div>

      </div>

      {/* Bottom accent */}
      <div
        aria-hidden="true"
        className={`mt-5 h-1 w-10 rounded-full ${bg}`}
      />

    </div>
  )
}

// ─── Coming Soon Card ──────────────────────────────────

export function ComingSoonCard({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="relative flex min-h-[200px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-card p-6 text-center shadow-sm">

      {/* Decorative background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-primary/5"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 -left-12 h-32 w-32 rounded-full bg-primary/5"
      />

      <div className="relative flex flex-col items-center">

        {/* Feature icon */}
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/10 bg-primary/10 shadow-sm">
          <Clock
            aria-hidden="true"
            className="h-6 w-6 text-primary"
          />
        </div>

        {/* Feature title */}
        <h3 className="mb-2 text-base font-semibold tracking-tight text-card-foreground">
          {title}
        </h3>

        {/* Feature description */}
        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>

        {/* Development status */}
        <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-primary/10 bg-primary/5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-primary">

          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-primary"
          />

          Available in Phase 3

        </span>

      </div>

    </div>
  )
}