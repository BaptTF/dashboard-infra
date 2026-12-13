import { describe, expect, it } from 'vitest'
import { PrometheusClient } from '~/lib/prometheus.server'
import {
  buildSpendCounterQuery,
  groupSpendCurveByProvider,
  reconstructBifrostUsage,
  spendHistoryPlan,
  sumPeople,
} from '~/lib/spend'
import { fetchSpendReport } from '~/lib/spend.server'
import type { PrometheusConfig } from '~/lib/prometheus.server'
import {
  MOCK_SCENARIOS,
  createMockModel,
  handlePrometheusRequest,
  type MockResponse,
  type MockScenario,
} from '../mock/fixtures'

const now = new Date('2026-11-12T10:00:00Z')

function instant(query: string, scenario: MockScenario = 'nominal'): MockResponse {
  return handlePrometheusRequest('/api/v1/query', new URLSearchParams({ query }), scenario, now)
}

function vector(response: MockResponse) {
  const body = response.body as {
    data: { result: { metric: Record<string, string>; value: [number, string] }[] }
  }
  return body.data.result
}

function matrix(response: MockResponse) {
  const body = response.body as {
    data: { result: { metric: Record<string, string>; values: [number, string][] }[] }
  }
  return body.data.result
}

describe('deterministic Prometheus mock', () => {
  it('covers every documented scenario', () => {
    expect(MOCK_SCENARIOS).toEqual([
      'nominal',
      'empty',
      'stale',
      'partial',
      'thresholds',
      'zero-weight',
      'longnames',
    ])
  })

  it('serves nominal subscriptions, weights and collection', () => {
    expect(vector(instant('ai_usage_quota_used_ratio')).length).toBeGreaterThan(5)
    const weights = vector(instant('bifrost_provider_key_weight'))
    expect(
      weights.some((row) => row.metric.subscription === 'Main' && row.metric.key === 'main-02'),
    ).toBe(true)
    expect(vector(instant('ai_usage_collection_success')).length).toBe(8)
    const weightsStatus = vector(instant('bifrost_weight_sidecar_observation_success'))
    expect(weightsStatus[0]?.value[1]).toBe('1')
  })

  it('follows the real exporter contract for windows, costs and subscriptions', () => {
    const quotas = vector(instant('ai_usage_quota_used_ratio'))
    const windows = new Set(quotas.map((row) => row.metric.window))
    expect(windows).toEqual(new Set(['monthly', 'weekly', 'rolling_5h', 'daily']))
    expect(
      quotas.some((row) => row.metric.provider === 'devin' && row.metric.window === 'monthly'),
    ).toBe(false)
    expect(
      quotas.some(
        (row) => row.metric.provider === 'opencode' && row.metric.subscription === 'main',
      ),
    ).toBe(true)
    expect(
      quotas.some((row) => row.metric.provider === 'cursor' && row.metric.quota === 'on_demand'),
    ).toBe(true)

    // rolling_5h never carries elapsed/dry days, exactly like the exporter.
    const elapsed = vector(instant('ai_usage_quota_elapsed_ratio'))
    const dryDays = vector(instant('ai_usage_quota_dry_days'))
    expect(elapsed.some((row) => row.metric.window === 'rolling_5h')).toBe(false)
    expect(dryDays.some((row) => row.metric.window === 'rolling_5h')).toBe(false)
    expect(dryDays.length).toBeGreaterThan(0)

    // Only a truly known monthly cost is published: Cursor at 20 USD.
    const costs = vector(instant('ai_usage_subscription_monthly_cost_usd'))
    expect(costs).toHaveLength(1)
    expect(costs[0]?.metric).toMatchObject({ provider: 'cursor', subscription: 'default' })
    expect(Number(costs[0]?.value[1])).toBe(20)

    // Collection is per subscription; one OpenCode key fails, the others stay healthy.
    const success = vector(instant('ai_usage_collection_success'))
    expect(success).toHaveLength(8)
    expect(success.every((row) => typeof row.metric.subscription === 'string')).toBe(true)
    expect(
      success
        .filter((row) => row.metric.provider === 'opencode')
        .map((row) => row.metric.subscription),
    ).toEqual(['main', 'r', 'b', 'n'])
    expect(success.find((row) => row.metric.subscription === 'r')?.value[1]).toBe('0')
    expect(success.find((row) => row.metric.subscription === 'main')?.value[1]).toBe('1')

    // Devin ACU products are the real all/devin/cascade/terminal set, with no spend.
    const acu = vector(instant('ai_usage_acu_consumed'))
    expect(acu.map((row) => row.metric.product).sort()).toEqual([
      'all',
      'cascade',
      'devin',
      'terminal',
    ])
    expect(
      vector(instant('ai_usage_spend_usd')).every((row) => row.metric.provider === 'cursor'),
    ).toBe(true)

    const balances = vector(instant('ai_usage_credit_balance_usd'))
    expect(balances.map((row) => row.metric.kind).sort()).toEqual(['credits', 'token_pass'])
    expect(vector(instant('ai_usage_credit_used_usd')).map((row) => row.metric.kind)).toEqual([
      'credits',
    ])
    expect(
      vector(instant('ai_usage_credit_reset_timestamp_seconds')).map((row) => row.metric.kind),
    ).toEqual(['token_pass'])
  })

  it('serves rolling_5h and daily history without filtering them', () => {
    const end = Math.floor(now.getTime() / 1000)
    const start = end - 3600
    for (const window of ['rolling_5h', 'daily']) {
      const history = handlePrometheusRequest(
        '/api/v1/query_range',
        new URLSearchParams({
          query: `ai_usage_quota_used_ratio{window="${window}"}`,
          start: String(start),
          end: String(end),
          step: '300',
        }),
        'nominal',
        now,
      )
      const rows = matrix(history)
      expect(rows.length).toBeGreaterThan(0)
      expect(rows.every((row) => row.metric.window === window)).toBe(true)
    }
  })

  it('serves Bifrost counters scaled by the requested range', () => {
    const short = vector(
      instant('increase(bifrost_cost_total{virtual_key_name!~"hermes"}[86400s])'),
    )
    const long = vector(
      instant('increase(bifrost_cost_total{virtual_key_name!~"hermes"}[2592000s])'),
    )
    expect(short).toHaveLength(7)
    expect(Number(long[0]?.value[1])).toBeGreaterThan(Number(short[0]?.value[1]))
    const all = vector(instant('bifrost_cost_total'))
    expect(all.some((row) => row.metric.virtual_key_name === 'hermes-leo')).toBe(true)
    expect(all.some((row) => row.metric.virtual_key_name === 'hermes-lea')).toBe(true)
  })

  it('serves cumulative Bifrost history with backfill, live and fine buckets', () => {
    const plan = spendHistoryPlan('1m', now)
    const response = handlePrometheusRequest(
      '/api/v1/query_range',
      new URLSearchParams({
        query: buildSpendCounterQuery('bifrost_input_tokens_total'),
        start: String(plan.queryFrom.getTime() / 1000),
        end: String(now.getTime() / 1000),
        step: String(plan.queryStepSeconds),
      }),
      'nominal',
      now,
    )
    const rows = matrix(response)
    expect(rows.length).toBeGreaterThan(7)
    const { series, input: samples } = reconstructBifrostUsage(plan, {
      input: rows.map((row) => ({
        labels: row.metric,
        points: row.values.map(([timestamp, value]) => ({
          timestamp,
          value: Number(value),
        })),
      })),
    })
    expect(series.some((entry) => entry.virtualKey === 'hermes-leo')).toBe(true)
    expect(series.some((entry) => entry.virtualKey === 'hermes-lea')).toBe(true)
    // Live counters really benefit from the hourly bucket.
    const baptiste = series.find((entry) => entry.virtualKey === 'tailscale-baptiste')
    expect(baptiste?.points.length).toBeGreaterThan(20)
    // Backfill series are dated by their consumed day and keep several points.
    expect(series.some((entry) => entry.points.length > 2)).toBe(true)

    // The isolated backfill point is charged as a first day of activity.
    const isolated = series.find((entry) => entry.virtualKey === 'backfill-isolated')
    expect(isolated?.points).toHaveLength(1)
    expect(isolated?.points[0]?.value).toBe(750)

    // A late backfill model is charged from zero, without a false spike.
    const late = samples
      .filter((entry) => entry.labels.model === 'late-backfill-model')
      .reduce((sum, entry) => sum + entry.value, 0)
    expect(late).toBe(2800)

    // Every key has a curve total equal to its model total.
    for (const entry of series) {
      const total = entry.points.reduce((sum, point) => sum + point.value, 0)
      const modelTotal = samples
        .filter((sample) => sample.labels.virtual_key_name === entry.virtualKey)
        .reduce((sum, sample) => sum + sample.value, 0)
      expect(modelTotal).toBeCloseTo(total)
    }
  })

  it('serves Hermes window gauges and Bifrost-shaped agent rows', () => {
    const leo = vector(instant('hermes_window_cost_usd{agent="leo",window="1m"}'))
    expect(leo.some((row) => row.metric.user === 'Camille')).toBe(true)
    const window = vector(instant('bifrost_window_cost_usd{window="1m"}'))
    expect(window.some((row) => row.metric.virtual_key_name === 'hermes-leo')).toBe(true)
    const tokens = vector(instant('bifrost_window_tokens{window="1m"}'))
    expect(tokens.some((row) => row.metric.type === 'cache_read')).toBe(true)
  })

  it('returns empty results for the empty scenario', () => {
    expect(vector(instant('ai_usage_quota_used_ratio', 'empty'))).toEqual([])
    expect(vector(instant('bifrost_provider_key_weight', 'empty'))).toEqual([])
    const history = handlePrometheusRequest(
      '/api/v1/query_range',
      new URLSearchParams({
        query: 'ai_usage_quota_used_ratio{window="monthly"}',
        start: '0',
        end: '100',
        step: '10',
      }),
      'empty',
      now,
    )
    expect(matrix(history)).toEqual([])
  })

  it('exposes stale collection and weights without erasing values', () => {
    const success = vector(instant('ai_usage_collection_success', 'stale'))
    expect(success.every((row) => row.value[1] === '0')).toBe(true)
    const weights = vector(instant('bifrost_provider_key_weight', 'stale'))
    expect(weights.length).toBeGreaterThan(0)
    const status = vector(instant('bifrost_weight_sidecar_observation_success', 'stale'))
    expect(status[0]?.value[1]).toBe('0')
  })

  it('fails only the spend query in the partial scenario', () => {
    expect(instant('ai_usage_spend_usd', 'partial').status).toBe(500)
    expect(instant('ai_usage_quota_used_ratio', 'partial').status).toBe(200)
    const collection = vector(instant('ai_usage_collection_partial', 'partial'))
    expect(collection.some((row) => row.value[1] === '1')).toBe(true)
  })

  it('produces threshold and zero-weight fixtures', () => {
    const quotas = vector(instant('ai_usage_quota_used_ratio', 'thresholds'))
    expect(quotas.some((row) => Number(row.value[1]) >= 0.95)).toBe(true)
    const weights = vector(instant('bifrost_provider_key_weight', 'zero-weight'))
    expect(weights.every((row) => Number(row.value[1]) === 0)).toBe(true)
  })

  it('produces long names and starts history at deployment', () => {
    const model = createMockModel('longnames', now)
    const quotas = vector(instant('ai_usage_quota_used_ratio', 'longnames'))
    expect(quotas.some((row) => (row.metric.subscription?.length ?? 0) > 40)).toBe(true)
    const start = Math.floor(model.deploymentAt.getTime() / 1000) - 10 * 86400
    const end = Math.floor(now.getTime() / 1000)
    const history = handlePrometheusRequest(
      '/api/v1/query_range',
      new URLSearchParams({
        query: 'ai_usage_quota_used_ratio{window="monthly"}',
        start: String(start),
        end: String(end),
        step: '3600',
      }),
      'nominal',
      now,
    )
    const rows = matrix(history)
    expect(rows.length).toBeGreaterThan(0)
    const firstTimestamp = rows[0]?.values[0]?.[0] ?? 0
    expect(firstTimestamp).toBeGreaterThanOrEqual(model.deploymentAt.getTime() / 1000)
    expect(firstTimestamp).toBeGreaterThan(start)
  })
})

function mockClient(scenario: MockScenario = 'nominal') {
  return new PrometheusClient('http://mock.test', 5_000, (async (input: URL | string) => {
    const url = new URL(String(input))
    const response = handlePrometheusRequest(url.pathname, url.searchParams, scenario, now)
    return new Response(
      typeof response.body === 'string' ? response.body : JSON.stringify(response.body),
      { status: response.status, headers: { 'Content-Type': 'application/json' } },
    )
  }) as typeof fetch)
}

const config: PrometheusConfig = {
  baseUrl: 'http://mock.test',
  configured: true,
  mockMode: true,
  timeoutMs: 5_000,
}

describe('report and history share the same Bifrost token counters', () => {
  it('does not fetch or serialize API-equivalent prices for any source', async () => {
    const queries: string[] = []
    const client = new PrometheusClient(config.baseUrl!, 5000, async (input) => {
      const url = new URL(String(input))
      queries.push(url.searchParams.get('query') ?? '')
      return Response.json(
        handlePrometheusRequest(url.pathname, url.searchParams, 'nominal', now).body,
      )
    })
    const report = await fetchSpendReport(client, config, '1m', now)
    expect(report.error).toBeUndefined()
    expect(report.history.unit).toBe('tokens')
    expect(queries.join(' ')).not.toMatch(/bifrost_cost|hermes_window_cost/)
    expect(JSON.stringify(report)).not.toMatch(/"cost(?:Usd)?":/)
    expect(report.leo.length).toBeGreaterThan(0)
    expect(report.lea.length).toBeGreaterThan(0)
  })

  it('reads a closed range once without pulling in today’s counters or Hermes gauges', async () => {
    const calls: URL[] = []
    const client = new PrometheusClient(config.baseUrl!, 5000, async (input) => {
      const url = new URL(String(input))
      calls.push(url)
      const response = handlePrometheusRequest(url.pathname, url.searchParams, 'nominal', now)
      return Response.json(response.body)
    })
    const report = await fetchSpendReport(client, config, 'custom', now, {
      from: '2026-11-08',
      to: '2026-11-09',
    })
    expect(report.history.from).toBe('2026-11-07T23:00:00.000Z')
    expect(report.history.to).toBe('2026-11-09T23:00:00.000Z')
    expect(report.history.series.length).toBeGreaterThan(0)
    expect(report.leo).toEqual([])
    expect(calls.every((url) => url.pathname.endsWith('/query_range'))).toBe(true)
    expect(
      calls.filter((url) => url.searchParams.get('query')?.includes('bifrost_input_tokens_total')),
    ).toHaveLength(2)
    expect(
      calls.every(
        (url) => Number(url.searchParams.get('end')) <= Date.parse(report.history.to) / 1000,
      ),
    ).toBe(true)
  })

  it('sums input and output exactly once for each key and provider for 1m, 3m and all', async () => {
    const client = mockClient()
    for (const window of ['1m', '3m', 'all'] as const) {
      const report = await fetchSpendReport(client, config, window, now)
      const { history } = report
      expect(report.error).toBeUndefined()
      expect(history.error).toBeUndefined()
      expect(report.people.some((person) => person.virtualKey === 'hermes-leo')).toBe(true)
      expect(report.people.some((person) => person.virtualKey === 'hermes-lea')).toBe(true)
      expect(report.people.some((person) => person.tokensIn > 0 && person.tokensOut > 0)).toBe(true)
      expect(report.people.filter((person) => person.virtualKey === 'hermes-leo')).toHaveLength(1)

      for (const entry of history.series) {
        const curve = entry.points.reduce((sum, point) => sum + point.value, 0)
        const person = report.people.find((row) => row.virtualKey === entry.virtualKey)
        expect(person!.tokensIn + person!.tokensOut).toBeCloseTo(curve)
      }
      const bifrost = sumPeople(report.people, 'bifrost')
      const curve = history.series.reduce(
        (sum, entry) => sum + entry.points.reduce((total, point) => total + point.value, 0),
        0,
      )
      expect(bifrost.tokensIn + bifrost.tokensOut).toBeCloseTo(curve)
      const providerCurve = groupSpendCurveByProvider(history.providerSlices).reduce(
        (sum, entry) => sum + entry.points.reduce((total, point) => total + point.value, 0),
        0,
      )
      expect(providerCurve).toBeCloseTo(curve)
      // Hermes views are a second presentation, never an extra amount.
      if (window === 'all') {
        expect(report.leo).toEqual([])
        expect(report.lea).toEqual([])
      } else {
        expect(report.leo.length).toBeGreaterThan(0)
        expect(report.lea.length).toBeGreaterThan(0)
      }
    }
  })

  it('starts all-time at the first real sample, not at the two-year limit', async () => {
    const client = mockClient()
    const { history } = await fetchSpendReport(client, config, 'all', now)
    expect(history.granularity).toBe('day')
    expect(history.firstSampleAt).not.toBeNull()
    const first = Date.parse(history.firstSampleAt ?? '')
    expect(first).toBeLessThan(now.getTime() - 100 * 86_400_000)
    expect(first).toBeGreaterThan(now.getTime() - 2 * 365.25 * 86_400_000)
    expect(Date.parse(history.from)).toBeLessThan(first)
  })
})
