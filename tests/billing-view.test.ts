import { describe, expect, it } from 'vitest'
import { assembleCharges, totalsByCurrency } from '~/lib/billing'
import {
  billingBreakdown,
  billingCsv,
  billingStatement,
  consumptionInvoices,
  normalizeBillingSearch,
} from '~/lib/billing-view'
import type { BillingCharge, BillingMonthly } from '~/lib/types'

function charge(end: string, amount: number, values: Partial<BillingCharge> = {}): BillingCharge {
  return {
    provider: 'demo',
    account: 'main',
    item: 'server',
    resource: 'server',
    quality: 'declared',
    currency: 'EUR',
    periodStart: end,
    periodEnd: end,
    amount,
    ...values,
  }
}

const monthly: BillingMonthly[] = [
  {
    provider: 'demo',
    account: 'main',
    item: 'server',
    resource: 'server',
    quality: 'estimate',
    currency: 'EUR',
    amount: 60,
  },
]
const charges = [
  charge('2023-11-29', 12.46),
  charge('2023-12-02', 20),
  charge('2023-12-27', 5),
  charge('2024-01-02', 27.5, { periodStart: '2023-12-02' }),
  charge('2024-01-05', 8, { account: 'former', recurring: true }),
  charge('2024-01-07', 7, { provider: 'vercel', currency: 'USD', quality: 'invoice' }),
  charge('2024-01-08', 14, { provider: 'cloudflare', currency: 'USD', quality: 'invoice' }),
]
const report = { charges, monthly, fetchedAt: '2024-01-09T23:05:00Z' }

describe('AI consumption invoices', () => {
  const paid = [
    charge('2024-02-29', 8, {
      provider: 'opencode',
      item: 'go',
      periodStart: '2024-01-29',
      recurring: true,
    }),
    charge('2024-03-01', 12, { provider: 'opencode', item: 'go', periodStart: '2024-02-01' }),
    charge('2024-03-01', 7, { provider: 'vercel', quality: 'invoice', currency: 'USD' }),
  ]
  const ledger = [
    ...paid,
    charge('2024-03-01', 80, { provider: 'opencode', quality: 'estimate' }),
    charge('2024-03-01', 9, { provider: 'contabo' }),
    charge('2024-03-01', 5, { provider: 'cloudflare', quality: 'invoice' }),
  ]

  it('uses the statement end date for declared and imported invoices, not an overlap, rate or estimate', () => {
    const rows = consumptionInvoices(ledger, { from: '2024-02-29', to: '2024-03-01' })
    expect(rows).toEqual(paid)
    expect(totalsByCurrency(rows)).toEqual([
      { currency: 'EUR', amount: 20 },
      { currency: 'USD', amount: 7 },
    ])
    expect(consumptionInvoices(ledger, { from: '2024-02-29', to: '2024-02-29' })).toEqual([paid[0]])
    expect(consumptionInvoices(ledger, { from: '2024-03-01', to: '2024-03-01' })).toEqual(
      paid.slice(1),
    )
  })

  it('does not invent a price for a day with usage between renewals', () => {
    expect(consumptionInvoices(ledger, { from: '2024-02-10', to: '2024-02-10' })).toEqual([])
  })

  it('only counts recorded Antigravity charges, never a Gemini API estimate or a Google service', () => {
    const invoice = charge('2024-03-01', 4, { provider: 'antigravity', quality: 'invoice' })
    const rows = consumptionInvoices(
      [invoice, { ...invoice, quality: 'estimate' }, { ...invoice, provider: 'google' }],
      { from: '2024-03-01', to: '2024-03-01' },
    )
    expect(rows).toEqual([invoice])
  })
})

describe('billing statements', () => {
  it('uses the Paris month and compares only the same elapsed days across New Year', () => {
    const view = billingStatement(report, {})
    expect(view.period).toBe('2024-01')
    expect(view.ongoing).toBe(true)
    expect(view.cutoff).toBe('2023-12-10')
    expect(view.previous.map((row) => row.amount)).toEqual([20])
    expect(view.rows).toHaveLength(4)
    expect(view.totals).toEqual([
      { currency: 'EUR', amount: 35.5 },
      { currency: 'USD', amount: 21 },
    ])
    expect(view.timeline.at(-1)?.totals).toEqual(view.totals)
    expect(view.timeline.at(-2)?.totals).toEqual([{ currency: 'EUR', amount: 25 }])
    expect(view.timeline.at(-1)?.period).toBe(view.period)
    expect(view.next).toBeUndefined()
    expect(view.prev).toBe('2023-12')
  })

  it('can read a bill by its start instead of its end, never twice, even for a retired plan', () => {
    const december = billingStatement(report, { period: '2023-12', basis: 'start' })
    expect(december.totals).toEqual([{ currency: 'EUR', amount: 52.5 }])
    expect(december.next).toBe('2024-01')
    expect(december.previous.map((row) => row.amount)).toEqual([12.46])
    const history = billingStatement(report, { period: 'all', basis: 'start', type: 'monthly' })
    expect(history.rows).toHaveLength(5)
    expect(history.rows.filter((row) => row.account === 'former')).toHaveLength(1)
    expect(history.timeline.map((point) => point.period)).toEqual(['2023', '2024'])
    expect(history.timeline.flatMap((point) => point.totals)).toEqual([
      { currency: 'EUR', amount: 64.96 },
      { currency: 'EUR', amount: 8 },
    ])
    expect(billingStatement(report, { type: 'one-time' }).rows.map((r) => r.amount)).toEqual([7])
    expect(billingStatement(report, { type: 'annual' }).rows.map((r) => r.amount)).toEqual([14])
  })

  it('uses the previous calendar year, not a running 12 months, and never mixes currencies', () => {
    const year = billingStatement(report, { period: '2024' })
    expect(year.timeline).toHaveLength(12)
    expect(year.timeline[0]?.period).toBe('2024-01')
    expect(year.timeline[1]?.totals).toEqual([])
    expect(year.cutoff).toBe('2023-01-10')
    expect(year.previous).toEqual([])
    const all = billingStatement(report, { period: 'all' })
    expect(all.rows).toHaveLength(7)
    expect(all.statements.map(([month, lines]) => [month, lines.length])).toEqual([
      ['2024-01', 4],
      ['2023-12', 2],
      ['2023-11', 1],
    ])
    expect(all.statements.flatMap(([, lines]) => lines)).toEqual(all.rows)
    expect(all.totals).toEqual([
      { currency: 'EUR', amount: 72.96 },
      { currency: 'USD', amount: 21 },
    ])
    expect(totalsByCurrency(all.timeline.flatMap((p) => p.totals))).toEqual(all.totals)
  })

  it('filters the comparison, chart, account split and export together', () => {
    const view = billingStatement(report, { provider: 'demo', type: 'monthly' })
    expect(view.totals).toEqual([{ currency: 'EUR', amount: 35.5 }])
    const split = billingBreakdown(view)
    expect(split.groups).toHaveLength(1)
    expect(split.groups[0]?.rows).toMatchObject([
      { label: 'Principal', amount: 27.5, previous: 20 },
      { label: 'former', amount: 8, previous: undefined },
    ])
    const former = billingStatement(report, { provider: 'demo', account: 'former', period: 'all' })
    expect(former.rows).toHaveLength(1)
    expect(former.statements).toHaveLength(1)
    expect(former.totals).toEqual([{ currency: 'EUR', amount: 8 }])
    const csv = billingCsv(former.rows)
    expect(csv.trim().split(/\r?\n/)).toHaveLength(2)
    expect(csv).toContain('former')
    expect(csv).toContain('8,00')
    expect(csv).not.toContain('USD')
  })

  it('does not turn missing months into zero bills, skip a gap for comparisons, or add estimates', () => {
    const sparse = {
      ...report,
      charges: [
        charge('2023-11-12', 25),
        charge('2024-01-06', 30),
        charge('2024-01-08', 5, { quality: 'estimate' }),
      ],
    }
    const view = billingStatement(sparse, {})
    expect(view.previous).toEqual([])
    expect(view.totals).toEqual([{ currency: 'EUR', amount: 30 }])
    const gap = billingStatement(sparse, { period: '2023-12' })
    expect(gap.totals).toEqual([])
    expect(gap.rows).toEqual([])
    expect(gap.next).toBe('2024-01')
    expect(gap.prev).toBe('2023-11')
    expect(billingStatement({ ...report, charges: [] }, {}).rows).toEqual([])
    expect(billingStatement({ ...report, charges: charges.slice(0, 2) }, {}).period).toBe('2023-12')
  })

  it('keeps recorded future period ends but does not claim a like-for-like change', () => {
    const future = billingStatement(
      { ...report, charges: [...charges, charge('2024-01-31', 3)] },
      {},
    )
    expect(future.rows).toHaveLength(5)
    expect(future.previous).toEqual([])
    expect(future.cutoff).toBeUndefined()
  })

  it('handles leap years, short months, and numeric years from router search', () => {
    expect(
      billingStatement({ ...report, fetchedAt: '2024-03-31T17:00:00Z' }, { period: '2024-03' })
        .cutoff,
    ).toBe('2024-02-29')
    expect(
      normalizeBillingSearch({ period: 2023, provider: 'demo', account: 'main' }),
    ).toMatchObject({
      period: 2023,
      provider: 'demo',
      account: 'main',
    })
    expect(
      normalizeBillingSearch({
        period: '2024-13',
        type: [],
        account: 'former',
        provider: 'a/b',
        view: {},
      }),
    ).toEqual({})
    expect(billingStatement(report, { provider: 'missing' }).rows).toEqual([])
  })

  it('rejects impossible and inverted dates and sums currency amounts to the cent', () => {
    const labels = {
      provider: 'demo',
      account: 'main',
      item: 'server',
      resource: 'server',
      quality: 'invoice',
      currency: 'EUR',
      period_start: '2025-02-05',
    }
    expect(
      assembleCharges(
        ['2025-02-29', '2025-02-04'].map((period_end) => ({
          labels: { ...labels, period_end },
          value: 1,
        })),
      ),
    ).toEqual([])
    expect(totalsByCurrency([charge('2024-02-29', 0.1), charge('2024-02-28', 0.2)])).toEqual([
      { currency: 'EUR', amount: 0.3 },
    ])
  })
})
