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
    queryKey: ['consumption', 'report', window, from, to],
    queryFn: () => getConsumptionReport({ data: { window, from, to } }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })

export const billingReportQueryOptions = () =>
  queryOptions({
    queryKey: ['billing', 'report'],
    queryFn: () => getBillingReport(),
    staleTime: 30_000,
  })
