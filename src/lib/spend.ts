import { normalizeSpendWindow, windowBounds } from './dates'
import type {
  CalendarDates,
  LeoModel,
  LeoProvider,
  LeoUser,
  LeoTotals,
  MetricPoint,
  MetricSample,
  MetricSeries,
  ModelSpend,
  PersonSpend,
  ProviderSpend,
  SpendGranularity,
  SpendOrigin,
  SpendPersonDailySeries,
  SpendProviderSlice,
  SpendReport,
  SpendWindow,
  Totals,
} from './types'

/**
 * Bifrost counters (cost, tokens, cache) reset when the gateway restarts.
 * increase() drops a counter that is already at its final value and never
 * moves again, so every Bifrost total is reconstructed from the raw cumulative
 * counter. Hermes window series already hold the consumption inside that span
 * and are read as the current sample. The two clocks must not be added together.
 */
export const DEDUPE = `max without (prometheus_replica, instance, pod, endpoint, service, namespace, container, job)`

/** Bounded lookback: backfill samples arrive daily, live counters every scrape. */
export const BIFROST_COUNTER_LOOKBACK = '2d'
export const HISTORY_REFERENCE_DAYS = 730

export const BIFROST_TOKEN_METRICS = [
  'bifrost_input_tokens_total',
  'bifrost_output_tokens_total',
  'bifrost_cache_read_input_tokens_total',
] as const

export function normalizeWindow(id: string | undefined): SpendWindow {
  return normalizeSpendWindow(id)
}

export function hasHermesWindow(id: SpendWindow) {
  return id === '1m' || id === '3m' || id === '6m' || id === '1y'
}

export function buildSpendQueries(id: SpendWindow): string[] {
  if (!hasHermesWindow(id)) return []
  const hermes = (metric: string, agent: 'leo' | 'lea') =>
    `${DEDUPE}(${metric}{agent="${agent}",window="${id}"})`
  return [
    hermes('hermes_window_tokens', 'leo'),
    hermes('hermes_window_sessions', 'leo'),
    hermes('hermes_window_tokens', 'lea'),
    hermes('hermes_window_sessions', 'lea'),
  ]
}

/**
 * Raw cumulative counter. The lookback keeps stale series visible between
 * samples without turning a new series into a fake spike: identity is kept per
 * key/provider/model/backfill. Cost and token counters share this query.
 */
export function buildSpendCounterQuery(
  metric: string,
  lookback = BIFROST_COUNTER_LOOKBACK,
): string {
  return `sum by (virtual_key_name, provider, model, backfill) (${DEDUPE}(last_over_time(${metric}[${lookback}])))`
}

/** Evaluations are aligned on UTC midnight, just after the 23:59 backfill sample. */
const DAY_SECONDS = 86_400

const GRANULARITY_SECONDS: Record<SpendGranularity, number> = {
  '15min': 900,
  hour: 3_600,
  '6h': 6 * 3_600,
  '12h': 12 * 3_600,
  day: DAY_SECONDS,
}

export interface SpendHistoryPlan {
  from: Date
  to: Date
  /** Periodic query start, aligned on a UTC day so every 00:00 evaluation catches 23:59 backfill. */
  queryFrom: Date
  /** Wide daily reference used only to seed a baseline before the period. */
  baselineFrom: Date
  queryStepSeconds: number
  /** Display step: one hour for 1m, 6h for 3m, 12h for 6m, one day for 1y/all. */
  stepSeconds: number
  bucketSeconds: number
  /** First bucket fully owned by the selected period, used for both curve and totals. */
  reconstructFrom: number
  granularity: SpendGranularity
}

function referenceWindowStart(now: Date): Date {
  return new Date(
    (Math.floor((now.getTime() / 1000 - HISTORY_REFERENCE_DAYS * DAY_SECONDS) / DAY_SECONDS) *
      DAY_SECONDS -
      7 * DAY_SECONDS) *
      1000,
  )
}

export function spendHistoryPlan(
  id: SpendWindow,
  now: Date,
  dates: CalendarDates = {},
): SpendHistoryPlan {
  const bounds = windowBounds(now, id, dates)
  const days = (bounds.to.getTime() - bounds.from.getTime()) / 86_400_000
  const granularity: SpendGranularity =
    id === 'today' || id === 'yesterday' || (id === 'custom' && days <= 2.1)
      ? '15min'
      : days <= 32
        ? 'hour'
        : days <= 93
          ? '6h'
          : days <= 185
            ? '12h'
            : 'day'
  const bucketSeconds = GRANULARITY_SECONDS[granularity]
  const fromSeconds = bounds.from.getTime() / 1000
  const queryFromSeconds = Math.floor(fromSeconds / DAY_SECONDS) * DAY_SECONDS
  const referenceStart = referenceWindowStart(now)
  const baselineFrom = new Date(
    Math.min(referenceStart.getTime(), (queryFromSeconds - 7 * DAY_SECONDS) * 1000),
  )
  return {
    from: bounds.from,
    to: bounds.to,
    queryFrom: new Date(queryFromSeconds * 1000),
    baselineFrom,
    queryStepSeconds: bucketSeconds,
    stepSeconds: bucketSeconds,
    bucketSeconds,
    reconstructFrom: Math.floor(fromSeconds / bucketSeconds) * bucketSeconds,
    granularity,
  }
}

/**
 * An evaluation at 00:00 UTC reads the backfill counter as it stood at 23:59
 * UTC for the day that just ended. Shift by three minutes so the chart labels
 * the consumed UTC day, never the new one. Live counters keep their own time:
 * they benefit from the finer bucket.
 */
export function spendHistoryPointTimestamp(evaluationSeconds: number): number {
  return evaluationSeconds - 180
}

export interface BifrostUsage {
  series: SpendPersonDailySeries[]
  /** Same deltas as `series`, kept per key and provider. */
  providerSlices: SpendProviderSlice[]
  /** One sample per key/provider/model, used as the Bifrost cost totals. */
  input: MetricSample[]
  output: MetricSample[]
  cache: MetricSample[]
}

/**
 * Rebuilds one Bifrost cumulative counter. Cost, input, output and cache read
 * all use it: a first sample with no baseline is the consumption since reset,
 * including a counter that never moves after that sample. increase() would
 * report that plateau as zero. The history curve still comes from the cost
 * counter only.
 *
 * - a baseline point before the period (last sample <= start) seeds the series;
 * - without a baseline, the first sample is charged from zero: a backfill's
 *   first day of activity, or a live counter's cost since its reset;
 * - a decrease is a reset (delta = current value);
 * - live deltas are bucketed at the period granularity; backfill stays daily
 *   (its real resolution) and is dated at the end of the consumed UTC day;
 * - deltas are summed by key for the key curve, by key and provider for the
 *   provider curve, and by key/provider/model for the report.
 *
 * Each series keeps its provider/model/backfill identity, so a new series that
 * appears with a high cumulative value cannot create a false drop or spike.
 * A backfill day that starts before the selected period is excluded: without
 * hourly history it cannot be split honestly between the previous and current
 * periods.
 */
function counterSamples(
  rows: MetricSeries[],
  plan: SpendHistoryPlan,
  record?: (key: string, model: string, bucket: number, delta: number) => void,
): MetricSample[] {
  const byModel = new Map<string, MetricSample>()
  const toSeconds = plan.to.getTime() / 1000
  const fromSeconds = plan.from.getTime() / 1000

  for (const row of rows) {
    const virtualKey = (row.labels.virtual_key_name ?? '').trim()
    if (!virtualKey) continue
    const provider = (row.labels.provider ?? '').trim()
    const model = (row.labels.model ?? '').trim()
    const backfill = (row.labels.backfill ?? '').trim()
    const points = row.points
      .filter(
        (point) =>
          Number.isFinite(point.timestamp) && Number.isFinite(point.value) && point.value >= 0,
      )
      .sort((a, b) => a.timestamp - b.timestamp)
    if (points.length === 0) continue

    const modelId = `${virtualKey}\u0000${provider}\u0000${model}`
    let previous: number | null = null
    for (const point of points) {
      let delta: number
      if (previous == null) {
        // No baseline: a backfill's first day or a live counter since reset.
        delta = point.value
      } else {
        delta = point.value - previous
        if (delta < 0) delta = point.value
      }
      previous = point.value
      if (delta <= 0 || point.timestamp <= fromSeconds || point.timestamp > toSeconds) continue

      // Backfill samples are daily counters dated by their consumed UTC day.
      // Do not spread a daily total over a 1h/6h/12h bucket: that would invent
      // intraday detail. Live counters keep their exact timestamp and benefit
      // from the finer bucket.
      let bucket: number
      if (backfill) {
        const consumed = spendHistoryPointTimestamp(point.timestamp)
        const dayStart = Math.floor(consumed / DAY_SECONDS) * DAY_SECONDS
        if (dayStart < fromSeconds) continue
        bucket = dayStart + DAY_SECONDS - 60
      } else {
        bucket =
          Math.floor(Math.min(point.timestamp, toSeconds - 0.001) / plan.bucketSeconds) *
          plan.bucketSeconds
        if (bucket < plan.reconstructFrom) continue
      }
      if (bucket > toSeconds) continue

      record?.(virtualKey, modelId, bucket, delta)
      const aggregate = byModel.get(modelId)
      if (aggregate) aggregate.value += delta
      else
        byModel.set(modelId, {
          labels: { virtual_key_name: virtualKey, provider, model },
          value: delta,
        })
    }
  }

  return [...byModel.values()]
}

export function reconstructBifrostUsage(
  plan: SpendHistoryPlan,
  rows: { input: MetricSeries[]; output?: MetricSeries[]; cache?: MetricSeries[] },
): BifrostUsage {
  const byKey = new Map<string, Map<number, number>>()
  const bySlice = new Map<string, Map<number, number>>()
  function record(key: string, model: string, bucket: number, delta: number) {
    addCurveDelta(byKey, key, bucket, delta)
    addCurveDelta(bySlice, model, bucket, delta)
  }
  const input = counterSamples(rows.input, plan, record)
  const output = counterSamples(rows.output ?? [], plan, record)
  const cache = counterSamples(rows.cache ?? [], plan)
  const series: SpendPersonDailySeries[] = []
  for (const [virtualKey, buckets] of byKey) {
    const points = curvePoints(buckets)
    if (points.length > 0) series.push({ virtualKey, points })
  }
  series.sort((a, b) => {
    const totalA = a.points.reduce((sum, point) => sum + point.value, 0)
    const totalB = b.points.reduce((sum, point) => sum + point.value, 0)
    return totalB - totalA || a.virtualKey.localeCompare(b.virtualKey, 'fr')
  })

  const providerSlices: SpendProviderSlice[] = []
  for (const [id, buckets] of bySlice) {
    const [virtualKey = '', provider = '', model = ''] = id.split('\u0000')
    const points = curvePoints(buckets)
    if (points.length === 0) continue
    providerSlices.push({
      virtualKey,
      provider,
      model,
      points,
    })
  }

  return { series, providerSlices, input, output, cache }
}

function addCurveDelta(
  target: Map<string, Map<number, number>>,
  id: string,
  bucket: number,
  delta: number,
) {
  let buckets = target.get(id)
  if (!buckets) {
    buckets = new Map()
    target.set(id, buckets)
  }
  buckets.set(bucket, (buckets.get(bucket) ?? 0) + delta)
}

function curvePoints(buckets: Map<number, number>): MetricPoint[] {
  return [...buckets]
    .sort((a, b) => a[0] - b[0])
    .map(([timestamp, value]) => ({ timestamp, value }))
}

/** Sums key/provider slices into one series per provider. An empty provider is « Sans fournisseur ». */
export function groupSpendCurveByProvider(
  slices: SpendProviderSlice[],
  onlyKeys?: string[],
  dimension: 'provider' | 'model' = 'provider',
): { label: string; points: MetricPoint[] }[] {
  const selected = onlyKeys ? slices.filter((slice) => onlyKeys.includes(slice.virtualKey)) : slices
  const byProvider = new Map<string, Map<number, number>>()
  for (const slice of selected) {
    const label =
      slice[dimension] || (dimension === 'model' ? 'Modèle inconnu' : 'Sans fournisseur')
    for (const point of slice.points) {
      addCurveDelta(byProvider, label, point.timestamp, point.value)
    }
  }
  const series: { label: string; points: MetricPoint[] }[] = []
  for (const [label, buckets] of byProvider) {
    const points = curvePoints(buckets)
    if (points.length > 0) series.push({ label, points })
  }
  series.sort((a, b) => {
    const totalA = a.points.reduce((sum, point) => sum + point.value, 0)
    const totalB = b.points.reduce((sum, point) => sum + point.value, 0)
    return totalB - totalA || a.label.localeCompare(b.label, 'fr')
  })
  return series
}

function zero(totals: Totals): boolean {
  return totals.tokensIn === 0 && totals.tokensOut === 0 && totals.cacheRead === 0
}

function leoEmpty(totals: LeoTotals): boolean {
  return (
    totals.tokensIn === 0 &&
    totals.tokensOut === 0 &&
    totals.cacheRead === 0 &&
    totals.cacheWrite === 0 &&
    totals.sessions === 0
  )
}

export function tokenCount(row: Pick<Totals, 'tokensIn' | 'tokensOut'>) {
  return row.tokensIn + row.tokensOut
}

function spendLess(a: Totals, b: Totals, nameA: string, nameB: string): number {
  return tokenCount(b) - tokenCount(a) || nameA.localeCompare(nameB, 'fr')
}

interface UsageSamples {
  input: MetricSample[]
  output: MetricSample[]
  cache: MetricSample[]
  leoTokens: MetricSample[]
  leoSessions: MetricSample[]
  leaTokens: MetricSample[]
  leaSessions: MetricSample[]
}

export function assembleReport(
  samples: UsageSamples,
): Pick<SpendReport, 'people' | 'leo' | 'leoOther' | 'lea' | 'leaOther'> {
  type ModelBucket = Totals
  type ProviderBucket = Totals & {
    models: Map<string, ModelBucket>
  }
  interface PersonBucket extends Totals {
    providers: Map<string, ProviderBucket>
  }

  const byPerson = new Map<string, PersonBucket>()
  const add = (sample: MetricSample, apply: (totals: Totals) => void) => {
    const name = (sample.labels.virtual_key_name ?? '').trim()
    if (name === '') return
    const provider = (sample.labels.provider ?? '').trim()
    const model = (sample.labels.model ?? '').trim()
    let person = byPerson.get(name)
    if (!person) {
      person = { ...emptyTotals(), providers: new Map() }
      byPerson.set(name, person)
    }
    apply(person)
    let providerBucket = person.providers.get(provider)
    if (!providerBucket) {
      providerBucket = {
        ...emptyTotals(),
        models: new Map(),
      }
      person.providers.set(provider, providerBucket)
    }
    apply(providerBucket)
    let modelBucket = providerBucket.models.get(model)
    if (!modelBucket) {
      modelBucket = emptyTotals()
      providerBucket.models.set(model, modelBucket)
    }
    apply(modelBucket)
  }

  for (const sample of samples.input) {
    add(sample, (totals) => {
      totals.tokensIn += sample.value
    })
  }
  for (const sample of samples.output) {
    add(sample, (totals) => {
      totals.tokensOut += sample.value
    })
  }
  for (const sample of samples.cache) {
    add(sample, (totals) => {
      totals.cacheRead += sample.value
    })
  }

  const people: PersonSpend[] = []
  for (const [name, person] of byPerson) {
    if (zero(person)) continue
    const row: PersonSpend = {
      virtualKey: name,
      tokensIn: person.tokensIn,
      tokensOut: person.tokensOut,
      cacheRead: person.cacheRead,
      origin: 'bifrost',
      providers: [],
    }
    for (const [provider, providerBucket] of person.providers) {
      if (zero(providerBucket)) continue
      const providerRow: ProviderSpend = {
        provider,
        tokensIn: providerBucket.tokensIn,
        tokensOut: providerBucket.tokensOut,
        cacheRead: providerBucket.cacheRead,
        models: [],
      }
      for (const [model, modelBucket] of providerBucket.models) {
        if (zero(modelBucket)) continue
        const modelRow: ModelSpend = {
          model,
          tokensIn: modelBucket.tokensIn,
          tokensOut: modelBucket.tokensOut,
          cacheRead: modelBucket.cacheRead,
        }
        providerRow.models.push(modelRow)
      }
      providerRow.models.sort((a, b) => spendLess(a, b, a.model, b.model))
      row.providers.push(providerRow)
    }
    row.providers.sort((a, b) => spendLess(a, b, a.provider, b.provider))
    people.push(row)
  }
  people.sort((a, b) => spendLess(a, b, a.virtualKey, b.virtualKey))

  const [leo, leoOther] = assembleLeo(
    samples.leoTokens,
    samples.leoSessions,
    (source) => source === 'telegram',
  )
  const [lea, leaOther] = assembleLeo(
    samples.leaTokens,
    samples.leaSessions,
    (source) => source === 'telegram' || source === 'openclaw',
  )
  return { people, leo, leoOther, lea, leaOther }
}

/**
 * Builds one Hermes agent tree. keepSource decides which sources stay as their
 * own person; the rest fold into one "other" line. A sample without provider
 * and model stays on the person. Model session counts are not added to the
 * person: one session can use several models, and the person total counts each
 * session once.
 */
export function assembleLeo(
  tokens: MetricSample[],
  sessions: MetricSample[],
  keepSource: (source: string) => boolean,
): [LeoUser[], LeoUser | null] {
  type ModelBucket = LeoTotals
  type ProviderBucket = LeoTotals & {
    models: Map<string, ModelBucket>
  }
  type PersonBucket = LeoTotals & {
    source: string
    user: string
    providers: Map<string, ProviderBucket>
  }

  const people = new Map<string, PersonBucket>()
  const split = new Set<string>()
  const mark = (sample: MetricSample) => {
    if ((sample.labels.provider ?? '').trim() === '' && (sample.labels.model ?? '').trim() === '') {
      return
    }
    const source = (sample.labels.source ?? '').trim() || 'unknown'
    split.add(`${source}\u0000${(sample.labels.user ?? '').trim()}`)
  }
  for (const sample of tokens) mark(sample)

  const person = (rawSource: string, rawUser: string) => {
    const source = rawSource.trim() || 'unknown'
    const user = rawUser.trim()
    const id = `${source}\u0000${user}`
    let entry = people.get(id)
    if (!entry) {
      entry = {
        source,
        user,
        tokensIn: 0,
        tokensOut: 0,
        cacheRead: 0,
        cacheWrite: 0,
        sessions: 0,
        providers: new Map(),
      }
      people.set(id, entry)
    }
    return entry
  }

  const add = (sample: MetricSample, rollUp: boolean, apply: (totals: LeoTotals) => void) => {
    const providerName = (sample.labels.provider ?? '').trim()
    const modelName = (sample.labels.model ?? '').trim()
    const source = (sample.labels.source ?? '').trim() || 'unknown'
    const user = (sample.labels.user ?? '').trim()
    if (providerName === '' && modelName === '' && split.has(`${source}\u0000${user}`)) {
      return
    }
    const entry = person(source, user)
    if (rollUp) apply(entry)
    if (providerName === '' && modelName === '') return
    const provider = providerName || 'inconnu'
    let providerBucket = entry.providers.get(provider)
    if (!providerBucket) {
      providerBucket = {
        tokensIn: 0,
        tokensOut: 0,
        cacheRead: 0,
        cacheWrite: 0,
        sessions: 0,
        models: new Map(),
      }
      entry.providers.set(provider, providerBucket)
    }
    apply(providerBucket)
    const model = modelName || 'inconnu'
    let modelBucket = providerBucket.models.get(model)
    if (!modelBucket) {
      modelBucket = {
        tokensIn: 0,
        tokensOut: 0,
        cacheRead: 0,
        cacheWrite: 0,
        sessions: 0,
      }
      providerBucket.models.set(model, modelBucket)
    }
    apply(modelBucket)
  }

  for (const sample of tokens) {
    let apply: ((totals: LeoTotals) => void) | null = null
    switch (sample.labels.type) {
      case 'input':
        apply = (totals) => {
          totals.tokensIn += sample.value
        }
        break
      case 'output':
        apply = (totals) => {
          totals.tokensOut += sample.value
        }
        break
      case 'cache_read':
        apply = (totals) => {
          totals.cacheRead += sample.value
        }
        break
      case 'cache_write':
        apply = (totals) => {
          totals.cacheWrite += sample.value
        }
        break
      default:
        continue
    }
    if (apply) add(sample, true, apply)
  }
  for (const sample of sessions) {
    const provider = (sample.labels.provider ?? '').trim()
    const model = (sample.labels.model ?? '').trim()
    if (provider === '' && model === '') {
      person(sample.labels.source ?? '', sample.labels.user ?? '').sessions += sample.value
      continue
    }
    add(sample, false, (totals) => {
      totals.sessions += sample.value
    })
  }

  const finish = (entry: PersonBucket): LeoUser => {
    const row: LeoUser = {
      user: entry.user,
      source: entry.source,
      tokensIn: entry.tokensIn,
      tokensOut: entry.tokensOut,
      cacheRead: entry.cacheRead,
      cacheWrite: entry.cacheWrite,
      sessions: entry.sessions,
      providers: [],
    }
    for (const [providerName, provider] of entry.providers) {
      if (leoEmpty(provider)) continue
      const providerRow: LeoProvider = {
        provider: providerName,
        tokensIn: provider.tokensIn,
        tokensOut: provider.tokensOut,
        cacheRead: provider.cacheRead,
        cacheWrite: provider.cacheWrite,
        sessions: provider.sessions,
        models: [],
      }
      for (const [modelName, model] of provider.models) {
        if (leoEmpty(model)) continue
        const modelRow: LeoModel = {
          model: modelName,
          tokensIn: model.tokensIn,
          tokensOut: model.tokensOut,
          cacheRead: model.cacheRead,
          cacheWrite: model.cacheWrite,
          sessions: model.sessions,
        }
        providerRow.models.push(modelRow)
      }
      providerRow.models.sort((a, b) => spendLess(a, b, a.model, b.model))
      row.providers.push(providerRow)
    }
    row.providers.sort((a, b) => spendLess(a, b, a.provider, b.provider))
    return row
  }

  const result: LeoUser[] = []
  let other: PersonBucket | null = null
  for (const entry of people.values()) {
    if (leoEmpty(entry) && entry.providers.size === 0) continue
    if (keepSource(entry.source)) {
      result.push(finish(entry))
      continue
    }
    if (!other) {
      other = {
        source: 'other',
        user: '',
        tokensIn: 0,
        tokensOut: 0,
        cacheRead: 0,
        cacheWrite: 0,
        sessions: 0,
        providers: new Map(),
      }
    }
    other.tokensIn += entry.tokensIn
    other.tokensOut += entry.tokensOut
    other.cacheRead += entry.cacheRead
    other.cacheWrite += entry.cacheWrite
    other.sessions += entry.sessions
    for (const [providerName, provider] of entry.providers) {
      let destination = other.providers.get(providerName)
      if (!destination) {
        destination = {
          tokensIn: 0,
          tokensOut: 0,
          cacheRead: 0,
          cacheWrite: 0,
          sessions: 0,
          models: new Map(),
        }
        other.providers.set(providerName, destination)
      }
      destination.tokensIn += provider.tokensIn
      destination.tokensOut += provider.tokensOut
      destination.cacheRead += provider.cacheRead
      destination.cacheWrite += provider.cacheWrite
      destination.sessions += provider.sessions
      for (const [modelName, model] of provider.models) {
        let destinationModel = destination.models.get(modelName)
        if (!destinationModel) {
          destinationModel = {
            tokensIn: 0,
            tokensOut: 0,
            cacheRead: 0,
            cacheWrite: 0,
            sessions: 0,
          }
          destination.models.set(modelName, destinationModel)
        }
        destinationModel.tokensIn += model.tokensIn
        destinationModel.tokensOut += model.tokensOut
        destinationModel.cacheRead += model.cacheRead
        destinationModel.cacheWrite += model.cacheWrite
        destinationModel.sessions += model.sessions
      }
    }
  }

  result.sort((a, b) => spendLess(a, b, a.user, b.user))
  return [result, other ? finish(other) : null]
}

export function emptyTotals(): Totals {
  return { tokensIn: 0, tokensOut: 0, cacheRead: 0 }
}

export function addTotals(a: Totals, b: Totals): Totals {
  return {
    tokensIn: a.tokensIn + b.tokensIn,
    tokensOut: a.tokensOut + b.tokensOut,
    cacheRead: a.cacheRead + b.cacheRead,
  }
}

export function sumPeople(people: PersonSpend[], origin?: SpendOrigin): Totals {
  return people
    .filter((person) => origin == null || person.origin === origin)
    .reduce(addTotals, emptyTotals())
}

export function sumLeo(users: LeoUser[], other: LeoUser | null): LeoTotals {
  const all = [...users, ...(other ? [other] : [])]
  return all.reduce<LeoTotals>(
    (total, user) => ({
      tokensIn: total.tokensIn + user.tokensIn,
      tokensOut: total.tokensOut + user.tokensOut,
      cacheRead: total.cacheRead + user.cacheRead,
      cacheWrite: total.cacheWrite + user.cacheWrite,
      sessions: total.sessions + user.sessions,
    }),
    { tokensIn: 0, tokensOut: 0, cacheRead: 0, cacheWrite: 0, sessions: 0 },
  )
}

export function makeErrorReport(
  now: Date,
  id: SpendWindow,
  error: string,
  meta: { configured: boolean; mockMode: boolean } = { configured: false, mockMode: false },
  dates?: CalendarDates,
): SpendReport {
  const bounds = windowBounds(now, id, dates)
  return {
    configured: meta.configured,
    mockMode: meta.mockMode,
    fetchedAt: now.toISOString(),
    from: bounds.from.toISOString(),
    window: id,
    windowLabel: bounds.label,
    error,
    people: [],
    leo: [],
    leoOther: null,
    lea: [],
    leaOther: null,
  }
}

export function makeReport(
  now: Date,
  id: SpendWindow,
  samples: UsageSamples,
  meta: { mockMode: boolean } = { mockMode: false },
  dates?: CalendarDates,
): SpendReport {
  const bounds = windowBounds(now, id, dates)
  const report = assembleReport(samples)

  return {
    configured: true,
    mockMode: meta.mockMode,
    fetchedAt: now.toISOString(),
    from: bounds.from.toISOString(),
    window: id,
    windowLabel: bounds.label,
    ...report,
  }
}
