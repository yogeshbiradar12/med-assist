import {
  Thermometer,
  HeartPulse,
  Activity,
  Wind,
  Droplets,
  Scale,
  Ruler,
  Clock,
  UserRound,
} from 'lucide-react'

import {
  calculateBmi,
  formatBloodPressure,
  formatNumberFixed,
  formatNursingISTDateTime,
} from '@/lib/nursing/utils'

type VitalsSnapshotProps = {
  temperatureCelsius: number | null
  bpSystolic: number | null
  bpDiastolic: number | null
  heartRateBpm: number | null
  respiratoryRate: number | null
  oxygenSaturation: number | null
  weightKg: number | null
  heightCm: number | null
  recordedAt?: string | null
  recordedByName?: string | null
  notes?: string | null
  compact?: boolean
}

export function VitalsSnapshot({
  temperatureCelsius,
  bpSystolic,
  bpDiastolic,
  heartRateBpm,
  respiratoryRate,
  oxygenSaturation,
  weightKg,
  heightCm,
  recordedAt,
  recordedByName,
  notes,
  compact = false,
}: VitalsSnapshotProps) {
  const bp = formatBloodPressure(bpSystolic, bpDiastolic)
  const temp = formatNumberFixed(temperatureCelsius, 1)
  const spo2 = formatNumberFixed(oxygenSaturation, 1)
  const weight = formatNumberFixed(weightKg, 1)
  const height = formatNumberFixed(heightCm, 1)
  const bmi = calculateBmi(weightKg, heightCm)

  const metrics: {
    key: string
    label: string
    value: string
    icon: React.ComponentType<{ className?: string }>
  }[] = []

  if (temp !== null) {
    metrics.push({
      key: 'temp',
      label: 'Temp',
      value: `${temp} °C`,
      icon: Thermometer,
    })
  }
  if (bp !== null) {
    metrics.push({
      key: 'bp',
      label: 'BP',
      value: bp,
      icon: Activity,
    })
  }
  if (heartRateBpm !== null) {
    metrics.push({
      key: 'hr',
      label: 'Heart Rate',
      value: `${heartRateBpm} bpm`,
      icon: HeartPulse,
    })
  }
  if (respiratoryRate !== null) {
    metrics.push({
      key: 'rr',
      label: 'Resp. Rate',
      value: `${respiratoryRate} /min`,
      icon: Wind,
    })
  }
  if (spo2 !== null) {
    metrics.push({
      key: 'spo2',
      label: 'SpO₂',
      value: `${spo2}%`,
      icon: Droplets,
    })
  }
  if (weight !== null) {
    metrics.push({
      key: 'weight',
      label: 'Weight',
      value: `${weight} kg`,
      icon: Scale,
    })
  }
  if (height !== null) {
    metrics.push({
      key: 'height',
      label: 'Height',
      value: `${height} cm`,
      icon: Ruler,
    })
  }
  if (bmi !== null && !compact) {
    metrics.push({
      key: 'bmi',
      label: 'BMI',
      value: `${bmi} kg/m²`,
      icon: Scale,
    })
  }

  if (metrics.length === 0) {
    return (
      <p className="text-xs italic text-muted-foreground">
        No vital signs recorded yet.
      </p>
    )
  }

  if (compact) {
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-1.5">
          {metrics.map((metric) => {
            const Icon = metric.icon
            return (
              <span
                key={metric.key}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-[#0F172A] tabular-nums"
              >
                <Icon className="h-3 w-3 text-teal-700" />
                <span className="text-muted-foreground">{metric.label}:</span>
                <span>{metric.value}</span>
              </span>
            )
          })}
        </div>
        {recordedAt && (
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock className="h-3 w-3" />
            {formatNursingISTDateTime(recordedAt)} IST
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon
          return (
            <div
              key={metric.key}
              className="rounded-xl border border-border bg-slate-50/70 px-3.5 py-2.5"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Icon className="h-3.5 w-3.5 text-teal-700" />
                {metric.label}
              </div>
              <p className="mt-1 text-sm font-bold tabular-nums text-[#0F172A]">
                {metric.value}
              </p>
            </div>
          )
        })}
      </div>

      {notes?.trim() && (
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
          <span className="font-semibold text-[#0F172A]">Observation: </span>
          {notes}
        </p>
      )}

      {(recordedAt || recordedByName) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          {recordedAt && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              Recorded {formatNursingISTDateTime(recordedAt)} IST
            </span>
          )}
          {recordedByName && (
            <span className="inline-flex items-center gap-1">
              <UserRound className="h-3 w-3" />
              By {recordedByName}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
