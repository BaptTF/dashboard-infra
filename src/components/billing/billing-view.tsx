import { CalendarDays, CalendarRange, ReceiptText, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import {
  annualCharges,
  billingAccountLabel,
  billingChargeItemLabel,
  billingItemLabel,
  billingProviderLabel,
  billingQualityLabel,
  eurosEquivalent,
  oneTimeCharges,
  totalsByCurrency,
} from '~/lib/billing'
import { formatMoney } from '~/lib/format'
import { calendarLabel, formatParisDate, validDay } from '~/lib/dates'
import type { BillingCharge, BillingMonthly, BillingQuality, BillingRate } from '~/lib/types'
import { DataTable, type DataTableColumn } from '../data-table'
import { Panel } from '../panel'
import { Badge } from '../ui/badge'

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
    <span className="flex flex-wrap gap-x-4 gap-y-1">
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

function SectionAmount({ rows }: { rows: { currency: string; amount: number }[] }) {
  return (
    <p className="tnum text-xl leading-none font-semibold tracking-tight">
      <MoneyStack rows={rows} />
    </p>
  )
}

const secondary = 'hidden md:table-cell'

function chargePeriod(row: BillingCharge) {
  const { periodStart: from, periodEnd: to } = row
  return validDay(from) && validDay(to) && from <= to
    ? calendarLabel({ from, to })
    : `${from} → ${to}`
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

const monthlyColumns = (rates: BillingRate[]): DataTableColumn<BillingMonthly>[] => [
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
    cell: (row) => billingItemLabel(row.item),
  },
  {
    key: 'quality',
    header: 'Qualité',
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
        <span className="block text-right tabular-nums">
          {formatMoney(row.amount, row.currency)}
          {hint ? <span className="text-muted-foreground block text-xs">{hint}</span> : null}
        </span>
      )
    },
  },
]

const chargeColumns = (rates: BillingRate[]): DataTableColumn<BillingCharge>[] => [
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
        {billingChargeItemLabel(row.provider, row.item)}
        <Resource row={row} />
      </>
    ),
  },
  {
    key: 'period',
    header: 'Période',
    className: secondary,
    headerClassName: secondary,
    cell: (row) => <span className="tabular-nums">{chargePeriod(row)}</span>,
  },
  {
    key: 'quality',
    header: 'Qualité',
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
        <span className="block text-right tabular-nums">
          {formatMoney(row.amount, row.currency)}
          {hint ? <span className="text-muted-foreground block text-xs">{hint}</span> : null}
        </span>
      )
    },
  },
]

export function BillingTables({
  charges,
  monthly,
  rates,
}: {
  charges: BillingCharge[]
  monthly: BillingMonthly[]
  rates: BillingRate[]
}) {
  const annual = annualCharges(charges)
  const oneTime = oneTimeCharges(charges, monthly)
  const [provider, setProvider] = useState('')
  const providers = [...new Set(charges.map((charge) => charge.provider))].sort()
  const filter = providers.includes(provider) ? provider : ''
  const invoices = filter ? charges.filter((charge) => charge.provider === filter) : charges
  const sections = [
    { id: 'mensuel', title: 'Par mois', icon: CalendarDays, rows: monthly },
    { id: 'annuel', title: 'Par an', icon: CalendarRange, rows: annual },
    { id: 'ponctuel', title: 'Achats ponctuels', icon: ShoppingBag, rows: oneTime },
    { id: 'factures', title: 'Factures', icon: ReceiptText, rows: charges },
  ]
  return (
    <div className="space-y-5">
      <nav
        className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5"
        aria-label="Montants par catégorie"
      >
        {sections.map(({ id, title, icon: Icon, rows }) => (
          <a
            key={id}
            href={`#${id}`}
            className="monitoring-panel bg-card hover:border-primary/40 rounded-lg border p-3.5 transition-colors sm:p-5"
          >
            <div className="text-muted-foreground mb-3 flex min-h-6 items-center gap-2 text-xs font-medium sm:text-sm">
              <Icon className="text-primary size-4 shrink-0" aria-hidden="true" />
              {title}
            </div>
            <SectionAmount rows={rows} />
          </a>
        ))}
      </nav>
      <Panel
        title={<span id="mensuel">Par mois</span>}
        description="Tarifs en cours, y compris les estimations du catalogue Hetzner."
        contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
      >
        <DataTable
          caption="Prix mensuels en cours"
          columns={monthlyColumns(rates)}
          rows={monthly}
          getRowId={(row) =>
            [row.provider, row.account, row.item, row.resource, row.currency, row.quality].join(':')
          }
          getRowLabel={(row) => lineLabel(row.provider, row.account, row.item)}
          emptyLabel="Aucun prix en cours"
        />
      </Panel>
      <Panel
        title={<span id="annuel">Par an</span>}
        description="Dernier renouvellement annuel de chaque compte."
        contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
      >
        <DataTable
          caption="Prix annuel en cours"
          columns={chargeColumns(rates)}
          rows={annual}
          getRowId={(row) =>
            [
              row.provider,
              row.account,
              row.item,
              row.resource,
              row.currency,
              row.quality,
              row.periodStart,
              row.periodEnd,
            ].join(':')
          }
          getRowLabel={(row) =>
            `${lineLabel(row.provider, row.account, row.item)} ${row.periodEnd}`
          }
          emptyLabel="Aucun prix annuel"
        />
      </Panel>
      <Panel
        title={<span id="ponctuel">Achats ponctuels</span>}
        description="Paiements sans abonnement mensuel ou annuel."
        contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
      >
        <DataTable
          caption="Liste des achats ponctuels"
          columns={chargeColumns(rates)}
          rows={oneTime}
          getRowId={(row) =>
            [
              row.provider,
              row.account,
              row.item,
              row.resource,
              row.currency,
              row.quality,
              row.periodStart,
              row.periodEnd,
            ].join(':')
          }
          getRowLabel={(row) =>
            `${lineLabel(row.provider, row.account, row.item)} ${row.periodEnd}`
          }
          emptyLabel="Aucun achat ponctuel"
        />
      </Panel>
      <Panel
        title={<span id="factures">Factures</span>}
        description="Cumul des périodes facturées, hors estimations et tarifs en cours."
        contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
        actions={
          <div className="flex flex-wrap items-center gap-4">
            <SectionAmount rows={invoices} />
            <select
              aria-label="Filtrer les factures par fournisseur"
              value={filter}
              onChange={(event) => setProvider(event.target.value)}
              className="bg-card h-9 rounded-md border px-3 text-[13px]"
            >
              <option value="">Tous les fournisseurs</option>
              {providers.map((value) => (
                <option key={value} value={value}>
                  {billingProviderLabel(value)}
                </option>
              ))}
            </select>
          </div>
        }
      >
        <DataTable
          caption="Toutes les factures"
          columns={chargeColumns(rates)}
          rows={invoices}
          getRowId={(row) =>
            [
              row.provider,
              row.account,
              row.item,
              row.resource,
              row.currency,
              row.quality,
              row.periodStart,
              row.periodEnd,
            ].join(':')
          }
          getRowLabel={(row) =>
            `${lineLabel(row.provider, row.account, row.item)} ${row.periodEnd}`
          }
          emptyLabel="Aucune facture"
        />
      </Panel>
    </div>
  )
}
