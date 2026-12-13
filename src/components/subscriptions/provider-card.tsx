import {
  Boxes,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Clock3,
  Info,
  KeyRound,
  ListFilter,
} from 'lucide-react'
import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { EmptyState } from '~/components/empty-state'
import { QuotaBar } from '~/components/quota-bar'
import { Badge } from '~/components/ui/badge'
import { Card } from '~/components/ui/card'
import {
  countdown,
  formatParisDate,
  formatParisDateTime,
  quotaWindowInvariant,
  quotaWindowLabel,
} from '~/lib/dates'
import {
  formatCurrency,
  formatDecimal,
  formatNumber,
  formatPercent,
  formatWeight,
  relativeSince,
  quotaLabel,
} from '~/lib/format'
import {
  collectionLevel,
  normalizeProvider,
  pickWeakestQuota,
  providerLabel,
  QUOTA_WINDOW_ORDER,
  quotaThresholds,
  subscriptionDisplayName,
  subscriptionJoinKey,
  type ProviderGroup,
  type ProviderSubscription,
  type ProviderSlug,
} from '~/lib/providers'
import type {
  CollectionStatus,
  QuotaWindow,
  Severity,
  SubscriptionQuota,
  SubscriptionsOverview,
} from '~/lib/types'
import { cn } from '~/lib/utils'

const providerMarks = {
  opencode:
    "h-5 bg-[url('/providers/opencode-light.svg')] dark:bg-[url('/providers/opencode-dark.svg')]",
  cursor: "h-6 bg-[url('/providers/cursor-light.svg')] dark:bg-[url('/providers/cursor-dark.svg')]",
  devin: "h-6 bg-[url('/providers/devin-light.svg')] dark:bg-[url('/providers/devin-dark.svg')]",
  antigravity: "h-6 bg-[url('/providers/antigravity.svg')]",
}

function ProviderMark({ slug }: { slug: ProviderSlug }) {
  if (slug === 'other') return <Boxes className="size-5" aria-hidden="true" />
  if (slug === 'vercel') {
    return (
      <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden="true" fill="currentColor">
        <path d="M12 2 24 22H0Z" />
      </svg>
    )
  }
  return (
    <span
      aria-hidden="true"
      className={cn('w-6 shrink-0 bg-contain bg-center bg-no-repeat', providerMarks[slug])}
    />
  )
}

function collectionBadge(collection: CollectionStatus | null) {
  switch (collectionLevel(collection)) {
    case 'failure':
      return { label: 'Collecte en échec', tone: 'danger' as const, Icon: CircleAlert }
    case 'partial':
      return { label: 'Collecte partielle', tone: 'warning' as const, Icon: CircleAlert }
    case 'stale':
      return { label: 'Données anciennes', tone: 'warning' as const, Icon: Clock3 }
    case 'ok':
      return { label: 'Collecte à jour', tone: 'success' as const, Icon: CircleCheck }
    default:
      return { label: 'Statut inconnu', tone: 'muted' as const, Icon: CircleHelp }
  }
}

function collectionDetail(collection: CollectionStatus | null): string {
  if (!collection) return 'Aucun indicateur de collecte pour cet abonnement.'
  const level = collectionLevel(collection)
  const lastSuccess =
    collection.lastSuccessAt != null
      ? `dernier succès ${relativeSince(collection.lastSuccessAt * 1000)}`
      : 'aucun succès connu'
  if (level === 'failure') return `Dernier essai en échec · ${lastSuccess}`
  if (level === 'partial') return `Collecte partielle · ${lastSuccess}`
  if (level === 'stale' || level === 'ok') {
    return collection.lastSuccessAt != null
      ? `Dernier succès ${relativeSince(collection.lastSuccessAt * 1000)}`
      : 'Aucun succès connu'
  }
  return 'Collecte sans indicateur exploitable.'
}

function providerQuotaHint(subscriptions: ProviderSubscription[]): string | null {
  const quotas = subscriptions.flatMap((subscription) =>
    subscription.quotas.map((quota) => ({ provider: subscription.provider, window: quota.window })),
  )
  if (quotas.length === 0) return null
  const grids = new Map<string, Set<QuotaWindow>>()
  for (const quota of quotas) {
    const marks = quotaThresholds(quota.provider, quota.window)
    const key = `${Math.round(marks.warn * 100)} / ${Math.round(marks.critical * 100)}`
    const windows = grids.get(key) ?? new Set<QuotaWindow>()
    windows.add(quota.window)
    grids.set(key, windows)
  }
  const parts = [...grids.entries()].map(
    ([marks, windows]) =>
      `${marks} (${[...windows].map((window) => quotaWindowLabel(window).toLowerCase()).join(', ')})`,
  )
  return `Repères : ${parts.join(' · ')}.`
}

function quotaWindowLine(subscriptions: ProviderSubscription[]): string | null {
  const windows = [
    ...new Set(
      subscriptions.flatMap((subscription) => subscription.quotas.map((quota) => quota.window)),
    ),
  ]
  if (windows.length === 0) return null
  return `Fenêtres : ${windows
    .map((window) => `${quotaWindowLabel(window)} — ${quotaWindowInvariant(window)}`)
    .join(' · ')}.`
}

function detailGridClass(count: number): string {
  if (count <= 1) return 'grid items-start gap-4'
  if (count === 2 || count === 4) return 'grid items-start gap-5 sm:grid-cols-2'
  // Five OpenCode subscriptions become 3 + 2 instead of one orphan card.
  return 'grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-3'
}

function spendSeverity(ratio: number | null): Severity | null {
  if (ratio == null) return null
  if (ratio >= 0.95) return 2
  if (ratio >= 0.8) return 1
  return 0
}

function coreSubscription(subscription: ProviderSubscription): boolean {
  const hasData =
    subscription.quotas.length > 0 ||
    subscription.spendBuckets.length > 0 ||
    subscription.acu.length > 0 ||
    subscription.acuCycle != null ||
    subscription.credits.length > 0 ||
    subscription.monthlyCostUsd != null
  if (hasData) return true
  // A provider-level collection entry has no subscription label. The provider
  // header already shows that aggregate; do not create an empty phantom card.
  return subscription.collection != null && subscription.subscription !== 'Abonnement inconnu'
}

function poolWindowLabel(window: QuotaWindow) {
  if (window === 'rolling') return '5 h'
  return window === 'weekly' ? 'Hebdo' : quotaWindowLabel(window)
}

function SubscriptionDetails({
  subscription,
  weightStale,
}: {
  subscription: ProviderSubscription
  weightStale: boolean
}) {
  const grouped = normalizeProvider(subscription.provider) === 'antigravity'
  const totalAcu = subscription.acu.find((acu) => acu.product === 'all')
  const otherAcu = subscription.acu.filter((acu) => acu.product !== 'all')
  // Total, included and API share one monthly billing cycle. Keep the exact
  // reset once, on the first monthly row, instead of repeating it three times.
  const monthlyResetQuota = subscription.quotas.find(
    (quota) => quota.window === 'monthly' && quota.resetAt != null,
  )?.quota

  return (
    <div className="bg-surface-raised min-w-0 border-t px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-muted-foreground text-xs" suppressHydrationWarning>
          {collectionDetail(subscription.collection)}
        </span>
        {subscription.endsAt ? (
          <span className="text-warning text-xs font-medium">
            Résilié · Fin d’accès le {formatParisDateTime(subscription.endsAt)}
          </span>
        ) : null}
      </div>

      {subscription.quotas.length > 0 ? (
        <div className={cn('mt-4', detailGridClass(subscription.quotas.length))}>
          {subscription.quotas.map((quota) => (
            <QuotaBar
              key={`${quota.window}-${quota.quota}-${quota.resetAt ?? 'none'}`}
              label={`${grouped ? poolWindowLabel(quota.window) : quotaWindowLabel(quota.window)} · ${quotaLabel(quota.quota)}`}
              disabled={quota.disabled}
              hint={
                grouped && quota.usedRatio != null
                  ? `Reste : ${formatPercent(1 - quota.usedRatio)}`
                  : undefined
              }
              window={quota.window}
              usedRatio={quota.usedRatio}
              elapsedRatio={quota.elapsedRatio}
              severity={quota.severity}
              dryDays={quota.dryDays}
              resetAt={
                quota.window === 'monthly' &&
                (quota.quota !== monthlyResetQuota || subscription.endsAt != null)
                  ? null
                  : quota.resetAt
              }
              provider={subscription.provider}
            />
          ))}
        </div>
      ) : null}

      {subscription.credits.length > 0 ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {subscription.credits.map((credit) => (
            <div key={credit.kind}>
              <p className="text-sm font-medium">{quotaLabel(credit.kind)}</p>
              <p className="tnum mt-0.5 text-sm font-semibold">
                {credit.balanceUsd != null
                  ? `${formatCurrency(credit.balanceUsd)} restants`
                  : 'Solde indisponible'}
              </p>
              {credit.usedUsd != null ? (
                <p className="text-muted-foreground mt-0.5 text-xs">
                  Cumul consommé {formatCurrency(credit.usedUsd)} — depuis l’ouverture du compte
                </p>
              ) : null}
              {credit.resetAt != null ? (
                <p suppressHydrationWarning className="text-muted-foreground mt-0.5 text-xs">
                  Reset {countdown(credit.resetAt)} · {formatParisDateTime(credit.resetAt * 1000)}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {subscription.spendBuckets.length > 0 ? (
        <div className="mt-4 grid gap-5 border-t pt-3 sm:grid-cols-2 lg:grid-cols-3">
          <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
            Dépenses et limites
          </p>
          {subscription.spendBuckets.map((bucket) => (
            <QuotaBar
              key={bucket.bucket}
              label={quotaLabel(bucket.bucket)}
              window="monthly"
              usedRatio={bucket.usedRatio}
              elapsedRatio={null}
              severity={spendSeverity(bucket.usedRatio)}
              dryDays={null}
              resetAt={null}
              hint={`${formatCurrency(bucket.spendUsd)} dépensés${bucket.limitUsd != null ? ` sur ${formatCurrency(bucket.limitUsd)}` : ' — limite inconnue'}`}
              provider={subscription.provider}
              thresholds={{ warn: 0.8, critical: 0.95 }}
            />
          ))}
        </div>
      ) : null}

      {subscription.acu.length > 0 || subscription.acuCycle ? (
        <div className="mt-4 border-t pt-3">
          <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
            Consommation ACU
          </p>
          {totalAcu ? (
            <p className="tnum mt-1.5 text-sm font-semibold">
              {formatDecimal(totalAcu.consumed)} ACU au total
            </p>
          ) : (
            <p className="text-muted-foreground mt-1.5 text-xs">Total ACU non publié.</p>
          )}
          {subscription.acuCycle ? (
            <div className="text-muted-foreground mt-1.5 space-y-0.5 text-xs">
              <p suppressHydrationWarning>
                Cycle ACU :{' '}
                {subscription.acuCycle.startAt != null
                  ? formatParisDateTime(subscription.acuCycle.startAt * 1000)
                  : 'début inconnu'}{' '}
                →{' '}
                {subscription.acuCycle.resetAt != null
                  ? formatParisDateTime(subscription.acuCycle.resetAt * 1000)
                  : 'reset inconnu'}
              </p>
              {subscription.acuCycle.resetAt != null ? (
                <p suppressHydrationWarning className="text-foreground font-medium">
                  Reset ACU {countdown(subscription.acuCycle.resetAt)}
                </p>
              ) : null}
            </div>
          ) : null}
          {otherAcu.length > 0 ? (
            <details className="mt-2">
              <summary className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center text-xs font-medium sm:min-h-6">
                Détail par produit
              </summary>
              <ul className="text-muted-foreground mt-1 space-y-0.5 text-xs">
                {otherAcu.map((acu) => (
                  <li key={acu.product} className="flex justify-between gap-2">
                    <span>{acu.product}</span>
                    <span className="tnum text-foreground">{formatNumber(acu.consumed)} ACU</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      {subscription.weights.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <KeyRound className="text-muted-foreground size-3.5" aria-hidden="true" />
            <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
              Clés OpenCode · poids
            </p>
            {weightStale ? <Badge variant="warning">Dernier connu</Badge> : null}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
            {subscription.weights.map((weight) => (
              <li
                key={`${weight.provider}-${weight.key}`}
                className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-xs"
              >
                <span className="min-w-0 font-mono text-[11px] break-all">{weight.key}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="tnum font-semibold">{formatWeight(weight.weight)}</span>
                  {weight.weight === 0 ? <Badge variant="muted">zéro</Badge> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {subscription.quotas.length === 0 &&
      subscription.spendBuckets.length === 0 &&
      subscription.acu.length === 0 &&
      subscription.credits.length === 0 &&
      subscription.weights.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-xs">
          {grouped && !subscription.collection?.lastSuccessAt
            ? 'Aucun relevé reçu. Vérifiez que la CLI Antigravity est connectée au compte Google sur le serveur de collecte.'
            : 'Aucune métrique pour cet abonnement.'}
        </p>
      ) : null}
    </div>
  )
}

function weightFreshnessLine(overview: SubscriptionsOverview): string {
  if (overview.weights.length === 0) {
    return 'Aucun poids Bifrost reçu par la collecte des poids.'
  }
  const status = overview.weightStatus
  const observed =
    status.lastObservationAt != null
      ? `observation ${relativeSince(status.lastObservationAt * 1000)}`
      : 'observation non horodatée'
  if (status.success === false) return `Poids : dernier connu, lecture en échec · ${observed}`
  if (status.stale) return `Poids : dernier connu · ${observed}`
  if (status.success === true) return `Poids : à jour · ${observed}`
  return 'Poids : fraîcheur inconnue.'
}

function needsAttention(subscription: ProviderSubscription) {
  return (
    collectionLevel(subscription.collection) !== 'ok' ||
    subscription.endsAt != null ||
    subscription.quotas.some(
      (quota) => !quota.disabled && (quota.severity !== 0 || (quota.usedRatio ?? 0) >= 1),
    ) ||
    subscription.spendBuckets.some((bucket) => (bucket.usedRatio ?? 0) >= 0.8) ||
    subscription.credits.some((credit) => credit.balanceUsd == null || credit.balanceUsd <= 0)
  )
}

function primaryQuota(quotas: SubscriptionQuota[], window: QuotaWindow) {
  const matching = quotas.filter((quota) => quota.window === window)
  return matching.find((quota) => quota.quota === 'total') ?? pickWeakestQuota(matching)?.quota
}

function accountColumns(subscriptions: ProviderSubscription[]) {
  const columns: {
    label: string
    meter?: boolean
    render: (subscription: ProviderSubscription, now: number) => ReactNode
  }[] = []
  const quotas = subscriptions.flatMap((subscription) => subscription.quotas)
  // Independent model pools have no account-wide total. Show both limits for
  // each pool rather than silently picking the worst pool in each window.
  if (quotas.length && normalizeProvider(subscriptions[0]?.provider) === 'antigravity') {
    for (const kind of new Set(quotas.map((quota) => quota.quota))) {
      columns.push({
        label: quotaLabel(kind),
        render(subscription, now) {
          const limits = subscription.quotas.filter((quota) => quota.quota === kind)
          if (!limits.length) return null
          return (
            <div className="space-y-3">
              {limits.map((quota) => (
                <QuotaBar
                  key={quota.window}
                  {...quota}
                  compact
                  showLabel
                  label={poolWindowLabel(quota.window)}
                  now={now}
                />
              ))}
            </div>
          )
        },
      })
    }
    return columns
  }
  for (const window of QUOTA_WINDOW_ORDER) {
    const kinds = new Set(
      quotas.filter((quota) => quota.window === window).map((quota) => quota.quota),
    )
    if (!kinds.size) continue
    const main = kinds.has('total') ? 'total' : kinds.size === 1 ? [...kinds][0] : null
    const label =
      window === 'rolling'
        ? 'Glissant · 5 h'
        : `${quotaWindowLabel(window)}${main && main !== 'total' ? ` · ${quotaLabel(main)}` : ''}`
    columns.push({
      label,
      meter: true,
      render(subscription, now) {
        const quota = primaryQuota(subscription.quotas, window)
        if (!quota) return null
        return (
          <QuotaBar
            {...quota}
            compact
            label={window === 'weekly' ? label.replace('Hebdomadaire', 'Hebdo') : label}
            resetAt={
              window === 'monthly' && subscription.endsAt
                ? Date.parse(subscription.endsAt) / 1000
                : quota.resetAt
            }
            now={now}
          />
        )
      },
    })
  }
  if (subscriptions.some((row) => row.weights.length)) {
    columns.push({
      label: 'Poids Bifrost',
      render: ({ weights }) =>
        weights.length ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <KeyRound aria-hidden="true" className="text-muted-foreground size-3.5" />
            {weights.map((weight) => formatWeight(weight.weight)).join(' · ')}
          </span>
        ) : null,
    })
  }
  if (subscriptions.some((row) => row.acu.length)) {
    columns.push({
      label: 'Consommation ACU',
      render: ({ acu }) => formatDecimal(acu.find((item) => item.product === 'all')?.consumed),
    })
  }
  const creditKinds = new Set(
    subscriptions.flatMap((row) => row.credits.map((credit) => credit.kind)),
  )
  for (const kind of creditKinds) {
    columns.push({
      label: quotaLabel(kind),
      render: ({ credits }) =>
        formatCurrency(credits.find((credit) => credit.kind === kind)?.balanceUsd),
    })
  }
  if (subscriptions.some((row) => row.spendBuckets.length)) {
    columns.push({
      label: 'Dépenses',
      render: ({ spendBuckets }) =>
        spendBuckets.length
          ? formatCurrency(spendBuckets.reduce((sum, bucket) => sum + bucket.spendUsd, 0))
          : null,
    })
  }
  if (!columns.length) {
    columns.push({
      label: 'Dernière collecte',
      render: ({ collection }) =>
        collection?.lastSuccessAt ? formatParisDateTime(collection.lastSuccessAt * 1000) : null,
    })
  }
  return columns
}

function SubscriptionRow({
  subscription,
  columns,
  weightStale,
  now,
}: {
  subscription: ProviderSubscription
  columns: ReturnType<typeof accountColumns>
  weightStale: boolean
  now: number
}) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const status = collectionBadge(subscription.collection)
  const name = subscriptionDisplayName(subscription.provider, subscription.subscription)
  const fullName = `${providerLabel(subscription.provider)} · ${name}`
  const grouped = normalizeProvider(subscription.provider) === 'antigravity'
  const extraRisk = grouped
    ? []
    : subscription.quotas.filter(
        (quota) =>
          (quota.severity === 1 || quota.severity === 2 || (quota.usedRatio ?? 0) >= 1) &&
          primaryQuota(subscription.quotas, quota.window) !== quota,
      )
  return (
    <div
      data-subscription={subscription.subscription}
      data-collection={collectionLevel(subscription.collection)}
    >
      <div
        className={cn(
          'subscription-row hover:bg-surface-raised relative items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors sm:gap-x-6 sm:px-6 lg:py-3.5 xl:gap-x-9',
          expanded && 'bg-surface-raised',
        )}
      >
        <div className="col-span-2 flex min-w-0 items-center justify-between gap-2 pr-7 lg:col-span-1 lg:block lg:pr-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold wrap-anywhere">{name}</h3>
            {grouped && subscription.quotas.length > 0 && (
              <p className="text-muted-foreground mt-0.5 text-xs">Part consommée</p>
            )}
            {subscription.monthlyCostUsd != null && (
              <p className="text-muted-foreground tnum mt-0.5 text-xs">
                {formatCurrency(subscription.monthlyCostUsd)} / mois
              </p>
            )}
            {subscription.endsAt && (
              <p className="text-warning mt-0.5 text-xs font-medium">
                Fin le{' '}
                <time dateTime={subscription.endsAt}>{formatParisDate(subscription.endsAt)}</time>
              </p>
            )}
            {extraRisk.length > 0 && (
              <p className="text-warning mt-0.5 text-xs font-medium">
                {extraRisk.map((quota) => quotaLabel(quota.quota)).join(', ')} sous tension
              </p>
            )}
          </div>
          <span
            className={cn(
              'shrink-0 text-xs lg:hidden',
              status.tone === 'success'
                ? 'text-success'
                : status.tone === 'danger'
                  ? 'text-danger'
                  : status.tone === 'muted'
                    ? 'text-muted-foreground'
                    : 'text-warning',
            )}
          >
            {status.label}
          </span>
        </div>
        {columns.map(({ label, render, meter }) => {
          const cell = render(subscription, now)
          return (
            <div
              key={label}
              className={cn(
                'tnum min-w-0 text-[13px] font-medium',
                columns.length === 1 && 'col-span-2 lg:col-span-1',
              )}
              aria-label={label}
              role="group"
            >
              {(!meter || !cell) && (
                <p className="text-muted-foreground mb-1 text-xs font-normal lg:hidden">{label}</p>
              )}
              {cell ?? <span className="text-muted-foreground">—</span>}
            </div>
          )
        })}
        <div className="hidden lg:block">
          <Badge variant={status.tone}>
            <status.Icon aria-hidden="true" />
            {status.label}
          </Badge>
        </div>
        <button
          type="button"
          aria-label={`Détails · ${fullName}`}
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="text-muted-foreground focus-visible:ring-ring absolute inset-0 flex items-start justify-end pt-[18px] pr-4 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:pr-6 lg:items-center lg:pt-0 lg:pr-7"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 transition-transform', expanded && 'rotate-180')}
          />
        </button>
      </div>
      <div id={id} hidden={!expanded}>
        {expanded && <SubscriptionDetails subscription={subscription} weightStale={weightStale} />}
      </div>
    </div>
  )
}

function ProviderCard({
  group,
  overview,
  watchOnly,
}: {
  group: ProviderGroup
  overview: SubscriptionsOverview
  watchOnly: boolean
}) {
  const status = collectionBadge(group.collection)
  const weightStale =
    group.weights.length > 0 &&
    (overview.weightStatus.stale || overview.weightStatus.success === false)
  const subscriptions = group.subscriptions.filter(coreSubscription)
  const visibleSubscriptions = watchOnly ? subscriptions.filter(needsAttention) : subscriptions
  const columns = accountColumns(subscriptions)
  const detachedWeights =
    group.slug === 'opencode'
      ? group.weights.filter(
          (weight) =>
            !subscriptions.some(
              (subscription) =>
                subscriptionJoinKey(subscription.provider, subscription.subscription) ===
                subscriptionJoinKey(weight.provider, weight.subscription),
            ),
        )
      : []

  if (watchOnly && !visibleSubscriptions.length) return null

  return (
    <Card
      className="min-w-0 overflow-hidden"
      style={{ '--columns': columns.length } as CSSProperties}
    >
      <div className="relative flex min-h-14 flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3 pr-14 sm:px-6 sm:py-4 sm:pr-16">
        <h2 className="flex items-center gap-2.5 text-[17px] font-semibold tracking-tight">
          <ProviderMark slug={group.slug} />
          {group.meta.name}
          <span className="bg-muted text-muted-foreground tnum rounded-md px-2 py-0.5 text-xs font-medium">
            {visibleSubscriptions.length}
          </span>
        </h2>
        {weightStale && <Badge variant="warning">Poids : dernier connu</Badge>}
        <div className="ml-auto hidden items-center gap-2 sm:flex">
          {status.tone !== 'success' && (
            <Badge variant={status.tone}>
              <status.Icon aria-hidden="true" />
              {status.label}
            </Badge>
          )}
        </div>
        <details className="group w-full not-open:contents">
          <summary
            className="text-muted-foreground hover:bg-muted group-open:bg-accent group-open:text-primary absolute top-2 right-2 flex size-10 items-center justify-center rounded-md sm:top-[10px] sm:right-4"
            aria-label={`Informations sur ${group.meta.name}`}
          >
            <Info className="size-4" aria-hidden="true" />
          </summary>
          <div className="text-muted-foreground w-full space-y-1 text-xs leading-relaxed">
            <p>{group.meta.description}</p>
            <p suppressHydrationWarning>
              {status.label} · {collectionDetail(group.collection)}
            </p>
            <p>{providerQuotaHint(subscriptions)}</p>
            <p>{quotaWindowLine(subscriptions)}</p>
            {group.slug === 'opencode' && (
              <p suppressHydrationWarning>{weightFreshnessLine(overview)}</p>
            )}
          </div>
        </details>
      </div>
      {visibleSubscriptions.length > 0 ? (
        <div className="divide-y">
          <div className="subscription-row bg-surface-raised text-muted-foreground hidden items-center gap-x-6 border-t px-6 py-2.5 text-xs font-medium lg:grid xl:gap-x-9">
            <span>Compte</span>
            {columns.map(({ label }) => (
              <span key={label}>{label}</span>
            ))}
            <span>État de la collecte</span>
          </div>
          {visibleSubscriptions.map((subscription) => (
            <SubscriptionRow
              key={`${subscription.provider}-${subscription.subscription}`}
              subscription={subscription}
              weightStale={weightStale}
              columns={columns}
              now={Date.parse(overview.fetchedAt)}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="Aucun abonnement"
          description={`Aucune série de quota, coût ou poids pour ${group.meta.name}.`}
          className="py-6"
        />
      )}

      {detachedWeights.length > 0 ? (
        <details className="border-t px-4 py-2 sm:px-6">
          <summary className="text-muted-foreground hover:text-foreground inline-flex min-h-9 items-center text-xs font-medium sm:min-h-6">
            {detachedWeights.length} clé{detachedWeights.length > 1 ? 's' : ''} de poids sans
            abonnement
          </summary>
          <ul className="mt-2 space-y-1 text-xs">
            {detachedWeights.map((weight) => (
              <li
                key={`${weight.provider}-${weight.subscription}-${weight.key}`}
                className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1"
              >
                <span className="min-w-0 font-mono text-[11px] break-all">
                  {weight.key}
                  <span className="text-muted-foreground block font-sans">
                    {providerLabel(weight.provider)} ·{' '}
                    {subscriptionDisplayName(weight.provider, weight.subscription)}
                  </span>
                </span>
                <span className="tnum shrink-0 font-semibold">{formatWeight(weight.weight)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  )
}

export function ProviderList({
  groups,
  overview,
}: {
  groups: ProviderGroup[]
  overview: SubscriptionsOverview
}) {
  const [watchOnly, setWatchOnly] = useState(false)
  const accounts = groups.flatMap((group) => group.subscriptions.filter(coreSubscription))
  const watching = accounts.filter(needsAttention).length
  if (!groups.length) return null
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xl font-semibold tracking-[-0.035em]">Fournisseurs</p>
        <div
          className="bg-card flex items-center gap-0.5 rounded-md border p-[3px] shadow-xs"
          role="group"
          aria-label="Filtrer les comptes"
        >
          {[false, true].map((watch) => (
            <button
              type="button"
              key={String(watch)}
              onClick={() => setWatchOnly(watch)}
              aria-pressed={watchOnly === watch}
              className="text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-xs font-medium transition-colors sm:text-[13px]"
            >
              {watch && <ListFilter className="size-3.5" aria-hidden="true" />}
              {watch ? 'À surveiller' : 'Tous les comptes'}
              <span className="tnum">{watch ? watching : accounts.length}</span>
            </button>
          ))}
        </div>
      </div>
      {watchOnly && !watching && (
        <EmptyState
          title="Aucun compte à surveiller"
          description="Aucune alerte de quota, de collecte ou de fin d’accès."
          icon={CircleCheck}
        />
      )}
      {groups.map((group) => (
        <ProviderCard key={group.slug} group={group} overview={overview} watchOnly={watchOnly} />
      ))}
    </div>
  )
}
