import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { getBillingReport } from '~/functions/billing.functions'
import { getConsumptionReport } from '~/functions/consumption.functions'
import { getQuotaHistory, getSubscriptionsOverview } from '~/functions/subscriptions.functions'
import type { CalendarDates, HistoryRange, QuotaWindow, SpendWindow } from './types'

export const subscriptionOverviewQueryOptions = () =>
  queryOptions({
    queryKey: ['subscriptions', 'overview'],
    queryFn: () => getSubscriptionsOverview(),
    staleTime: 30_000,
  })

export const quotaHistoryQueryOptions = (
  window: QuotaWindow,
  range: HistoryRange,
  { from, to }: CalendarDates = {},
) =>
  queryOptions({
    queryKey: ['subscriptions', 'history', window, range, from, to],
    queryFn: () => getQuotaHistory({ data: { window, range, from, to } }),
    staleTime: 60_000,
    // Changing a filter keeps the previous curve on screen while the next
    // request runs, instead of flashing an empty panel.
    placeholderData: keepPreviousData,
  })

export const consumptionReportQueryOptions = (
  window: SpendWindow,
  { from, to }: CalendarDates = {},
) =>
  queryOptions({
    queryKey: ['consumption', 'report', 'tokens', window, from, to],
    queryFn: async () => {
      const report = await getConsumptionReport({ data: { unit: 'tokens', window, from, to } })
      if (report.history.unit !== 'tokens') {
        throw new Error('L’unité du relevé a changé. Rechargez la page pour afficher les tokens.')
      }
      return report
    },
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })

export const billingReportQueryOptions = () =>
  queryOptions({
    queryKey: ['billing', 'report'],
    queryFn: () => getBillingReport(),
    staleTime: 30_000,
  })
