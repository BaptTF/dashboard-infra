import { describe, expect, it } from 'vitest'
import { oneTimeCharges, totalsByCurrency } from '~/lib/billing'
import { fetchBillingReport } from '~/lib/billing.server'
import { aggregateCollectionStatuses, groupOverview, pickWeakestQuota } from '~/lib/providers'
import { fetchQuotaHistory, fetchSubscriptionsOverview } from '~/lib/subscriptions.server'
import type { PrometheusClient, PrometheusConfig } from '~/lib/prometheus.server'

const config: PrometheusConfig = {
  baseUrl: 'http://prom.test',
  configured: true,
  mockMode: false,
  timeoutMs: 1000,
}
const endsAt = '2027-06-17T16:20:00Z'
const before = new Date(Date.parse(endsAt) - 1000)
const end = new Date(endsAt)
const env = {
  SUBSCRIPTION_ENDS: JSON.stringify({
    opencode: { retired: 'disabled', trial: endsAt },
  }),
}
const accounts = [
  { provider: 'opencode', subscription: 'retired' },
  { provider: 'opencode', subscription: 'trial' },
  { provider: 'devin', subscription: 'trial' },
  { provider: 'opencode', subscription: 'live' },
]
const client = {
  async query(query: string) {
    if (query.includes('billing_')) {
      if (!/monthly_amount|charge_amount|collection_success/.test(query)) return []
      return accounts.map(({ provider, subscription }) => ({
        labels: {
          provider,
          account: subscription,
          quality: 'declared',
          currency: 'USD',
          resource: 'subscription',
          item: 'plan',
          period_start: '2027-01-01',
          period_end: '2027-01-31',
        },
        value: 10,
      }))
    }
    if (query.includes('bifrost_provider_key_weight')) {
      return accounts
        .filter((row) => row.provider === 'opencode')
        .map(({ subscription }) => ({
          labels: { provider: 'opencode-go', subscription: subscription.toUpperCase(), key: 'k' },
          value: 0,
        }))
    }
    if (query.includes('ai_usage_collection_success')) {
      return accounts.map((labels) => ({
        labels,
        value: labels.subscription === 'retired' || labels.subscription === 'live' ? 0 : 1,
      }))
    }
    if (query.includes('ai_usage_quota_used_ratio')) {
      return accounts.map((account, index) => ({
        labels: { ...account, window: 'monthly', quota: 'total' },
        value: 1 - index * 0.2,
      }))
    }
    return []
  },
  async queryRange() {
    return accounts.map((account, index) => ({
      labels: { ...account, window: 'monthly', quota: 'total' },
      points: [{ timestamp: 1_810_000_000 + index, value: 0.5 }],
    }))
  },
} as unknown as PrometheusClient

describe('subscription end dates', () => {
  it('removes retired accounts from every signal, without hiding other failed or zero-weight accounts', async () => {
    const overview = await fetchSubscriptionsOverview(client, config, before, env)
    expect(overview.collection).toHaveLength(3)
    expect(aggregateCollectionStatuses(overview.collection)?.subscription).toBe('live')
    expect(pickWeakestQuota(overview.quotas)?.quota.subscription).toBe('trial')
    expect(overview.weights.map((weight) => weight.subscription).sort()).toEqual(['LIVE', 'TRIAL'])
    expect(Object.keys(overview.endDates)[0]).not.toContain('\u0000')
    const [openCode, devin] = groupOverview(overview)
    expect(openCode?.subscriptions).toHaveLength(2)
    expect(openCode?.subscriptions.find((row) => row.subscription === 'trial')?.endsAt).toBe(endsAt)
    expect(devin?.subscriptions[0]?.endsAt).toBeNull()
  })

  it('stops showing ended accounts at the exact instant, including their history and weights', async () => {
    const overview = await fetchSubscriptionsOverview(client, config, end, env)
    expect(overview.quotas.map((quota) => quota.subscription).sort()).toEqual(['live', 'trial'])
    expect(overview.weights.map((weight) => weight.subscription)).toEqual(['LIVE'])
    expect(overview.collection).toHaveLength(2)
    const history = await fetchQuotaHistory(client, config, {}, end, env)
    expect(history.series.map((row) => row.provider).sort()).toEqual(['devin', 'opencode'])
    expect(history.firstSampleAt).toBe(new Date(1_810_000_002_000).toISOString())
  })

  it('leaves previous charges in the ledger without turning cancelled plans into purchases', async () => {
    const current = await fetchBillingReport(client, config, before, env)
    expect(current.monthly).toHaveLength(3)
    expect(
      current.monthly.find((row) => row.provider === 'opencode' && row.account === 'trial')?.endsAt,
    ).toBe(endsAt)
    const report = await fetchBillingReport(client, config, end, env)
    expect(report.monthly).toHaveLength(2)
    expect(report.sources).toHaveLength(2)
    expect(totalsByCurrency(report.charges)).toEqual([{ currency: 'USD', amount: 40 }])
    expect(oneTimeCharges(report.charges, report.monthly)).toEqual([])
  })

  it('does not infer a cancellation from an error, a name or a calendar date', async () => {
    const overview = await fetchSubscriptionsOverview(client, config, end, {})
    expect(overview.quotas).toHaveLength(4)
    expect(overview.collection).toHaveLength(4)
    expect(overview.weights).toHaveLength(3)
  })
})
