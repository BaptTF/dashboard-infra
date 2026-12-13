import { validDay } from './dates'
import { subscriptionDisplayName } from './providers'
import type {
  BillingCharge,
  BillingMonthly,
  BillingQuality,
  BillingRate,
  BillingSource,
  MetricSample,
} from './types'

const LABEL = /^[a-z0-9][a-z0-9_-]{0,62}$/
const CURRENCY = /^[A-Z]{3}$/
const QUALITIES = new Set<BillingQuality>(['declared', 'invoice', 'estimate'])

/** Drop scrape identity so two Prometheus replicas collapse before comparison. */
export const BILLING_DEDUPE = `max without (prometheus_replica, instance, pod, endpoint, service, namespace, container, job)`
/** Same collapse, but a single failing replica wins so an outage is never hidden. */
export const BILLING_DEDUPE_MIN = `min without (prometheus_replica, instance, pod, endpoint, service, namespace, container, job)`

export const BILLING_METRICS = {
  charge: 'billing_charge_amount',
  monthly: 'billing_monthly_amount',
  fx: 'billing_fx_eur',
  success: 'billing_collection_success',
  partial: 'billing_collection_partial',
  lastSuccess: 'billing_collection_last_success_timestamp_seconds',
} as const

/**
 * Fixed PromQL only. Each query targets one documented metric and never takes
 * text from the browser. The monthly gauge is queried apart from the charges
 * so a total cannot add the current price on top of the period that already
 * contains it.
 */
export function buildBillingQueries(): Record<keyof typeof BILLING_METRICS, string> {
  const m = BILLING_METRICS
  return {
    charge: `${BILLING_DEDUPE}(${m.charge})`,
    monthly: `${BILLING_DEDUPE}(${m.monthly})`,
    fx: `${BILLING_DEDUPE}(${m.fx})`,
    success: `${BILLING_DEDUPE_MIN}(${m.success})`,
    partial: `${BILLING_DEDUPE}(${m.partial})`,
    lastSuccess: `${BILLING_DEDUPE}(${m.lastSuccess})`,
  }
}

export function billingProviderLabel(provider: string): string {
  switch (provider) {
    case 'contabo':
      return 'Contabo'
    case 'cloudflare':
      return 'Cloudflare'
    case 'hetzner':
      return 'Hetzner'
    case 'opencode':
      return 'OpenCode'
    case 'vercel':
      return 'Vercel'
    case 'antigravity':
      return 'Antigravity'
    case 'declared':
      return 'Relevé déclaré'
    default:
      return provider.trim() || 'Fournisseur inconnu'
  }
}

/** Display-only. Raw Prometheus labels stay unchanged. */
export function billingAccountLabel(provider: string, account: string): string {
  if (provider === 'opencode' || provider === 'antigravity')
    return subscriptionDisplayName(provider, account)
  switch (account) {
    case 'vps':
      return 'VPS'
    case 'main':
      return 'Principal'
    case 'cloud':
      return 'Cloud'
    case 'ledger':
      return 'Relevé'
    case 'team':
      return 'Équipe'
    default:
      return account.trim() || 'Compte inconnu'
  }
}

export function billingQualityLabel(quality: BillingQuality): string {
  switch (quality) {
    case 'declared':
      return 'Déclaré'
    case 'invoice':
      return 'Facture'
    case 'estimate':
      return 'Estimation'
  }
}

/** Cloudflare publishes invoices, and each one is the yearly DNS bill. */
export function isAnnualProvider(provider: string): boolean {
  return provider === 'cloudflare'
}

export function billingItemLabel(item: string): string {
  switch (item) {
    case 'vps':
      return 'VPS'
    case 'go':
      return 'Go'
    case 'invoice':
      return 'Facture'
    case 'server':
      return 'Serveur'
    case 'volume':
      return 'Volume'
    case 'primary_ip':
      return 'IP primaire'
    case 'floating_ip':
      return 'IP flottante'
    case 'load_balancer':
      return 'Load balancer'
    case 'storage_box':
      return 'Storage Box'
    default:
      return item
  }
}

/** Cloudflare's invoice line is the DNS renewal, not a generic invoice. */
export function billingChargeItemLabel(provider: string, item: string): string {
  if (isAnnualProvider(provider)) return 'DNS'
  return billingItemLabel(item)
}

function field(sample: MetricSample, name: string): string {
  return (sample.labels[name] ?? '').trim()
}

export function billingRole(value: unknown): string | null {
  return typeof value === 'string' && LABEL.test(value) ? value : null
}

/** Declared labels are chosen by us. A long digit run is an instance id. */
function declaredRole(value: string): string | null {
  const parsed = billingRole(value)
  if (!parsed || /[0-9]{5,}/.test(parsed)) return null
  return parsed
}

function money(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? value : null
}

function quality(value: string): BillingQuality | null {
  return QUALITIES.has(value as BillingQuality) ? (value as BillingQuality) : null
}

export function assembleCharges(samples: MetricSample[]): BillingCharge[] {
  const seen = new Map<string, BillingCharge>()
  for (const sample of samples) {
    const kind = quality(field(sample, 'quality'))
    const identify = kind === 'declared' ? declaredRole : billingRole
    const provider = identify(field(sample, 'provider'))
    const account = identify(field(sample, 'account'))
    const item = identify(field(sample, 'item'))
    const resource = identify(field(sample, 'resource'))
    const currency = field(sample, 'currency')
    const periodStart = field(sample, 'period_start')
    const periodEnd = field(sample, 'period_end')
    const amount = money(sample.value)
    if (
      !provider ||
      !account ||
      !item ||
      !resource ||
      !CURRENCY.test(currency) ||
      !kind ||
      !validDay(periodStart) ||
      !validDay(periodEnd) ||
      periodStart > periodEnd ||
      amount == null
    ) {
      continue
    }
    const charge: BillingCharge = {
      provider,
      account,
      item,
      resource,
      currency,
      quality: kind,
      periodStart,
      periodEnd,
      amount,
    }
    const key = [provider, account, item, resource, currency, kind, periodStart, periodEnd].join(
      '\u0000',
    )
    const previous = seen.get(key)
    if (!previous || charge.amount > previous.amount) seen.set(key, charge)
  }
  return [...seen.values()].sort(compareCharges)
}

export function assembleMonthly(samples: MetricSample[]): BillingMonthly[] {
  const seen = new Map<string, BillingMonthly>()
  for (const sample of samples) {
    const kind = quality(field(sample, 'quality'))
    const identify = kind === 'declared' ? declaredRole : billingRole
    const provider = identify(field(sample, 'provider'))
    const account = identify(field(sample, 'account'))
    const item = identify(field(sample, 'item'))
    const resource = identify(field(sample, 'resource'))
    const currency = field(sample, 'currency')
    const amount = money(sample.value)
    if (
      !provider ||
      !account ||
      !item ||
      !resource ||
      !CURRENCY.test(currency) ||
      !kind ||
      amount == null
    ) {
      continue
    }
    const row: BillingMonthly = {
      provider,
      account,
      item,
      resource,
      currency,
      quality: kind,
      amount,
    }
    const key = [provider, account, item, resource, currency, kind].join('\u0000')
    const previous = seen.get(key)
    if (!previous || row.amount > previous.amount) seen.set(key, row)
  }
  return [...seen.values()].sort(compareMonthly)
}

export function assembleRates(samples: MetricSample[]): BillingRate[] {
  const seen = new Map<string, number>()
  for (const sample of samples) {
    const currency = field(sample, 'currency')
    if (currency === 'EUR' || !CURRENCY.test(currency) || !Number.isFinite(sample.value)) continue
    if (sample.value <= 0) continue
    seen.set(currency, sample.value)
  }
  return [...seen.entries()]
    .map(([currency, eur]) => ({ currency, eur }))
    .sort((a, b) => a.currency.localeCompare(b.currency))
}

export function assembleSources(
  success: MetricSample[],
  partial: MetricSample[],
  lastSuccess: MetricSample[],
  now: Date,
  staleSeconds: number,
): BillingSource[] {
  const partialByKey = new Map(partial.map((sample) => [sourceKey(sample), sample.value > 0]))
  const lastByKey = new Map(
    lastSuccess.map((sample) => [sourceKey(sample), sample.value > 0 ? sample.value : null]),
  )
  const seen = new Map<string, BillingSource>()
  for (const sample of success) {
    const provider = billingRole(field(sample, 'provider'))
    const account = billingRole(field(sample, 'account'))
    if (!provider || !account) continue
    const key = `${provider}\u0000${account}`
    const last = lastByKey.get(key) ?? null
    const ok = sample.value >= 1
    const age = last == null ? Number.POSITIVE_INFINITY : now.getTime() / 1000 - last
    seen.set(key, {
      provider,
      account,
      success: ok,
      partial: partialByKey.get(key) ?? false,
      lastSuccessAt: last,
      stale: !ok || age > staleSeconds,
    })
  }
  return [...seen.values()].sort(
    (a, b) =>
      billingProviderLabel(a.provider).localeCompare(billingProviderLabel(b.provider), 'fr') ||
      a.account.localeCompare(b.account, 'fr'),
  )
}

export interface BillingMonthTotal {
  /** `YYYY-MM` of the charge end date. A charge belongs to that month. */
  month: string
  totals: MoneyTotal[]
}

/**
 * Sum every charge into the calendar month of its end date, newest first.
 * The current price is not a charge and must not be passed here.
 */
export function chargesByMonth(charges: BillingCharge[]): BillingMonthTotal[] {
  return [...chargesByPeriod(charges, 'periodEnd', 7)]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, bucket]) => ({ month, totals: totalsByCurrency(bucket) }))
}

export function chargesByPeriod(
  charges: BillingCharge[],
  field: 'periodStart' | 'periodEnd',
  length: 4 | 7,
) {
  const rows = new Map<string, BillingCharge[]>()
  for (const charge of charges) {
    const date = charge[field]
    if (!validDay(date)) continue
    const period = date.slice(0, length)
    const bucket = rows.get(period) ?? []
    bucket.push(charge)
    rows.set(period, bucket)
  }
  return rows
}

const monthLabel = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** `2026-11` becomes `novembre 2026`. An unreadable key is returned as-is. */
export function formatBillingMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (!match) return month
  const year = Number(match[1])
  const mon = Number(match[2])
  if (mon < 1 || mon > 12) return month
  return monthLabel.format(new Date(Date.UTC(year, mon - 1, 1)))
}

export interface MoneyTotal {
  currency: string
  amount: number
}

/**
 * Latest invoice of a yearly service, one row per account and currency.
 * Older renewals stay in the charge list. The amount is the price in force,
 * not the sum of every year.
 */
export function annualCharges(charges: BillingCharge[]): BillingCharge[] {
  const latest = new Map<string, BillingCharge>()
  for (const charge of charges) {
    if (!isAnnualProvider(charge.provider)) continue
    const key = `${charge.provider}\0${charge.account}\0${charge.currency}`
    const prev = latest.get(key)
    if (!prev || charge.periodEnd > prev.periodEnd) latest.set(key, charge)
  }
  return [...latest.values()].sort(
    (a, b) =>
      a.provider.localeCompare(b.provider) ||
      a.account.localeCompare(b.account) ||
      a.currency.localeCompare(b.currency),
  )
}

/**
 * Charges for an account that has no current monthly price and is not a
 * yearly bill. A top-up lands here. A Hetzner invoice does not: the account
 * already has a catalog price, even when the invoice line and the catalog
 * line are not the same item. Cloudflare DNS is yearly, so it stays out.
 */
export function oneTimeCharges(
  charges: BillingCharge[],
  monthly: BillingMonthly[],
): BillingCharge[] {
  const recurring = new Set(monthly.map((row) => `${row.provider}\0${row.account}`))
  return charges.filter(
    (charge) =>
      !charge.recurring &&
      !isAnnualProvider(charge.provider) &&
      !recurring.has(`${charge.provider}\0${charge.account}`),
  )
}

export function totalsByCurrency(rows: { currency: string; amount: number }[]): MoneyTotal[] {
  const sums = new Map<string, number>()
  for (const row of rows) {
    if (!CURRENCY.test(row.currency) || !Number.isFinite(row.amount) || row.amount <= 0) continue
    sums.set(row.currency, (sums.get(row.currency) ?? 0) + Math.round(row.amount * 100))
  }
  return [...sums.entries()]
    .map(([currency, cents]) => ({ currency, amount: cents / 100 }))
    .sort(
      (a, b) =>
        currencyRank(a.currency) - currencyRank(b.currency) || a.currency.localeCompare(b.currency),
    )
}

/** Euro equivalent of one amount when a declared rate exists. EUR needs none. */
export function eurosEquivalent(
  amount: number,
  currency: string,
  rates: BillingRate[],
): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  if (currency === 'EUR') return amount
  const rate = rates.find((entry) => entry.currency === currency)
  if (!rate || rate.eur <= 0) return null
  return amount * rate.eur
}

function currencyRank(currency: string): number {
  return currency === 'EUR' ? 0 : 1
}

function sourceKey(sample: MetricSample): string {
  return `${field(sample, 'provider')}\u0000${field(sample, 'account')}`
}

function compareCharges(a: BillingCharge, b: BillingCharge): number {
  return (
    b.periodEnd.localeCompare(a.periodEnd) ||
    billingProviderLabel(a.provider).localeCompare(billingProviderLabel(b.provider), 'fr') ||
    a.account.localeCompare(b.account, 'fr') ||
    a.item.localeCompare(b.item, 'fr')
  )
}

function compareMonthly(a: BillingMonthly, b: BillingMonthly): number {
  return (
    billingProviderLabel(a.provider).localeCompare(billingProviderLabel(b.provider), 'fr') ||
    a.account.localeCompare(b.account, 'fr') ||
    a.item.localeCompare(b.item, 'fr')
  )
}
