import { ChartColumnStacked } from 'lucide-react'
import { Chart, type ChartTable } from '~/components/chart'
import { EmptyState } from '~/components/empty-state'
import { Panel } from '~/components/panel'
import { TimeRangePicker } from '~/components/time-range-picker'
import { formatParisDateTime, formatUtcDate, formatUtcDayTime } from '~/lib/dates'
import { formatCurrency } from '~/lib/format'
import { groupSpendCurveByProvider } from '~/lib/spend'
import type { SpendGranularity, SpendHistory } from '~/lib/types'
import { spendSeries, type SpendGrouping, type BucketMode } from '~/lib/spend-view'

function granularityLabel(granularity: SpendGranularity): string {
  if (granularity === '15min') return '15 min UTC'
  return granularity === 'hour'
    ? 'heure UTC'
    : granularity === '6h'
      ? '6 h UTC'
      : granularity === '12h'
        ? '12 h UTC'
        : 'jour UTC'
}

function granularityDetail(granularity: SpendGranularity): string {
  return granularity === 'day'
    ? 'Points journaliers en UTC'
    : `${granularityLabel(granularity)} pour le live · jour UTC pour le backfill`
}

export function SpendHistoryPanel({
  data,
  bucket,
  windowLabel,
  onlyKeys,
  filterLabel,
  grouping,
}: {
  data: SpendHistory
  bucket?: BucketMode
  windowLabel: string
  onlyKeys?: string[]
  filterLabel?: string
  grouping: SpendGrouping
}) {
  const keySeries = onlyKeys
    ? data.series.filter((entry) => onlyKeys.includes(entry.virtualKey))
    : data.series
  const lines =
    grouping !== 'key'
      ? groupSpendCurveByProvider(data.providerSlices, onlyKeys, grouping).map((entry) => ({
          name: entry.label,
          points: entry.points,
        }))
      : keySeries.map((entry) => ({ name: entry.virtualKey, points: entry.points }))
  const noun = { key: 'clé', provider: 'fournisseur', model: 'modèle' }[grouping]
  const canZoom = data.granularity !== 'day'
  const mode = !canZoom
    ? 'day'
    : (bucket ?? (Date.parse(data.to) - Date.parse(data.from) > 3 * 86400000 ? 'day' : 'fine'))
  const chartSeries = spendSeries(lines, mode)
  const fine = canZoom
  const tableRows = lines
    .flatMap((entry) => entry.points.map((point) => ({ name: entry.name, point })))
    .sort((a, b) => b.point.timestamp - a.point.timestamp)
    .map(({ name, point }) => [
      <span
        key={`${name}-${point.timestamp}`}
        className="whitespace-nowrap"
        title={
          fine ? formatUtcDayTime(point.timestamp * 1000) : formatUtcDate(point.timestamp * 1000)
        }
      >
        {fine ? formatUtcDayTime(point.timestamp * 1000) : formatUtcDate(point.timestamp * 1000)}
      </span>,
      name,
      formatCurrency(point.value),
    ])
  const pointCount = lines.reduce((total, entry) => total + entry.points.length, 0)
  const curveTotal = lines.reduce(
    (total, entry) => total + entry.points.reduce((sum, point) => sum + point.value, 0),
    0,
  )
  const firstSampleAt = lines.reduce((first, entry) => {
    const point = entry.points[0]
    return point && point.timestamp < first ? point.timestamp : first
  }, Number.POSITIVE_INFINITY)
  const firstSample = Number.isFinite(firstSampleAt) ? firstSampleAt * 1000 : null
  const lastSampleAt = lines.reduce((last, entry) => {
    const point = entry.points[entry.points.length - 1]
    return point && point.timestamp > last ? point.timestamp : last
  }, Number.NEGATIVE_INFINITY)
  const lastSample = Number.isFinite(lastSampleAt) ? lastSampleAt * 1000 : null
  const table: ChartTable = {
    columns: [
      { label: fine ? 'Date/heure UTC' : 'Jour UTC' },
      { label: { key: 'Clé', provider: 'Fournisseur', model: 'Modèle' }[grouping] },
      { label: 'Coût', align: 'right' },
    ],
    rows: tableRows,
    // The table contains every point; the footer repeats the exact raw sum so
    // rounded rows cannot hide a missing bucket.
    footer:
      lines.length > 0
        ? [
            'Total',
            `${lines.length} ${noun}${lines.length > 1 ? 's' : ''}`,
            formatCurrency(curveTotal),
          ]
        : undefined,
    note:
      lines.length > 0
        ? 'Relevés à la précision d’origine, toutes séries comprises. Total exact ; lignes arrondies au centime.'
        : undefined,
  }
  const unitLabel = mode === 'day' ? 'jour UTC' : granularityLabel(data.granularity)
  const detailLabel = granularityDetail(mode === 'day' ? 'day' : data.granularity)
  const scope = filterLabel ?? (onlyKeys?.length ? onlyKeys.join(', ') : null)
  const chartStepSeconds = mode === 'day' ? 86400 : data.stepSeconds

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <ChartColumnStacked className="size-3.5" aria-hidden="true" />
          Coût dans le temps
        </span>
      }
      description={`${scope ? `${scope} · ` : ''}${windowLabel} · par ${unitLabel}`}
      contentClassName="pb-2 sm:pb-2"
      actions={
        <>
          {canZoom && (
            <TimeRangePicker
              param="bucket"
              value={mode}
              label="Précision du graphique"
              size="sm"
              history="replace"
              options={[
                {
                  value: 'fine',
                  label: granularityLabel(data.granularity)
                    .replace(' UTC', '')
                    .replace('heure', 'Heure'),
                },
                { value: 'day', label: 'Jour' },
              ]}
            />
          )}
          <span className="bg-border hidden h-5 w-px sm:mx-1 sm:block" aria-hidden="true" />
          <TimeRangePicker
            param="group"
            value={grouping}
            label="Regroupement de la courbe et des tableaux"
            size="sm"
            history="replace"
            options={[
              { value: 'key', label: 'Par clé' },
              { value: 'provider', label: 'Par fournisseur' },
              { value: 'model', label: 'Par modèle' },
            ]}
          />
        </>
      }
    >
      {lines.length === 0 ? (
        <EmptyState
          title={onlyKeys?.length ? 'Aucune donnée pour cette clé' : 'Pas encore d’historique'}
          description={
            onlyKeys?.length
              ? `Aucun point Bifrost pour ${onlyKeys.join(', ')} sur cette période.`
              : 'Aucun compteur Bifrost exploitable sur cette période. La courbe ne complète jamais les jours manquants.'
          }
          icon={ChartColumnStacked}
        />
      ) : (
        <div>
          <Chart
            series={chartSeries}
            unit="currency"
            ariaLabel={`Coût Bifrost ${scope ? `pour ${scope} ` : ''}par ${unitLabel}, barres empilées par ${noun}, pour ${windowLabel}`}
            description={`Barres empilées des coûts Bifrost par ${unitLabel}, par ${noun}. La hauteur d'une colonne est le coût du créneau. ${detailLabel}. Totaux identiques à la somme des points.`}
            height={300}
            rankedLegend={`Répartition par ${noun}`}
            xLabelMode={mode === 'fine' ? 'utc-time' : 'utc-day'}
            table={{
              ...table,
              summaryHint:
                firstSample && lastSample
                  ? `${formatUtcDate(firstSample)} – ${formatUtcDate(lastSample)}`
                  : undefined,
            }}
            stepSeconds={chartStepSeconds}
            variant="bar"
            dataKey={`bifrost-${data.window}-${mode === 'day' ? 'day' : data.granularity}${grouping !== 'key' ? `-${grouping}` : ''}${onlyKeys?.length ? `-${onlyKeys.join('-')}` : ''}${data.window === 'custom' ? `-${data.from}-${data.to.slice(0, 10)}` : ''}`}
            emptyTitle="Aucun point dans cette période"
          />
          {pointCount === 1 ? (
            <p className="text-muted-foreground text-xs">
              1 mesure isolée ; le point reste affiché tel quel.
            </p>
          ) : null}
          <details className="text-muted-foreground text-xs">
            <summary className="hover:text-foreground inline-flex min-h-8 items-center gap-1.5 font-medium">
              Méthode de calcul
            </summary>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Coûts reconstruits depuis les compteurs Bifrost, backfill inclus ; totaux identiques
                à la somme des points.
              </span>
              <span>
                Première mesure UTC :{' '}
                <strong className="text-foreground font-medium">
                  {firstSample
                    ? fine
                      ? formatUtcDayTime(firstSample)
                      : formatUtcDate(firstSample)
                    : 'inconnue'}
                </strong>
              </span>
              <span>
                Dernière mesure UTC :{' '}
                <strong className="text-foreground font-medium">
                  {lastSample
                    ? fine
                      ? formatUtcDayTime(lastSample)
                      : formatUtcDate(lastSample)
                    : 'inconnue'}
                </strong>
              </span>
              <span>
                {data.window === 'all'
                  ? 'Depuis le début (recherche limitée à 2 ans)'
                  : `Période sélectionnée (Paris) : ${formatParisDateTime(data.from)} → ${formatParisDateTime(data.to)}`}
              </span>
              <span>Source UTC · backfill journalier daté au jour consommé.</span>
              <span>Le jour UTC à cheval sur le début de période est exclu du backfill.</span>
            </div>
          </details>
        </div>
      )}
    </Panel>
  )
}
