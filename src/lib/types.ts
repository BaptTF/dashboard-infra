export type QuotaWindow = 'monthly' | 'weekly' | 'rolling' | 'daily'
/** Same calendar vocabulary as the consumption page. */
export type HistoryRange = SpendWindow
export type SpendWindow =
  'today' | 'yesterday' | '7d' | '30d' | '1m' | 'last-month' | '3m' | '6m' | '1y' | 'all' | 'custom'
export type SpendGranularity = '15min' | 'hour' | '6h' | '12h' | 'day'
export interface CalendarDates {
  from?: string
  to?: string
}
export interface Period extends CalendarDates {
  range: SpendWindow
}
export type Severity = 0 | 1 | 2

export interface MetricSample {
  labels: Record<string, string>
  value: number
}

export interface MetricPoint {
  timestamp: number
  value: number
}

export interface MetricSeries {
  labels: Record<string, string>
  points: MetricPoint[]
}

export interface SubscriptionQuota {
  provider: string
  subscription: string
  window: QuotaWindow
  quota: string
  disabled?: boolean
  usedRatio: number | null
  resetAt: number | null
  elapsedRatio: number | null
  dryDays: number | null
  severity: Severity | null
}

export interface SubscriptionCost {
  provider: string
  subscription: string
  monthlyCostUsd: number
}

export interface SpendBucket {
  provider: string
  subscription: string
  bucket: string
  spendUsd: number
  limitUsd: number | null
  usedRatio: number | null
}

export interface AcuUsage {
  provider: string
  subscription: string
  product: string
  consumed: number
}

export interface AcuCycle {
  provider: string
  subscription: string
  startAt: number | null
  resetAt: number | null
}

/** Remaining wallet. usedUsd is lifetime consumption when the exporter publishes it. */
export interface CreditBalance {
  provider: string
  subscription: string
  kind: string
  balanceUsd: number | null
  usedUsd: number | null
  resetAt: number | null
}

export interface KeyWeight {
  provider: string
  subscription: string
  key: string
  weight: number
}

export interface CollectionStatus {
  provider: string
  /** Subscription label exactly as published; collection health is per subscription. */
  subscription: string
  success: boolean | null
  partial: boolean | null
  lastSuccessAt: number | null
  durationSeconds: number | null
  stale: boolean
}

export interface WeightStatus {
  success: boolean | null
  lastObservationAt: number | null
  stale: boolean
  thresholdSeconds: number
}

export interface SubscriptionsOverview {
  configured: boolean
  mockMode: boolean
  fetchedAt: string
  quotas: SubscriptionQuota[]
  costs: SubscriptionCost[]
  spendBuckets: SpendBucket[]
  acu: AcuUsage[]
  acuCycles: AcuCycle[]
  credits: CreditBalance[]
  endDates: Record<string, string>
  weights: KeyWeight[]
  collection: CollectionStatus[]
  weightStatus: WeightStatus
  errors: Record<string, string>
}

export interface QuotaHistorySeries {
  provider: string
  subscription: string
  window: QuotaWindow
  quota: string
  points: MetricPoint[]
}

export interface QuotaHistory {
  configured: boolean
  mockMode: boolean
  from: string
  to: string
  stepSeconds: number
  window: QuotaWindow
  series: QuotaHistorySeries[]
  firstSampleAt: string | null
  error?: string
}

export interface Totals {
  tokensIn: number
  tokensOut: number
  cacheRead: number
}

export type SpendOrigin = 'bifrost' | 'hermes'

export interface PersonSpend extends Totals {
  virtualKey: string
  origin: SpendOrigin
  providers: ProviderSpend[]
}

export interface ProviderSpend extends Totals {
  provider: string
  models: ModelSpend[]
}

export interface ModelSpend extends Totals {
  model: string
}

export interface LeoTotals {
  tokensIn: number
  tokensOut: number
  cacheRead: number
  cacheWrite: number
  sessions: number
}

export interface LeoUser extends LeoTotals {
  user: string
  source: string
  providers: LeoProvider[]
}

export interface LeoProvider extends LeoTotals {
  provider: string
  models: LeoModel[]
}

export interface LeoModel extends LeoTotals {
  model: string
}

export interface SpendReport {
  configured: boolean
  mockMode: boolean
  fetchedAt: string
  from: string
  window: SpendWindow
  windowLabel: string
  hermesError?: string
  error?: string
  people: PersonSpend[]
  leo: LeoUser[]
  leoOther: LeoUser | null
  lea: LeoUser[]
  leaOther: LeoUser | null
}

export interface SpendPersonDailySeries {
  virtualKey: string
  points: MetricPoint[]
}

/** One key's cost on one provider, same buckets as the key curve. */
export interface SpendProviderSlice {
  virtualKey: string
  provider: string
  model: string
  points: MetricPoint[]
}

export interface SpendHistory {
  unit: 'tokens'
  configured: boolean
  mockMode: boolean
  from: string
  to: string
  stepSeconds: number
  granularity: SpendGranularity
  window: SpendWindow
  series: SpendPersonDailySeries[]
  /** Per key and provider, so the curve can follow the grouping control. */
  providerSlices: SpendProviderSlice[]
  firstSampleAt: string | null
  error?: string
}

export type SpendDashboard = SpendReport & { history: SpendHistory }

export type BillingQuality = 'declared' | 'invoice' | 'estimate'

export interface BillingCharge {
  provider: string
  account: string
  recurring?: boolean
  item: string
  resource: string
  currency: string
  quality: BillingQuality
  periodStart: string
  periodEnd: string
  amount: number
}

export interface BillingMonthly {
  provider: string
  account: string
  endsAt?: string | null
  item: string
  resource: string
  currency: string
  quality: BillingQuality
  amount: number
}

export interface BillingRate {
  currency: string
  eur: number
}

export interface BillingSource {
  provider: string
  account: string
  success: boolean
  partial: boolean
  lastSuccessAt: number | null
  stale: boolean
}

export interface BillingReport {
  configured: boolean
  mockMode: boolean
  fetchedAt: string
  error?: string
  charges: BillingCharge[]
  monthly: BillingMonthly[]
  rates: BillingRate[]
  sources: BillingSource[]
}

export interface HealthResponse {
  status: 'ok'
  service: string
  version: string
  uptimeSeconds: number
  timestamp: string
}

export interface ReadinessResponse {
  status: 'ready' | 'not_ready'
  service: string
  version: string
  timestamp: string
  checks: {
    prometheus: {
      configured: boolean
      ok: boolean | null
      detail: string
      latencyMs: number | null
    }
  }
}
