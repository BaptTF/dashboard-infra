import { redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { setResponseHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { getPrometheusConfig, PrometheusClient } from '~/lib/prometheus.server'
import { SPEND_WINDOWS } from '~/lib/dates'
import { fetchSpendReport } from '~/lib/spend.server'
import type { SpendDashboard } from '~/lib/types'

const windowInput = z.object({
  unit: z.literal('tokens').optional(),
  window: z.enum(SPEND_WINDOWS).catch('1m'),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
})

function noStore() {
  setResponseHeaders(
    new Headers({
      'Cache-Control': 'private, no-store, max-age=0',
      Vary: 'Cookie, Authorization',
    }),
  )
}

export const getConsumptionReport = createServerFn({ method: 'GET' })
  .validator(windowInput)
  .handler(async ({ data }): Promise<SpendDashboard> => {
    noStore()
    if (!data.unit) {
      throw redirect({
        href: '/consommation',
        to: '.',
        search: true,
        reloadDocument: true,
        replace: true,
      })
    }
    const config = getPrometheusConfig()
    const client = config.baseUrl ? new PrometheusClient(config.baseUrl, config.timeoutMs) : null
    const report = await fetchSpendReport(client, config, data.window, new Date(), data)
    if (report.configured && report.error) throw new Error(report.error)
    return report
  })
