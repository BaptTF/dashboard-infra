import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Database, FlaskConical } from 'lucide-react'
import { DashboardPage } from '~/components/dashboard-page'
import { EmptyState } from '~/components/empty-state'
import { usePublishFreshness } from '~/components/freshness'
import { PageSkeleton, QueryState } from '~/components/query-state'
import { StatusBanner } from '~/components/status-banner'
import { TimeRangePicker } from '~/components/time-range-picker'
import { PeriodPicker } from '~/components/period-picker'
import { Badge } from '~/components/ui/badge'
import { SpendHistoryPanel } from '~/components/consumption/spend-history-panel'
import { SpendSummary } from '~/components/consumption/spend-summary'
import { BifrostTable, HermesTable } from '~/components/consumption/spend-tables'
import { SourceNotes } from '~/components/consumption/source-notes'
import { UpdateIndicator } from '~/components/update-indicator'
import { calendarSelection, normalizePeriod } from '~/lib/dates'
import { hasHermesWindow } from '~/lib/spend'
import { billingReportQueryOptions, consumptionReportQueryOptions } from '~/lib/queries'
import {
  includesAgent,
  includesBifrost,
  normalizeSpendGrouping,
  selectedBifrostKey,
  type SpendGrouping,
  type BucketMode,
  type SpendSource,
} from '~/lib/spend-view'
import type { CalendarDates, SpendWindow } from '~/lib/types'

interface ConsumptionSearch extends CalendarDates {
  window: SpendWindow
  source: SpendSource
  group: SpendGrouping
  bucket?: BucketMode
}

function normalizeSource(value: unknown): SpendSource {
  return value === 'bifrost' || value === 'leo' || value === 'lea' ? value : 'all'
}

export const Route = createFileRoute('/consommation')({
  validateSearch: (search: Record<string, unknown>): ConsumptionSearch => {
    const { range, ...dates } = normalizePeriod(search.window, search)
    return {
      window: range,
      ...dates,
      source: normalizeSource(search.source),
      group: normalizeSpendGrouping(search.group),
      bucket: search.bucket === 'day' || search.bucket === 'fine' ? search.bucket : undefined,
    }
  },
  loaderDeps: ({ search: { window, from, to, source } }) => ({
    window,
    from,
    to,
    invoices: source === 'all',
  }),
  loader: async ({ context, deps }) => {
    const request = Promise.all([
      context.queryClient.prefetchQuery(consumptionReportQueryOptions(deps.window, deps)),
      deps.invoices && context.queryClient.prefetchQuery(billingReportQueryOptions()),
    ])
    // Same rule as the subscriptions page: SSR waits, client navigation does not.
    if (typeof window === 'undefined') await request
  },
  head: () => ({
    meta: [{ title: 'Consommation — Pilotage IA' }],
  }),
  component: ConsumptionPage,
})

const sourceOptions = [
  { value: 'all', label: 'Tout' },
  { value: 'bifrost', label: 'Bifrost' },
  { value: 'leo', label: 'Léo', title: 'Clé Bifrost hermes-leo et détail Hermes par personne' },
  { value: 'lea', label: 'Léa', title: 'Clé Bifrost hermes-lea et détail Hermes par personne' },
] as const

function ConsumptionPage() {
  const search = Route.useSearch()
  const reportQuery = useQuery(consumptionReportQueryOptions(search.window, search))
  const billing = useQuery({ ...billingReportQueryOptions(), enabled: search.source === 'all' })
  const billingError = search.source === 'all' && billing.isError
  const report = reportQuery.data

  usePublishFreshness({
    fetchedAt: report?.fetchedAt,
    lastSuccessAt: report?.fetchedAt ? new Date(report.fetchedAt).getTime() : null,
    stale: reportQuery.isError,
    failed: reportQuery.isError,
    partial: Boolean(report?.hermesError) || billingError,
    loading: reportQuery.isPending && report === undefined,
    source: 'consommation',
  })

  return (
    <DashboardPage
      title="Consommation"
      badge={
        report?.mockMode ? (
          <Badge variant="muted">
            <FlaskConical aria-hidden="true" />
            Démo
          </Badge>
        ) : null
      }
      actions={
        <>
          <PeriodPicker param="window" value={search.window} reference={report?.fetchedAt} />
          <TimeRangePicker
            param="source"
            value={search.source}
            options={sourceOptions}
            label="Source de consommation"
            className="w-full sm:w-auto"
          />
          <UpdateIndicator active={reportQuery.isFetching} />
        </>
      }
    >
      <QueryState
        query={reportQuery}
        ariaLabel="Chargement de la consommation"
        skeleton={<PageSkeleton cards={4} />}
        emptyTitle="Aucune consommation"
        emptyDescription="Aucune série Bifrost ou Hermes pour cette période."
        staleMessage={
          reportQuery.isError
            ? 'La dernière actualisation a échoué. Les valeurs déjà reçues restent affichées.'
            : null
        }
      >
        {(data) => {
          if (!data.configured) {
            return (
              <div className="space-y-4">
                <StatusBanner tone="info" title="Prometheus n’est pas configuré">
                  Renseignez <code className="font-mono text-[11px]">PROMETHEUS_URL</code> côté
                  serveur. En développement,{' '}
                  <code className="font-mono text-[11px]">npm run dev:mock</code> fournit des
                  données déterministes.
                </StatusBanner>
                <EmptyState
                  title="Aucune source de consommation"
                  description="La page reste accessible ; les requêtes fixes s’exécuteront dès que PROMETHEUS_URL sera disponible."
                  icon={Database}
                />
              </div>
            )
          }

          const summary = (
            <SpendSummary
              report={data}
              source={search.source}
              dates={calendarSelection(new Date(data.fetchedAt), search.window, search)}
              billing={billing.data}
              billingError={billingError}
            />
          )
          const hasData =
            data.people.some((person) => person.origin === 'bifrost') ||
            data.leo.length > 0 ||
            data.leoOther != null ||
            data.lea.length > 0 ||
            data.leaOther != null

          if (!hasData) {
            return (
              <div className="space-y-4">
                {summary}
                <EmptyState
                  title="Aucune consommation sur cette période"
                  description={`Aucun relevé pour « ${data.windowLabel} ». Essayez une autre période.`}
                  icon={Database}
                />
                {data.hermesError && (
                  <StatusBanner tone="warning" title="Relevé partiel">
                    {data.hermesError}
                  </StatusBanner>
                )}
              </div>
            )
          }

          const selectedKey = selectedBifrostKey(search.source)
          const bifrostHasData = data.people.some(
            (person) =>
              person.origin === 'bifrost' &&
              (selectedKey == null || person.virtualKey === selectedKey),
          )
          const filteredHasData =
            (includesBifrost(search.source) && bifrostHasData) ||
            (includesAgent(search.source, 'leo') &&
              (data.leo.length > 0 || data.leoOther != null)) ||
            (includesAgent(search.source, 'lea') && (data.lea.length > 0 || data.leaOther != null))
          const hermesAvailable = hasHermesWindow(data.window) && !data.hermesError
          const onlyKeys = selectedKey ? [selectedKey] : undefined

          return (
            <div className="space-y-5">
              {data.hermesError && (
                <StatusBanner tone="warning" title="Relevé partiel">
                  {data.hermesError}
                </StatusBanner>
              )}
              {summary}

              {bifrostHasData ? (
                <SpendHistoryPanel
                  data={data.history}
                  windowLabel={data.windowLabel}
                  onlyKeys={onlyKeys}
                  grouping={search.group}
                  bucket={search.bucket}
                />
              ) : null}

              {filteredHasData ? (
                <>
                  {bifrostHasData ? (
                    <BifrostTable report={data} onlyKeys={onlyKeys} grouping={search.group} />
                  ) : null}
                  {hermesAvailable && includesAgent(search.source, 'leo') ? (
                    <HermesTable
                      title="Hermes Léo · personnes Telegram"
                      description="Cron, API et TUI figurent dans « Hors Telegram »."
                      users={data.leo}
                      other={data.leoOther}
                      otherLabel="Hors Telegram"
                      agent="leo"
                      grouping={search.group}
                    />
                  ) : null}
                  {hermesAvailable && includesAgent(search.source, 'lea') ? (
                    <HermesTable
                      title="Hermes Léa · Telegram et OpenClaw"
                      description="OpenClaw est compté à la date des transcriptions."
                      users={data.lea}
                      other={data.leaOther}
                      otherLabel="Hors Telegram"
                      agent="lea"
                      grouping={search.group}
                    />
                  ) : null}
                  {!hasHermesWindow(data.window) &&
                  (includesAgent(search.source, 'leo') || includesAgent(search.source, 'lea')) ? (
                    <p className="text-muted-foreground text-[13px]">
                      Vue Hermes par personne indisponible sur cette période. Choisissez « Mois en
                      cours », « 3 mois », « 6 mois » ou « 1 an » pour voir les sessions.
                    </p>
                  ) : null}
                </>
              ) : (
                <EmptyState
                  title="Aucune consommation pour cette source"
                  description={
                    search.source === 'leo' || search.source === 'lea'
                      ? `Aucun compteur Bifrost ni aucune jauge Hermes ne porte de valeur pour ${selectedKey} sur la période.`
                      : 'Aucun compteur Bifrost ne porte de valeur sur la période.'
                  }
                  icon={Database}
                />
              )}

              <SourceNotes />
            </div>
          )
        }}
      </QueryState>
    </DashboardPage>
  )
}
