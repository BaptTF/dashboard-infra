import { ArrowDownRight, ArrowUpRight, ChevronRight, Minus } from 'lucide-react'
import { Badge } from '~/components/ui/badge'
import { Card } from '~/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip'
import { billingProviderLabel, totalsByCurrency, type MoneyTotal } from '~/lib/billing'
import {
  billingBreakdown,
  periodLabel,
  type BillingSearch,
  type BillingStatement,
  type BillingUpdate,
} from '~/lib/billing-view'
import { calendarLabel } from '~/lib/dates'
import { formatMoney, formatPercent } from '~/lib/format'
import { cn } from '~/lib/utils'
import { DateBasis } from './billing-controls'

interface StatementProps {
  view: BillingStatement
  search: BillingSearch
  update: BillingUpdate
}

function color(currency: string) {
  if (currency === 'EUR') return 'var(--chart-1)'
  if (currency === 'USD') return 'var(--chart-2)'
  return `var(--chart-${3 + (currency.charCodeAt(0) % 6)})`
}

function Currency({ currency }: { currency: string }) {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium">
      <span
        className="size-2 rounded-sm"
        aria-hidden="true"
        style={{ background: color(currency) }}
      />
      {currency}
    </span>
  )
}

function Delta({ amount, previous, currency }: MoneyTotal & { previous?: number }) {
  if (previous == null) return null
  const cents = Math.round((amount - previous) * 100)
  const Icon = cents === 0 ? Minus : cents < 0 ? ArrowDownRight : ArrowUpRight
  return (
    <span
      className={cn(
        'tnum inline-flex items-center gap-0.5 text-xs font-medium whitespace-nowrap',
        cents === 0 ? 'text-muted-foreground' : cents < 0 ? 'text-success' : 'text-warning',
      )}
      title={`Période précédente : ${formatMoney(previous, currency)}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {cents === 0
        ? 'Stable'
        : `${cents < 0 ? '−' : '+'}${formatMoney(Math.abs(cents) / 100, currency)}`}
    </span>
  )
}

function comparison(view: BillingStatement) {
  if (!view.previousPeriod) return 'Cumul de toutes les périodes enregistrées'
  if (!view.previous.length) return 'Pas de période comparable'
  const from = view.previousPeriod + (view.year ? '-01-01' : '-01')
  return `Comparaison : ${view.cutoff ? calendarLabel({ from, to: view.cutoff }) : periodLabel(view.previousPeriod)}`
}

const shortMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' })

function Timeline({ view, update }: Pick<StatementProps, 'view' | 'update'>) {
  const { timeline, period, all, year } = view
  const currencies = totalsByCurrency(timeline.flatMap((point) => point.totals)).map(
    (v) => v.currency,
  )
  const peak = Math.max(1, ...timeline.flatMap((p) => p.totals.map((row) => row.amount)))
  const unit = 10 ** Math.floor(Math.log10(peak / 8))
  const scale = Math.ceil(peak / (4 * unit)) * 4 * unit
  const selected = timeline.findIndex((point) => point.period === period)
  const mobileFirst = Math.max(0, Math.min(selected - 3, timeline.length - 6))
  const first = timeline[0]?.period
  const last = timeline.at(-1)?.period
  return (
    <div className="mt-auto pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-muted-foreground text-xs font-medium">
          {all ? (
            'Par année'
          ) : year ? (
            `Mois de ${period}`
          ) : (
            <>
              <span className="hidden sm:inline">
                {periodLabel(first ?? '')} – {periodLabel(last ?? '')}
              </span>
              <span className="sm:hidden">Évolution mensuelle</span>
            </>
          )}
        </h3>
        <div className="flex gap-3">
          {currencies.map((currency) => (
            <Currency key={currency} currency={currency} />
          ))}
        </div>
      </div>
      <div
        role="group"
        aria-label={all ? 'Factures par année' : 'Factures par mois'}
        className="relative mt-5 pl-7 sm:pl-10"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 flex h-32 flex-col justify-between sm:h-40"
        >
          {[4, 3, 2, 1, 0].map((line) => (
            <div key={line} className="relative h-0 pl-7 sm:pl-10">
              <span className="text-muted-foreground tnum absolute top-0 left-0 -translate-y-1/2 text-[10px] sm:text-xs">
                {((scale * line) / 4).toLocaleString('fr-FR', { notation: 'compact' })}
              </span>
              <div className={cn('border-chart-grid border-t', line && 'border-dashed')} />
            </div>
          ))}
        </div>
        <div className="relative flex">
          {timeline.map((point, i) => {
            const active = point.period === period
            const title = periodLabel(point.period)
            const values =
              point.totals.map((row) => formatMoney(row.amount, row.currency)).join(' · ') ||
              'Sans facture'
            const month = all
              ? title
              : shortMonth.format(new Date(`${point.period}-01`)).replace('.', '')
            return (
              <Tooltip key={point.period}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    disabled={point.disabled}
                    aria-pressed={active}
                    className={cn(
                      'group hover:bg-muted/60 focus-visible:bg-muted/60 relative flex min-w-0 flex-1 flex-col items-center rounded-md disabled:opacity-45',
                      active && 'bg-accent/60',
                      !year && !all && (i < mobileFirst || i >= mobileFirst + 6) && 'max-sm:hidden',
                    )}
                    onClick={() => !active && update({ period: point.period })}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-32 w-[78%] max-w-14 items-end justify-center gap-[2px] sm:h-40 sm:w-[70%] sm:gap-1"
                    >
                      {point.totals.length === 0 ? (
                        <span className="bg-muted-foreground/50 mb-1 h-0.5 w-2 rounded-full" />
                      ) : (
                        currencies.map((currency) => {
                          const value = point.totals.find(
                            (row) => row.currency === currency,
                          )?.amount
                          return (
                            <span
                              key={currency}
                              className={cn(
                                'max-w-6 flex-1 rounded-t-[3px] transition-opacity group-hover:opacity-100 sm:rounded-t-[5px]',
                                !active && !all && !year && 'opacity-70',
                              )}
                              style={{
                                background: color(currency),
                                height: value ? `max(2px, ${(value / scale) * 100}%)` : 0,
                              }}
                            />
                          )
                        })
                      )}
                    </span>
                    <span
                      className={cn(
                        'mt-2 mb-1 text-[11px] font-medium sm:text-xs',
                        active ? 'text-primary font-semibold' : 'text-muted-foreground',
                      )}
                    >
                      <span className={cn(year && 'max-sm:hidden')}>{month}</span>
                      {year && <span className="sm:hidden">{point.period.slice(5)}</span>}
                    </span>
                    <span className="sr-only">
                      {all ? '' : ` · ${title}`} : {values}
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <span className="block font-medium first-letter:uppercase">{title}</span>
                  <span className="tnum">{values}</span>
                </TooltipContent>
              </Tooltip>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Breakdown({ view, search, update }: StatementProps) {
  const { field, groups, provider } = billingBreakdown(view, search.account)
  const subject = { provider: 'fournisseur', account: 'compte', item: 'poste' }[field]
  return (
    <Card className="flex min-w-0 flex-col p-4 sm:p-6">
      <h2 className="font-semibold tracking-tight">
        Par {subject}
        {provider && (
          <span className="text-muted-foreground font-normal">
            {' '}
            · {billingProviderLabel(provider)}
          </span>
        )}
      </h2>
      {groups.length ? (
        groups.map(({ currency, rows, total }) => (
          <section key={currency} className="mt-5 space-y-2">
            <div className="flex items-center justify-between gap-3 border-b pb-2">
              <Currency currency={currency} />
              <span className="tnum text-sm font-semibold">
                {total ? formatMoney(total, currency) : '—'}
              </span>
            </div>
            {rows.map((row) => {
              const share = row.amount && total ? row.amount / total : 0
              const canFilter = field !== 'item'
              const contents = (
                <>
                  <span className="flex items-center gap-2">
                    <span className="font-medium wrap-anywhere">{row.label}</span>
                    {share > 0 && (
                      <span className="text-muted-foreground tnum text-xs">
                        {formatPercent(share)}
                      </span>
                    )}
                    <span className="tnum ml-auto text-right font-medium whitespace-nowrap">
                      {row.amount ? formatMoney(row.amount, currency) : '—'}
                    </span>
                    {canFilter && (
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-3.5 shrink-0"
                      />
                    )}
                  </span>
                  <span className="mt-1.5 flex min-h-4 items-center gap-3">
                    <span className="bg-track h-1.5 flex-1 overflow-hidden rounded-full">
                      <span
                        className="block h-full rounded-full"
                        style={{ background: color(currency), width: `${100 * share}%` }}
                      />
                    </span>
                    {row.previous && row.amount ? (
                      <Delta amount={row.amount} previous={row.previous} currency={currency} />
                    ) : (
                      view.previous.length > 0 && (
                        <span className="text-muted-foreground text-xs">
                          {row.previous
                            ? `Avant : ${formatMoney(row.previous, currency)}`
                            : 'Absent du relevé précédent'}
                        </span>
                      )
                    )}
                  </span>
                </>
              )
              return canFilter ? (
                <button
                  key={row.key}
                  type="button"
                  className="hover:bg-muted -mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-1.5 text-left text-[13px]"
                  onClick={() =>
                    update(
                      field === 'provider'
                        ? { provider: row.key, account: undefined }
                        : { provider, account: row.key },
                    )
                  }
                >
                  <span className="sr-only">Filtrer sur </span>
                  {contents}
                </button>
              ) : (
                <div key={row.key} className="py-1.5 text-[13px]">
                  {contents}
                </div>
              )
            })}
          </section>
        ))
      ) : (
        <p className="text-muted-foreground mt-5 text-sm">Pas de répartition disponible.</p>
      )}
      {view.previous.length > 0 && view.previousPeriod && (
        <div className="mt-auto pt-4">
          <button
            type="button"
            className="bg-surface-raised hover:bg-accent flex w-full flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-left text-xs"
            onClick={() => update({ period: view.previousPeriod })}
          >
            <span>
              <span className="text-muted-foreground block">
                {view.cutoff ? 'À la même date' : 'Relevé précédent'}
              </span>
              <span className="tnum mt-1 flex flex-wrap gap-x-3 font-semibold">
                {view.previousTotals.map(({ amount, currency }) => (
                  <span key={currency}>{formatMoney(amount, currency)}</span>
                ))}
              </span>
            </span>
            <span className="text-primary flex items-center gap-1 font-medium">
              Voir {periodLabel(view.previousPeriod)}{' '}
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}
    </Card>
  )
}

export function StatementOverview(props: StatementProps) {
  const { view, search, update } = props
  return (
    <div className="grid min-w-0 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
      <Card
        className="flex min-w-0 flex-col p-4 sm:p-6"
        role="region"
        aria-label="Montants facturés"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex flex-wrap items-center gap-2 font-semibold tracking-tight">
            <span className="first-letter:uppercase">{periodLabel(view.period)}</span>
            {view.ongoing && (
              <Badge variant="info" className="max-sm:hidden">
                En cours
              </Badge>
            )}
          </h2>
          <DateBasis search={search} update={update} />
        </div>
        <div
          className="mt-2 flex flex-wrap gap-x-7 gap-y-3 sm:gap-x-9"
          aria-live="polite"
          aria-atomic="true"
        >
          {view.totals.map(({ amount, currency }) => (
            <div key={currency}>
              <div className="tnum text-[26px] leading-tight font-semibold tracking-[-0.04em] sm:text-[34px]">
                {formatMoney(amount, currency)}
              </div>
              <Delta
                amount={amount}
                currency={currency}
                previous={view.previousTotals.find((row) => row.currency === currency)?.amount}
              />
            </div>
          ))}
          {!view.totals.length && (
            <span className="text-muted-foreground py-1 text-sm">Aucun montant enregistré</span>
          )}
        </div>
        <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-xs">
          {view.ongoing && (
            <Badge variant="info" className="sm:hidden">
              En cours
            </Badge>
          )}
          {comparison(view)}
        </p>
        <Timeline view={view} update={update} />
      </Card>
      <Breakdown {...props} />
    </div>
  )
}
