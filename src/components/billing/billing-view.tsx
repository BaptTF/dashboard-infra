import {
  ArrowRight,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  Download,
  List,
  ListCollapse,
} from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '~/components/empty-state'
import { MetricCard } from '~/components/metric-card'
import { Button } from '~/components/ui/button'
import {
  annualCharges,
  billingAccountLabel,
  billingChargeItemLabel,
  billingItemLabel,
  billingProviderLabel,
  billingQualityLabel,
  eurosEquivalent,
  totalsByCurrency,
} from '~/lib/billing'
import {
  billingCsv,
  billingStatement,
  periodLabel,
  type BillingSearch,
  type BillingStatement,
  type BillingUpdate,
} from '~/lib/billing-view'
import { formatMoney } from '~/lib/format'
import { calendarLabel, formatParisDate } from '~/lib/dates'
import type {
  BillingCharge,
  BillingMonthly,
  BillingQuality,
  BillingRate,
  BillingReport,
} from '~/lib/types'
import { DataTable, type DataTableColumn } from '../data-table'
import { Panel } from '../panel'
import { Badge } from '../ui/badge'
import { BillingControls } from './billing-controls'
import { StatementOverview } from './statement-overview'

function qualityVariant(quality: BillingQuality): 'muted' | 'success' | 'warning' {
  if (quality === 'invoice') return 'success'
  if (quality === 'estimate') return 'warning'
  return 'muted'
}

function QualityBadge({ quality }: { quality: BillingQuality }) {
  return <Badge variant={qualityVariant(quality)}>{billingQualityLabel(quality)}</Badge>
}

function MoneyStack({ rows }: { rows: { currency: string; amount: number }[] }) {
  const totals = totalsByCurrency(rows)
  if (totals.length === 0) return <>—</>
  return (
    <span className="inline-flex flex-wrap gap-x-4 gap-y-1">
      {totals.map((total) => (
        <span key={total.currency}>{formatMoney(total.amount, total.currency)}</span>
      ))}
    </span>
  )
}

function euroHint(amount: number, currency: string, rates: BillingRate[]): string | null {
  if (currency === 'EUR') return null
  const euros = eurosEquivalent(amount, currency, rates)
  if (euros == null) return null
  return `≈ ${formatMoney(euros, 'EUR')}`
}

function lineLabel(provider: string, account: string, item: string): string {
  return `${billingProviderLabel(provider)} ${billingAccountLabel(provider, account)} ${billingChargeItemLabel(provider, item)}`
}

const secondary = 'hidden md:table-cell'

function chargePeriod(row: BillingCharge) {
  const { periodStart: from, periodEnd: to } = row
  return calendarLabel({ from, to })
}

function Resource({ row }: { row: BillingCharge | BillingMonthly }) {
  if (!row.resource || row.resource === row.item) return null
  const identifier = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(row.resource)
  return (
    <span className="text-muted-foreground wrap-anywhere" title={row.resource}>
      {' '}
      · {identifier ? `Réf. ${row.resource.slice(0, 8)}` : row.resource}
    </span>
  )
}

function ProviderCell({ row }: { row: BillingCharge | BillingMonthly }) {
  const charge = 'periodStart' in row
  return (
    <div className="space-y-1">
      <span className="font-medium">{billingProviderLabel(row.provider)}</span>
      <div className="text-muted-foreground space-y-1 text-xs md:hidden">
        <p>
          {billingAccountLabel(row.provider, row.account)} ·{' '}
          {billingChargeItemLabel(row.provider, row.item)}
          <Resource row={row} />
        </p>
        {charge && <p>{chargePeriod(row)}</p>}
        <QualityBadge quality={row.quality} />
      </div>
      {!charge && row.endsAt && (
        <p className="text-warning text-xs">Fin le {formatParisDate(row.endsAt)}</p>
      )}
    </div>
  )
}

function billingColumns<T extends BillingCharge | BillingMonthly>(
  rates: BillingRate[],
  showPeriod: boolean,
): DataTableColumn<T>[] {
  const columns: DataTableColumn<T>[] = [
    {
      key: 'provider',
      header: 'Fournisseur',
      cell: (row) => <ProviderCell row={row} />,
    },
    {
      key: 'account',
      header: 'Compte',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => billingAccountLabel(row.provider, row.account),
    },
    {
      key: 'item',
      header: 'Poste',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <>
          {showPeriod ? billingChargeItemLabel(row.provider, row.item) : billingItemLabel(row.item)}
          <Resource row={row} />
        </>
      ),
    },
  ]
  if (showPeriod)
    columns.push({
      key: 'period',
      header: 'Période',
      className: secondary,
      headerClassName: secondary,
      cell: (row) =>
        'periodStart' in row && <span className="tabular-nums">{chargePeriod(row)}</span>,
    })
  return [
    ...columns,
    {
      key: 'quality',
      header: 'Source',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => <QualityBadge quality={row.quality} />,
    },
    {
      key: 'amount',
      header: 'Montant',
      align: 'right',
      cell: (row) => {
        const hint = euroHint(row.amount, row.currency, rates)
        return (
          <span className="block text-right font-semibold whitespace-nowrap tabular-nums">
            {formatMoney(row.amount, row.currency)}
            {hint ? (
              <span className="text-muted-foreground block text-xs font-normal">{hint}</span>
            ) : null}
          </span>
        )
      },
    },
  ]
}

function billingRowId(row: BillingCharge | BillingMonthly) {
  const key = [row.provider, row.account, row.item, row.resource, row.currency, row.quality]
  if ('periodStart' in row) key.push(row.periodStart, row.periodEnd)
  return key.join(':')
}

function billingRowLabel(row: BillingCharge | BillingMonthly) {
  const label = lineLabel(row.provider, row.account, row.item)
  return 'periodStart' in row ? `${label} ${row.periodEnd}` : label
}

function BillingRates({ report, update }: { report: BillingReport; update: BillingUpdate }) {
  const { monthly, rates } = report
  const annual = annualCharges(report.charges.filter((row) => row.quality !== 'estimate'))
  const estimates = monthly.filter((row) => row.quality === 'estimate')
  function history(type: BillingSearch['type']) {
    return (
      <Button
        variant="ghost"
        className="text-primary px-2 text-[13px]"
        onClick={() =>
          update({ period: 'all', view: undefined, provider: undefined, account: undefined, type })
        }
      >
        {type === 'monthly' ? 'Factures mensuelles' : 'Factures annuelles'}
        <ArrowRight />
      </Button>
    )
  }
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
        <MetricCard
          label="Par mois"
          icon={CalendarDays}
          tone="primary"
          value={<MoneyStack rows={monthly} />}
          hint={
            estimates.length ? (
              <>
                Dont <MoneyStack rows={estimates} /> de tarifs estimés
              </>
            ) : (
              'Tarifs mensuels actifs'
            )
          }
        />
        <MetricCard
          label="Par an"
          icon={CalendarRange}
          tone="info"
          value={<MoneyStack rows={annual} />}
          hint="Dernier renouvellement des contrats annuels, hors mensualités"
        />
      </div>
      <Panel
        title={<span id="mensuel">Tarifs mensuels</span>}
        description="Les estimations du catalogue ne sont pas des factures."
        actions={history('monthly')}
        contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
      >
        <DataTable
          caption="Prix mensuels en cours"
          columns={billingColumns<BillingMonthly>(rates, false)}
          rows={monthly}
          getRowId={billingRowId}
          getRowLabel={billingRowLabel}
          emptyLabel="Aucun prix en cours"
        />
      </Panel>
      <Panel
        title={<span id="annuel">Tarifs annuels</span>}
        actions={history('annual')}
        contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
      >
        <DataTable
          caption="Prix annuel en cours"
          columns={billingColumns<BillingCharge>(rates, true)}
          rows={annual}
          getRowId={billingRowId}
          getRowLabel={billingRowLabel}
          emptyLabel="Aucun prix annuel"
        />
      </Panel>
    </div>
  )
}

function download(rows: BillingCharge[], period: string) {
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', billingCsv(rows)], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `factures-${period === 'all' ? 'historique' : period}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function InvoiceTable({
  rows,
  rates,
  caption,
}: {
  rows: BillingCharge[]
  rates: BillingRate[]
  caption: string
}) {
  return (
    <DataTable
      caption={caption}
      columns={billingColumns<BillingCharge>(rates, true)}
      rows={rows}
      getRowId={billingRowId}
      getRowLabel={billingRowLabel}
    />
  )
}

function MonthlyStatements({
  statements,
  rates,
  update,
}: {
  statements: BillingStatement['statements']
  rates: BillingRate[]
  update: BillingUpdate
}) {
  return (
    <div className="divide-y border-t">
      {statements.map(([month, rows]) => {
        const providers = [...new Set(rows.map((row) => billingProviderLabel(row.provider)))]
        return (
          <details key={month} className="group">
            <summary className="hover:bg-muted/50 group-open:bg-surface-raised flex items-center gap-2 px-4 py-3.5 text-sm sm:gap-4 sm:px-6">
              <ChevronRight
                className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
                aria-hidden="true"
              />
              <span className="shrink-0 sm:min-w-44">
                <span className="block font-medium first-letter:uppercase">
                  {periodLabel(month)}
                </span>
                <span className="text-muted-foreground text-xs">
                  {rows.length} facture{rows.length > 1 && 's'}
                </span>
              </span>
              <span className="text-muted-foreground hidden truncate text-[13px] sm:block">
                {providers.join(' · ')}
              </span>
              <span className="tnum ml-auto text-right font-semibold [&>span]:justify-end">
                <MoneyStack rows={rows} />
              </span>
            </summary>
            <InvoiceTable rows={rows} rates={rates} caption={`Factures · ${periodLabel(month)}`} />
            <div className="flex justify-end border-t px-3 py-1">
              <Button
                variant="ghost"
                className="text-primary text-[13px]"
                onClick={() => update({ period: month })}
              >
                Analyser {periodLabel(month)} <ArrowRight />
              </Button>
            </div>
          </details>
        )
      })}
    </div>
  )
}

export function BillingTables({
  report,
  search,
  update,
}: {
  report: BillingReport
  search: BillingSearch
  update: BillingUpdate
}) {
  const [flat, setFlat] = useState(false)
  if (search.view === 'rates') return <BillingRates report={report} update={update} />
  const view = billingStatement(report, search)
  const { period, rows, latest, statements } = view
  const select: BillingUpdate = (changes) => update({ period, ...changes })
  if (!view.providers.length)
    return (
      <EmptyState
        title="Pas encore de facture"
        description="Les tarifs en cours ne sont pas ajoutés aux montants facturés."
        action={
          <Button variant="outline" onClick={() => update({ view: 'rates' })}>
            Voir les tarifs
          </Button>
        }
      />
    )
  return (
    <div className="space-y-4 sm:space-y-5">
      <BillingControls view={view} search={search} update={select} />
      <StatementOverview view={view} search={search} update={select} />
      <Panel
        title={
          <span id="factures" className="flex items-center gap-2">
            Factures <Badge variant="muted">{rows.length}</Badge>
          </span>
        }
        description={`${periodLabel(period)} · Par ${search.basis === 'start' ? 'début' : 'fin'} de période, hors estimations.`}
        contentClassName={rows.length ? 'px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0' : ''}
        actions={
          <>
            {statements.length > 1 && (
              <Button variant="ghost" size="sm" onClick={() => setFlat(!flat)}>
                {flat ? <ListCollapse /> : <List />}
                {flat ? 'Par mois' : 'Liste complète'}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={!rows.length}
              onClick={() => download(rows, period)}
            >
              <Download />
              Exporter en CSV
            </Button>
          </>
        }
      >
        {statements.length > 1 && !flat ? (
          <MonthlyStatements statements={statements} rates={report.rates} update={select} />
        ) : rows.length ? (
          <InvoiceTable rows={rows} rates={report.rates} caption="Factures du relevé" />
        ) : (
          <EmptyState
            title="Aucune facture pour cette sélection"
            description="Un mois sans relevé ne signifie pas que la dépense est nulle."
            action={
              latest ? (
                <Button variant="outline" onClick={() => select({ period: latest })}>
                  Voir {periodLabel(latest)}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() =>
                    select({
                      period: 'all',
                      provider: undefined,
                      account: undefined,
                      type: undefined,
                    })
                  }
                >
                  Voir toutes les factures
                </Button>
              )
            }
          />
        )}
      </Panel>
    </div>
  )
}
