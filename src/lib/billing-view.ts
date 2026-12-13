import {
  billingAccountLabel,
  billingChargeItemLabel,
  billingProviderLabel,
  billingQualityLabel,
  billingRole,
  chargesByPeriod,
  formatBillingMonth,
  isAnnualProvider,
  oneTimeCharges,
  totalsByCurrency,
} from './billing'
import { monthStart, moveDay, parisDay } from './dates'
import { normalizeProvider } from './providers'
import type { BillingCharge, BillingReport, CalendarDates } from './types'

export interface BillingSearch {
  view?: 'rates'
  period?: string | number
  basis?: 'start'
  type?: 'monthly' | 'annual' | 'one-time'
  provider?: string
  account?: string
}

export function normalizeBillingSearch(search: Record<string, unknown>): BillingSearch {
  const { period, view, basis, type } = search
  const provider = billingRole(search.provider)
  const result: BillingSearch = {}
  if (view === 'rates') result.view = view
  if (basis === 'start') result.basis = basis
  if (type === 'monthly' || type === 'annual' || type === 'one-time') result.type = type
  if (provider) {
    result.provider = provider
    const account = billingRole(search.account)
    if (account) result.account = account
  }
  if (
    (typeof period === 'number' || typeof period === 'string') &&
    /^(?:all|[1-9]\d{3}(?:-(?:0[1-9]|1[0-2]))?)$/.test(String(period))
  ) {
    result.period = String(period).length === 4 ? Number(period) : String(period)
  }
  return result
}

export function periodLabel(period: string) {
  return period === 'all' ? 'Tout l’historique' : formatBillingMonth(period)
}

export type BillingUpdate = (changes: BillingSearch) => void

function monthOffset(month: string, offset: number) {
  return monthStart(`${month}-01`, offset).slice(0, 7)
}

function previousCutoff(today: string, year: boolean) {
  const month = monthOffset(today.slice(0, 7), year ? -12 : -1)
  const end = moveDay(`${monthOffset(month, 1)}-01`, -1)
  const day = month + today.slice(7)
  return day > end ? end : day
}

function unique(values: string[]) {
  return [...new Set(values)].sort()
}

function isInvoice(row: BillingCharge) {
  return row.quality === 'invoice' || row.quality === 'declared'
}

export function consumptionInvoices(
  charges: BillingCharge[],
  { from, to }: Required<CalendarDates>,
) {
  return charges.filter(
    (row) =>
      isInvoice(row) &&
      normalizeProvider(row.provider) !== 'other' &&
      row.periodEnd >= from &&
      row.periodEnd <= to,
  )
}

export function billingStatement(
  report: Pick<BillingReport, 'charges' | 'monthly' | 'fetchedAt'>,
  search: BillingSearch,
) {
  const today = parisDay(new Date(report.fetchedAt))
  const current = today.slice(0, 7)
  const field = search.basis === 'start' ? 'periodStart' : 'periodEnd'
  const invoices = report.charges.filter(isInvoice)
  const providers = unique(invoices.map((row) => row.provider))
  const accounts = unique(
    invoices.filter((row) => row.provider === search.provider).map((row) => row.account),
  )
  const purchases = new Set(oneTimeCharges(invoices, report.monthly))
  const filtered = invoices
    .filter((row) => {
      if (search.provider && row.provider !== search.provider) return false
      if (search.account && row.account !== search.account) return false
      if (search.type === 'one-time') return purchases.has(row)
      if (search.type === 'annual') return isAnnualProvider(row.provider)
      if (search.type === 'monthly') return !isAnnualProvider(row.provider) && !purchases.has(row)
      return true
    })
    .sort((a, b) => b[field].localeCompare(a[field]))

  const months = unique([current, ...invoices.map((row) => row[field].slice(0, 7))])
  const first = months[0] ?? current
  const last = months.at(-1) ?? current
  const latest = filtered.find((row) => row[field].slice(0, 7) <= current)?.[field].slice(0, 7)
  const period = String(search.period ?? latest ?? current)
  const all = period === 'all'
  const year = period.length === 4
  const previousPeriod = all
    ? undefined
    : year
      ? String(Number(period) - 1)
      : monthOffset(period, -1)
  const nextPeriod = all ? undefined : year ? String(Number(period) + 1) : monthOffset(period, 1)
  const ongoing = !all && today.startsWith(period)
  const rows = all ? filtered : filtered.filter((row) => row[field].startsWith(period))
  const cutoff =
    ongoing && !rows.some((row) => row[field] > today) ? previousCutoff(today, year) : undefined
  const previous =
    rows.length && previousPeriod && (cutoff || period < today.slice(0, period.length))
      ? filtered.filter(
          (row) => row[field].startsWith(previousPeriod) && (!cutoff || row[field] <= cutoff),
        )
      : []

  const years = unique(months.map((month) => month.slice(0, 4)))
  const buckets = chargesByPeriod(filtered, field, all ? 4 : 7)
  const windowStart = monthOffset(last, -11)
  const anchor = all || year ? windowStart : monthOffset(period, -5)
  const windowMonth = anchor < windowStart ? anchor : windowStart
  const start = year ? `${period}-01` : windowMonth < first ? first : windowMonth
  const points = all
    ? years
    : Array.from({ length: 12 }, (_, i) => monthOffset(start, i)).filter(
        (key) => year || key <= last,
      )
  const timeline = points.map((key) => ({
    period: key,
    totals: totalsByCurrency(buckets.get(key) ?? []),
    disabled: !all && (key > last || key < first),
  }))

  return {
    period,
    all,
    year,
    current,
    ongoing,
    cutoff,
    previousPeriod,
    prev: period > first.slice(0, period.length) ? previousPeriod : undefined,
    next: period < last.slice(0, period.length) ? nextPeriod : undefined,
    months,
    years,
    providers,
    accounts,
    latest,
    timeline,
    rows,
    statements: year || all ? [...chargesByPeriod(rows, field, 7)] : [],
    previous,
    totals: totalsByCurrency(rows),
    previousTotals: totalsByCurrency(previous),
  }
}

export type BillingStatement = ReturnType<typeof billingStatement>

export function billingBreakdown(view: BillingStatement, account?: string) {
  const lines = [...view.rows, ...view.previous]
  const providers = unique(lines.map((row) => row.provider))
  const provider = providers.length === 1 ? providers[0] : undefined
  const field = account ? 'item' : provider ? 'account' : 'provider'
  const label = (key: string) =>
    !provider
      ? billingProviderLabel(key)
      : account
        ? billingChargeItemLabel(provider, key)
        : billingAccountLabel(provider, key)
  const groups = totalsByCurrency(lines).map(({ currency }) => {
    const byKey = (rows: BillingCharge[]) => {
      const values = new Map<string, number>()
      for (const row of rows) {
        if (row.currency !== currency) continue
        const key = row[field]
        values.set(key, (values.get(key) ?? 0) + Math.round(row.amount * 100))
      }
      return new Map([...values].map(([key, cents]) => [key, cents / 100]))
    }
    const current = byKey(view.rows)
    const previous = byKey(view.previous)
    const rows = unique([...current.keys(), ...previous.keys()])
      .map((key) => ({
        key,
        label: label(key),
        amount: current.get(key),
        previous: previous.get(key),
      }))
      .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))
    return {
      currency,
      total: view.totals.find((total) => total.currency === currency)?.amount,
      rows,
    }
  })
  return { provider, field, groups }
}

export function billingCsv(rows: BillingCharge[]) {
  const columns = [
    'Fournisseur',
    'Compte',
    'Poste',
    'Ressource',
    'Début',
    'Fin',
    'Source',
    'Devise',
    'Montant',
  ]
  const lines = rows.map((row) => [
    billingProviderLabel(row.provider),
    billingAccountLabel(row.provider, row.account),
    billingChargeItemLabel(row.provider, row.item),
    row.resource,
    row.periodStart,
    row.periodEnd,
    billingQualityLabel(row.quality),
    row.currency,
    row.amount.toFixed(2).replace('.', ','),
  ])
  return [columns, ...lines]
    .map((line) => line.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';'))
    .join('\r\n')
}
