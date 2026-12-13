import { Link } from '@tanstack/react-router'
import { ArrowUpRight, ChevronDown, ReceiptText } from 'lucide-react'
import { useId, useState } from 'react'
import { Card } from '~/components/ui/card'
import {
  billingAccountLabel,
  billingChargeItemLabel,
  billingProviderLabel,
  totalsByCurrency,
} from '~/lib/billing'
import { consumptionInvoices } from '~/lib/billing-view'
import { calendarLabel } from '~/lib/dates'
import { formatMoney } from '~/lib/format'
import type { BillingReport, CalendarDates } from '~/lib/types'
import { cn } from '~/lib/utils'

export function InvoiceSummary({
  dates,
  billing,
  failed,
}: {
  dates: Required<CalendarDates>
  billing?: BillingReport
  failed: boolean
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const rows = consumptionInvoices(billing?.charges ?? [], dates)
  const totals = totalsByCurrency(rows)
  const unavailable = failed || billing?.error || billing?.configured === false
  const partial = billing?.sources.some(
    (source) => !source.success || source.partial || source.stale,
  )
  const hint = unavailable
    ? 'Relevé indisponible'
    : !billing
      ? 'Chargement…'
      : partial
        ? 'Relevé incomplet'
        : rows.length
          ? `${rows.length} facture${rows.length > 1 ? 's' : ''} · fin de période`
          : 'Aucune facture enregistrée'
  return (
    <>
      <button
        type="button"
        aria-controls={id}
        aria-expanded={open}
        className="monitoring-panel bg-card hover:border-primary/50 aria-expanded:border-primary/50 flex min-w-0 flex-col rounded-lg border p-3.5 text-left transition-colors sm:p-5"
        onClick={() => setOpen(!open)}
      >
        <span className="text-muted-foreground flex w-full items-center justify-between gap-1 text-xs font-medium sm:text-sm">
          <span className="inline-flex items-center gap-1">
            Factures IA{' '}
            <ChevronDown className={cn('size-3.5', open && 'rotate-180')} aria-hidden="true" />
          </span>
          <span className="bg-primary/10 text-primary hidden size-8 items-center justify-center rounded-md sm:flex">
            <ReceiptText aria-hidden="true" className="size-4" />
          </span>
        </span>
        <span className="tnum mt-2 flex flex-wrap gap-x-3 gap-y-1 text-2xl leading-none font-semibold tracking-[-0.04em] sm:text-[30px]">
          {totals.length && !unavailable
            ? totals.map(({ currency, amount }) => (
                <span key={currency}>{formatMoney(amount, currency)}</span>
              ))
            : '—'}
        </span>
        <span
          className={cn(
            'mt-2 text-xs leading-relaxed',
            unavailable || partial ? 'text-warning' : 'text-muted-foreground',
          )}
        >
          {hint}
        </span>
      </button>
      <Card id={id} hidden={!open} className="order-last col-span-full min-w-0 p-4 sm:p-5">
        <h2 className="font-semibold tracking-tight">Factures IA · {calendarLabel(dates)}</h2>
        <p className="text-muted-foreground mt-1 text-[13px]">
          Les factures et paiements déclarés sont classés par fin de période, comme dans
          Facturation. Un abonnement est compté une seule fois, sans répartition par clé, personne
          ou modèle.
        </p>
        {!unavailable && rows.length > 0 ? (
          <ul className="scroll-shadow mt-3 max-h-72 divide-y overflow-y-auto border-t">
            {rows.map((row) => (
              <li
                key={[
                  row.provider,
                  row.account,
                  row.item,
                  row.resource,
                  row.quality,
                  row.currency,
                  row.periodStart,
                  row.periodEnd,
                ].join(':')}
              >
                <Link
                  to="/facturation"
                  search={{
                    period: row.periodEnd.slice(0, 7),
                    provider: row.provider,
                    account: row.account,
                  }}
                  className="hover:bg-muted flex items-center gap-3 px-1 py-3 text-sm focus-visible:-outline-offset-2"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <span className="font-medium wrap-anywhere">
                      {billingProviderLabel(row.provider)} ·{' '}
                      {billingAccountLabel(row.provider, row.account)} ·{' '}
                      {billingChargeItemLabel(row.provider, row.item)}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {calendarLabel({ from: row.periodStart, to: row.periodEnd })}
                    </span>
                  </span>
                  <span className="tnum font-semibold">
                    {formatMoney(row.amount, row.currency)}
                  </span>
                  <ArrowUpRight className="text-primary size-4 shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Link
            to="/facturation"
            search={{ period: 'all' }}
            className="text-primary mt-3 inline-block text-sm font-medium"
          >
            Consulter l’historique des factures
          </Link>
        )}
      </Card>
    </>
  )
}
