import { Clock } from 'lucide-react'

export { DashboardShell } from './shell-client'

// ─── Stat Card ─────────────────────────────────────────────────────────────────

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
  icon: React.ComponentType<{ className?: string }>
  color?: string
  bg?: string
  note?: string
}) {
  return (
    <div className="rounded-xl border border-border bg-white p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
          <p className="mt-1.5 text-2xl font-bold text-[#0F172A]">{value}</p>
          {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
        </div>
        <div className={`rounded-lg p-2.5 ${bg}`}>
          <Icon className={`h-5 w-5 ${color}`} />
        </div>
      </div>
    </div>
  )
}

// ─── Coming Soon Card ─────────────────────────────────────────────────────────

export function ComingSoonCard({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-white/50 p-6 flex flex-col items-center justify-center text-center min-h-[180px]">
      <Clock className="h-8 w-8 text-muted-foreground/40 mb-3" />
      <h3 className="text-sm font-semibold text-[#0F172A] mb-1">{title}</h3>
      <p className="text-xs text-muted-foreground max-w-xs">{description}</p>
      <span className="mt-3 inline-block text-[10px] font-semibold bg-muted text-muted-foreground px-2.5 py-1 rounded-full uppercase tracking-wide">
        Available in Phase 3
      </span>
    </div>
  )
}
