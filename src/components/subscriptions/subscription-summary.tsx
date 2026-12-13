import { Gauge, Timer, type LucideIcon } from 'lucide-react'
import { Card } from '~/components/ui/card'
import { formatParisDateTime, quotaWindowLabel } from '~/lib/dates'
import { formatDecimal, formatPercent, quotaLabel } from '~/lib/format'
import {
  maxDryDaysQuota,
  pickWeakestQuota,
  providerLabel,
  severityCount,
  severityLabel,
  subscriptionDisplayName,
} from '~/lib/providers'
import type { SubscriptionQuota, SubscriptionsOverview } from '~/lib/types'
import { cn } from '~/lib/utils'

function QuotaDistribution({ quotas }: { quotas: SubscriptionQuota[] }) {
  const total = quotas.length
  const unknown = quotas.filter((quota) => quota.severity === null).length
  const levels = [
    { label: 'Budget tenu', count: severityCount(quotas, 0), color: 'var(--normal)' },
    { label: 'Sous tension', count: severityCount(quotas, 1), color: 'var(--watch)' },
    { label: 'Critique', count: severityCount(quotas, 2), color: 'var(--critical)' },
    { label: 'Inconnu', count: unknown, color: 'var(--unknown)' },
  ]
  const filled = levels.filter((level) => level.count > 0)
  const gap = filled.length > 1 ? Math.min(1.1, 35 / total) : 0
  return (
    <div className="flex flex-1 items-center justify-center gap-6 py-4 sm:gap-9 lg:gap-6 xl:gap-9">
      <div className="relative grid size-[112px] shrink-0 place-items-center sm:size-[140px] lg:size-[124px] xl:size-[140px]">
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 size-full -rotate-90"
          aria-hidden="true"
        >
          {filled.map((level, index) => {
            const start = filled.slice(0, index).reduce((sum, item) => sum + item.count, 0)
            return (
              <circle
                key={level.label}
                cx="50"
                cy="50"
                r="44"
                fill="none"
                stroke={level.color}
                strokeWidth="9.5"
                pathLength="100"
                strokeDasharray={`${(level.count * 100) / total - gap} 100`}
                strokeDashoffset={-(start * 100) / total}
              />
            )
          })}
        </svg>
        <div className="text-center">
          <p className="tnum text-3xl leading-none font-semibold tracking-[-0.05em] sm:text-[34px]">
            {total}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">quota{total > 1 ? 's' : ''}</p>
        </div>
      </div>
      <dl className="w-full max-w-52 space-y-3.5 text-[13px]">
        {levels.slice(0, unknown > 0 ? 4 : 3).map(({ label, count, color }) => (
          <div key={label} className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ backgroundColor: color }}
              />
              {label}
            </dt>
            <dd className="tnum text-sm font-semibold">{count}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function QuotaFact({
  title,
  value,
  quota,
  icon: Icon,
  highlight,
}: {
  title: string
  value: string
  quota: SubscriptionQuota | null
  icon: LucideIcon
  highlight?: boolean
}) {
  const label = quota
    ? `${providerLabel(quota.provider)} · ${subscriptionDisplayName(quota.provider, quota.subscription)} — ${quotaLabel(quota.quota)} · ${quotaWindowLabel(quota.window)}`
    : 'Projection indisponible'
  return (
    <div className="flex items-center gap-3 border-t py-3.5 sm:py-4">
      <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md">
        <Icon aria-hidden="true" className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="min-h-5 text-sm font-medium">{title}</p>
        <p
          className="text-muted-foreground mt-0.5 text-xs break-words"
          title={
            quota?.resetAt
              ? `Réinitialisation le ${formatParisDateTime(quota.resetAt * 1000)}`
              : undefined
          }
        >
          {label}
        </p>
      </div>
      <p
        className={cn(
          'tnum shrink-0 text-lg font-semibold tracking-tight',
          highlight && quota?.severity === 2 && 'text-danger',
          highlight && quota?.severity === 1 && 'text-warning',
        )}
        title={quota ? severityLabel(quota.severity) : undefined}
      >
        {value}
      </p>
    </div>
  )
}

export function SubscriptionSummary({ overview }: { overview: SubscriptionsOverview }) {
  const quotas = overview.quotas.filter((quota) => !quota.disabled)
  const weakest = pickWeakestQuota(quotas)?.quota ?? null
  const dryDaysQuota = maxDryDaysQuota(quotas)
  return (
    <Card className="flex min-w-0 flex-col px-4 pt-4 pb-1 sm:px-6 sm:pt-5">
      <h2 className="flex min-h-7 items-center text-base font-semibold tracking-[-0.025em] sm:min-h-[34px]">
        État des quotas
      </h2>
      <QuotaDistribution quotas={quotas} />
      <QuotaFact
        title="Maillon faible"
        value={formatPercent(weakest?.usedRatio)}
        quota={weakest}
        icon={Gauge}
        highlight
      />
      <QuotaFact
        title="Jours à sec"
        value={dryDaysQuota?.dryDays != null ? `${formatDecimal(dryDaysQuota.dryDays)} j` : '—'}
        quota={dryDaysQuota}
        icon={Timer}
      />
    </Card>
  )
}
