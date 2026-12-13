import { normalizePeriod } from './dates'
import {
  BIFROST_TOKEN_METRICS,
  buildSpendCounterQuery,
  buildSpendQueries,
  makeErrorReport,
  makeReport,
  reconstructBifrostCost,
  spendHistoryPlan,
} from './spend'
import type { PrometheusConfig, PrometheusClient } from './prometheus.server'
import type { CalendarDates, MetricSeries, SpendDashboard, SpendHistory } from './types'

const BASELINE_STEP_SECONDS = 86_400

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Erreur Prometheus inconnue'
}

/**
 * Fetches one raw cumulative counter three times: a wide daily reference seeds
 * one baseline per series before the period, the period itself runs at the
 * adaptive granularity, and an instant query adds the current partial bucket.
 * Cost and token totals share this merge.
 */
export async function fetchBifrostCounterRows(
  client: PrometheusClient,
  plan: ReturnType<typeof spendHistoryPlan>,
  metric: string,
): Promise<MetricSeries[]> {
  const query = buildSpendCounterQuery(metric)
  const start = Math.floor(plan.from.getTime() / 1000)
  const end = Math.floor(plan.to.getTime() / 1000)
  const boundary = (time: number) =>
    time % plan.queryStepSeconds === 0
      ? []
      : client.queryRange(query, time, time, plan.queryStepSeconds)
  const [baseline, period, first, last] = await Promise.all([
    client.queryRange(
      query,
      Math.floor(plan.baselineFrom.getTime() / 1000),
      Math.floor(plan.queryFrom.getTime() / 1000),
      BASELINE_STEP_SECONDS,
    ),
    client.queryRange(
      query,
      Math.floor(plan.queryFrom.getTime() / 1000),
      end,
      plan.queryStepSeconds,
    ),
    boundary(start),
    boundary(end),
  ])

  const merged = new Map<string, MetricSeries>()
  const id = (labels: MetricSeries['labels']) =>
    [
      (labels.virtual_key_name ?? '').trim(),
      (labels.provider ?? '').trim(),
      (labels.model ?? '').trim(),
      (labels.backfill ?? '').trim(),
    ].join('\u0000')
  const add = (row: MetricSeries, points: MetricSeries['points']) => {
    const key = id(row.labels)
    const existing = merged.get(key)
    if (!existing) {
      merged.set(key, { labels: row.labels, points: [...points] })
      return
    }
    existing.points.push(...points)
  }

  // A baseline only needs the last known value of each series.
  for (const row of baseline) {
    const last = row.points[row.points.length - 1]
    if (last) add(row, [last])
  }
  for (const row of period) add(row, row.points)

  // The period range is evaluated on bucket boundaries, so a series that first
  // appears mid-bucket (a new provider, a gateway restart) stays invisible
  // until the next boundary. Add the current instant value so live counters
  // show up immediately.
  for (const row of first) add(row, row.points)
  for (const row of last) add(row, row.points)

  return [...merged.values()].map((row) => {
    const byTimestamp = new Map<number, number>()
    for (const point of row.points) byTimestamp.set(point.timestamp, point.value)
    return {
      labels: row.labels,
      points: [...byTimestamp]
        .sort((a, b) => a[0] - b[0])
        .map(([timestamp, value]) => ({ timestamp, value })),
    }
  })
}

export function fetchBifrostCostRows(
  client: PrometheusClient,
  plan: ReturnType<typeof spendHistoryPlan>,
): Promise<MetricSeries[]> {
  return fetchBifrostCounterRows(client, plan, 'bifrost_cost_total')
}

export async function fetchSpendReport(
  client: PrometheusClient | null,
  config: PrometheusConfig,
  rawWindow: string | undefined,
  now = new Date(),
  dates: CalendarDates = {},
): Promise<SpendDashboard> {
  const { range: id } = normalizePeriod(rawWindow, dates, now)
  const plan = spendHistoryPlan(id, now, dates)
  const history: SpendHistory = {
    configured: config.configured,
    mockMode: config.mockMode,
    from: plan.from.toISOString(),
    to: plan.to.toISOString(),
    stepSeconds: plan.stepSeconds,
    granularity: plan.granularity,
    window: id,
    series: [],
    providerSlices: [],
    firstSampleAt: null,
  }
  const fail = (error: string) => ({
    ...makeErrorReport(
      now,
      id,
      error,
      { configured: Boolean(client && config.configured), mockMode: config.mockMode },
      dates,
    ),
    history: { ...history, error },
  })
  if (!client || !config.configured) return fail('PROMETHEUS_URL non configuré')
  try {
    const [costRows, inputRows, outputRows, cacheRows, settled] = await Promise.all([
      fetchBifrostCostRows(client, plan),
      fetchBifrostCounterRows(client, plan, BIFROST_TOKEN_METRICS[0]),
      fetchBifrostCounterRows(client, plan, BIFROST_TOKEN_METRICS[1]),
      fetchBifrostCounterRows(client, plan, BIFROST_TOKEN_METRICS[2]),
      Promise.allSettled(buildSpendQueries(id).map((query) => client.query(query))),
    ])
    const incomplete = settled.some((result) => result.status === 'rejected')
    const samples = incomplete
      ? []
      : settled.map((result) => (result.status === 'fulfilled' ? result.value : []))
    const [leoCost, leoTokens, leoSessions, leaCost, leaTokens, leaSessions] = samples
    const cost = reconstructBifrostCost(costRows, plan)
    const report = makeReport(
      now,
      id,
      {
        cost: cost.samples,
        input: reconstructBifrostCost(inputRows, plan).samples,
        output: reconstructBifrostCost(outputRows, plan).samples,
        cache: reconstructBifrostCost(cacheRows, plan).samples,
        leoCost: leoCost ?? [],
        leoTokens: leoTokens ?? [],
        leoSessions: leoSessions ?? [],
        leaCost: leaCost ?? [],
        leaTokens: leaTokens ?? [],
        leaSessions: leaSessions ?? [],
      },
      { mockMode: config.mockMode },
      dates,
    )
    const { series, providerSlices } = cost
    const first = Math.min(...series.map(({ points }) => points[0]?.timestamp ?? Infinity))
    return {
      ...report,
      hermesError: incomplete
        ? 'Détail Hermes indisponible. Les compteurs Bifrost restent à jour.'
        : undefined,
      history: {
        ...history,
        series,
        providerSlices,
        firstSampleAt: Number.isFinite(first) ? new Date(first * 1000).toISOString() : null,
      },
    }
  } catch (error) {
    return fail(message(error))
  }
}
