import { ArrowDown, ArrowUp, Database, Search, Users } from 'lucide-react'
import { useState } from 'react'
import { DataTable, type DataTableColumn } from '~/components/data-table'
import { EmptyState } from '~/components/empty-state'
import { Panel } from '~/components/panel'
import { Badge } from '~/components/ui/badge'
import {
  formatCurrency,
  formatDecimal,
  formatPercent,
  formatTokens,
  formatTokensExact,
} from '~/lib/format'
import {
  buildHermesRows,
  buildSpendRows,
  filterSpendRows,
  groupHermesByProvider,
  groupSpendByModel,
  groupSpendByProvider,
  type HermesViewRow,
  type SpendGrouping,
  type SpendViewRow,
} from '~/lib/spend-view'
import { cn } from '~/lib/utils'
import type { LeoUser, SpendReport } from '~/lib/types'

const secondary = 'hidden md:table-cell'

function RowLabel({
  label,
  depth,
  rank,
  share,
}: {
  label: string
  depth: number
  rank?: number
  share?: number
}) {
  return (
    <p
      className={cn(
        'break-words',
        depth === 0 && 'text-sm font-semibold',
        depth === 1 && 'text-sm font-medium',
        depth >= 2 && 'text-muted-foreground text-[13px] font-normal',
      )}
    >
      {label}
      {depth === 0 && rank != null && share != null ? (
        <span className="text-muted-foreground ml-2 text-[11px] font-normal">
          #{rank} · {formatPercent(share)}
        </span>
      ) : null}
    </p>
  )
}

function MobileStat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="inline-flex items-baseline gap-1">
      <dt>{label}</dt>
      <dd className="tnum text-foreground font-medium" title={title}>
        {value}
      </dd>
    </div>
  )
}

function spendColumns(grouping: SpendGrouping): DataTableColumn<SpendViewRow>[] {
  return [
    {
      key: 'name',
      header:
        grouping === 'model'
          ? 'Modèle · fournisseur · clé'
          : grouping === 'provider'
            ? 'Fournisseur · clé · modèle'
            : 'Clé · fournisseur · modèle',
      cell: (row, depth) => (
        <div>
          <RowLabel label={row.label} depth={depth} />
          {depth === 0 && row.shareOfCost != null && (
            <div className="text-muted-foreground tnum mt-1 flex items-center gap-2 text-[11px] md:hidden">
              <div className="bg-track h-1 w-16 rounded-full">
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: `${100 * row.shareOfCost}%` }}
                />
              </div>
              {formatPercent(row.shareOfCost)}
            </div>
          )}
          {row.kind === 'model' &&
          row.cost > 0 &&
          row.tokensIn + row.tokensOut + row.cacheRead === 0 ? (
            <Badge
              variant="muted"
              className="mt-1"
              title="Coût reconstruit sans compteur de tokens associé"
            >
              coût seul, sans tokens
            </Badge>
          ) : null}
          <dl className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] md:hidden">
            <MobileStat
              label="Entrée"
              value={formatTokens(row.tokensIn)}
              title={formatTokensExact(row.tokensIn)}
            />
            <MobileStat
              label="Cache lu"
              value={formatTokens(row.cacheRead)}
              title={formatTokensExact(row.cacheRead)}
            />
            <MobileStat
              label="Sortie"
              value={formatTokens(row.tokensOut)}
              title={formatTokensExact(row.tokensOut)}
            />
          </dl>
        </div>
      ),
    },
    {
      key: 'cost',
      header: 'Coût',
      align: 'right',
      cell: (row) => <span className="tnum text-sm font-medium">{formatCurrency(row.cost)}</span>,
    },
    {
      key: 'part',
      header: 'Part du coût',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row, depth) =>
        depth === 0 && row.shareOfCost != null ? (
          <div className="tnum text-muted-foreground flex items-center justify-end gap-2 text-xs">
            <div className="bg-track hidden h-1.5 w-20 rounded-full lg:block">
              <div
                className="bg-primary h-full rounded-full"
                style={{ width: `${100 * row.shareOfCost}%` }}
              />
            </div>
            <span className="w-14">{formatPercent(row.shareOfCost)}</span>
          </div>
        ) : null,
    },
    {
      key: 'in',
      header: 'Entrée',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <span className="tnum" title={formatTokensExact(row.tokensIn)}>
          {formatTokens(row.tokensIn)}
        </span>
      ),
    },
    {
      key: 'cache',
      header: 'Cache lu',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <span className="tnum" title={formatTokensExact(row.cacheRead)}>
          {formatTokens(row.cacheRead)}
        </span>
      ),
    },
    {
      key: 'out',
      header: 'Sortie',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <span className="tnum" title={formatTokensExact(row.tokensOut)}>
          {formatTokens(row.tokensOut)}
        </span>
      ),
    },
  ]
}

function sessionFact(row: HermesViewRow): { label: string; value: string; title: string } {
  if (row.sessionsDisplay === 'detail') {
    return {
      label: 'Sessions',
      value: 'détail',
      title:
        "Détail par modèle, visible en dépliant. Ces sessions ne s'ajoutent pas au total des personnes.",
    }
  }
  if (row.sessionsDisplay === 'scoped') {
    return {
      label: 'Sessions fournisseur',
      value: formatDecimal(row.sessions),
      title:
        "Sessions de cette ligne pour ce fournisseur seulement. Ce n'est pas le total de la personne, et ces lignes ne s'ajoutent pas au pied.",
    }
  }
  if (row.sessionsDisplay === 'model') {
    return {
      label: 'Sessions modèle',
      value: formatDecimal(row.sessions),
      title:
        "Sessions de ce modèle. Ce n'est pas le total de la personne, et ces lignes ne s'ajoutent pas au pied.",
    }
  }
  return {
    label: 'Sessions',
    value: formatDecimal(row.sessions),
    title: 'Sessions comptées une fois pour cette ligne.',
  }
}

function hermesColumns(grouping: SpendGrouping): DataTableColumn<HermesViewRow>[] {
  return [
    {
      key: 'name',
      header:
        grouping === 'provider'
          ? 'Fournisseur · personne · modèle'
          : 'Personne · fournisseur · modèle',
      cell: (row, depth) => (
        <div>
          <RowLabel label={row.label} depth={depth} rank={row.rank} share={row.shareOfCost} />
          <dl className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] md:hidden">
            <MobileStat
              label="Entrée"
              value={formatTokens(row.tokensIn)}
              title={formatTokensExact(row.tokensIn)}
            />
            <MobileStat
              label="Cache lu"
              value={formatTokens(row.cacheRead)}
              title={formatTokensExact(row.cacheRead)}
            />
            <MobileStat
              label="Cache écrit"
              value={formatTokens(row.cacheWrite)}
              title={formatTokensExact(row.cacheWrite)}
            />
            <MobileStat
              label="Sortie"
              value={formatTokens(row.tokensOut)}
              title={formatTokensExact(row.tokensOut)}
            />
            <MobileStat
              label={sessionFact(row).label}
              value={sessionFact(row).value}
              title={sessionFact(row).title}
            />
          </dl>
        </div>
      ),
    },
    {
      key: 'cost',
      header: 'Coût',
      align: 'right',
      cell: (row) => (
        <span className="tnum text-sm font-medium">{formatCurrency(row.costUsd)}</span>
      ),
    },
    {
      key: 'in',
      header: 'Entrée',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <span className="tnum" title={formatTokensExact(row.tokensIn)}>
          {formatTokens(row.tokensIn)}
        </span>
      ),
    },
    {
      key: 'read',
      header: 'Cache lu',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <span className="tnum" title={formatTokensExact(row.cacheRead)}>
          {formatTokens(row.cacheRead)}
        </span>
      ),
    },
    {
      key: 'write',
      header: 'Cache écrit',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <span className="tnum" title={formatTokensExact(row.cacheWrite)}>
          {formatTokens(row.cacheWrite)}
        </span>
      ),
    },
    {
      key: 'out',
      header: 'Sortie',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => (
        <span className="tnum" title={formatTokensExact(row.tokensOut)}>
          {formatTokens(row.tokensOut)}
        </span>
      ),
    },
    {
      key: 'sessions',
      header: 'Sessions',
      align: 'right',
      className: secondary,
      headerClassName: secondary,
      cell: (row) => {
        const fact = sessionFact(row)
        if (row.sessionsDisplay === 'detail') {
          return (
            <span className="text-muted-foreground text-xs" title={fact.title}>
              {fact.value}
            </span>
          )
        }
        const suffix =
          row.sessionsDisplay === 'scoped'
            ? 'fournisseur'
            : row.sessionsDisplay === 'model'
              ? 'modèle'
              : null
        return (
          <span className="tnum" title={fact.title}>
            {fact.value}
            {suffix ? (
              <span className="text-muted-foreground ml-1 text-[11px] font-normal">{suffix}</span>
            ) : null}
          </span>
        )
      },
    },
  ]
}

const sortOptions = { cost: 'Coût', tokensIn: 'Entrée', cacheRead: 'Cache lu', tokensOut: 'Sortie' }

export function BifrostTable({
  report,
  onlyKeys,
  grouping,
}: {
  report: SpendReport
  onlyKeys?: string[]
  grouping: SpendGrouping
}) {
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<keyof typeof sortOptions>('cost')
  const [ascending, setAscending] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const byKey = buildSpendRows(
    report.people.filter((row) => !onlyKeys || onlyKeys.includes(row.virtualKey)),
    'bifrost',
  )
  const tree =
    grouping === 'model'
      ? groupSpendByModel(byKey)
      : grouping === 'provider'
        ? groupSpendByProvider(byKey)
        : byKey
  const filtering = !!query.trim()
  const rows = filterSpendRows(tree, query)
  const sortRows = (list: SpendViewRow[]): SpendViewRow[] =>
    list
      .map((row) => ({ ...row, children: sortRows(row.children) }))
      .sort(
        (a, b) =>
          (ascending ? 1 : -1) * (a[order] - b[order]) || a.label.localeCompare(b.label, 'fr'),
      )
  const heading = {
    key: 'Clés Bifrost',
    provider: 'Fournisseurs Bifrost',
    model: 'Modèles Bifrost',
  }[grouping]
  const direction = ascending ? 'croissant' : 'décroissant'
  const sorted = sortRows(rows)
  const limit = 10
  const shorten = !filtering && sorted.length > limit

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Database className="size-3.5" aria-hidden="true" />
          {heading}
          <span className="text-muted-foreground bg-muted tnum rounded-md px-2 py-0.5 text-xs font-medium">
            {rows.length}
          </span>
        </span>
      }
      description={
        filtering ? 'Les totaux du tableau portent sur les résultats de recherche.' : undefined
      }
      contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
      className="overflow-hidden"
      actions={
        <div className="flex w-full flex-wrap items-center gap-2">
          <label className="bg-surface-raised focus-within:ring-ring flex h-9 min-w-32 flex-1 items-center gap-2 rounded-md border px-2.5 focus-within:ring-2 sm:min-w-60">
            <Search className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
            <input
              type="search"
              placeholder="Clé, fournisseur, modèle…"
              aria-label="Rechercher dans le détail Bifrost"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="placeholder:text-muted-foreground w-full min-w-0 bg-transparent text-[13px] outline-none focus-visible:outline-none"
            />
          </label>
          <div className="flex items-center rounded-md border text-[13px]">
            <select
              aria-label="Trier le détail Bifrost par"
              className="bg-card h-[34px] rounded-l-md pl-2"
              value={order}
              onChange={(e) => setOrder(e.target.value as keyof typeof sortOptions)}
            >
              {Object.entries(sortOptions).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="hover:bg-muted grid size-[34px] place-items-center rounded-r-md"
              aria-label={`Ordre ${direction}, inverser le tri`}
              onClick={() => setAscending(!ascending)}
            >
              {ascending ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
            </button>
          </div>
        </div>
      }
    >
      {rows.length === 0 ? (
        <EmptyState
          title={filtering ? 'Aucun résultat' : 'Aucune clé Bifrost'}
          description={
            filtering
              ? 'Essayez une autre clé, un fournisseur ou un modèle.'
              : 'Aucun compteur Bifrost ne porte de consommation sur cette fenêtre.'
          }
          icon={Database}
          className="py-6"
        />
      ) : (
        <DataTable
          caption={`Consommation Bifrost par ${{ key: 'clé', provider: 'fournisseur', model: 'modèle' }[grouping]}, tri : ${sortOptions[order]}, ordre ${direction}.`}
          columns={spendColumns(grouping)}
          rows={shorten && !showAll ? sorted.slice(0, limit) : sorted}
          expandMatches={filtering}
          getRowId={(row) => row.id}
          getRowLabel={(row) => row.label}
          getSubRows={(row) => row.children}
          footer={spendFooter(rows, filtering, shorten && !showAll)}
        />
      )}
      {shorten && (
        <button
          type="button"
          className="text-primary hover:bg-accent w-full border-t py-3 text-[13px] font-medium"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? 'Réduire la liste' : `Afficher les ${sorted.length} lignes`}
        </button>
      )}
    </Panel>
  )
}

function spendFooter(rows: SpendViewRow[], filtering: boolean, shortened: boolean) {
  const total = rows.reduce(
    (sum, row) => ({
      cost: sum.cost + row.cost,
      tokensIn: sum.tokensIn + row.tokensIn,
      tokensOut: sum.tokensOut + row.tokensOut,
      cacheRead: sum.cacheRead + row.cacheRead,
    }),
    { cost: 0, tokensIn: 0, tokensOut: 0, cacheRead: 0 },
  )
  return [
    filtering ? 'Total filtré' : shortened ? `Total · ${rows.length} lignes` : 'Total',
    formatCurrency(total.cost),
    total.cost > 0 ? formatPercent(1) : '—',
    formatTokens(total.tokensIn),
    formatTokens(total.cacheRead),
    formatTokens(total.tokensOut),
  ]
}

export function HermesTable({
  title,
  description,
  users,
  other,
  otherLabel,
  agent,
  grouping,
}: {
  title: string
  description: string
  users: LeoUser[]
  other: LeoUser | null
  otherLabel: string
  agent: 'leo' | 'lea'
  grouping: SpendGrouping
}) {
  const byPerson = buildHermesRows(users, other, otherLabel)
  const rows = grouping === 'provider' ? groupHermesByProvider(byPerson) : byPerson
  const personSessions = byPerson.reduce((sum, row) => sum + row.sessions, 0)
  const heading =
    grouping === 'provider' ? `Hermes ${agent === 'leo' ? 'Léo' : 'Léa'} · fournisseurs` : title

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Users className="size-3.5" aria-hidden="true" />
          {heading}
        </span>
      }
      description={`${description} Le total compte chaque session une seule fois.`}
      contentClassName="px-0 pb-0 sm:px-0 sm:pb-0 lg:px-0"
      className="overflow-hidden"
    >
      {rows.length === 0 ? (
        <EmptyState
          title={`Aucune personne ${agent === 'leo' ? 'Léo' : 'Léa'}`}
          description="Les jauges Hermes sont absentes ou vides pour cette fenêtre."
          icon={Users}
          className="py-6"
        />
      ) : (
        <DataTable
          caption={
            grouping === 'provider'
              ? `Consommation Hermes ${agent} par fournisseur, dépliable jusqu’aux modèles.`
              : `Consommation Hermes ${agent}, dépliable jusqu’aux modèles.`
          }
          columns={hermesColumns(grouping)}
          rows={rows}
          getRowId={(row) => row.id}
          getRowLabel={(row) => row.label}
          getSubRows={(row) => row.children}
          footer={hermesFooter(rows, grouping === 'provider' ? personSessions : undefined)}
        />
      )}
    </Panel>
  )
}

function hermesFooter(rows: HermesViewRow[], personSessions?: number) {
  const total = rows.reduce(
    (sum, row) => ({
      costUsd: sum.costUsd + row.costUsd,
      tokensIn: sum.tokensIn + row.tokensIn,
      tokensOut: sum.tokensOut + row.tokensOut,
      cacheRead: sum.cacheRead + row.cacheRead,
      cacheWrite: sum.cacheWrite + row.cacheWrite,
      sessions: sum.sessions + row.sessions,
    }),
    { costUsd: 0, tokensIn: 0, tokensOut: 0, cacheRead: 0, cacheWrite: 0, sessions: 0 },
  )
  const sessions = personSessions ?? total.sessions
  return [
    <span key="total">
      Total
      <span className="text-muted-foreground mt-0.5 block text-[11px] font-normal md:hidden">
        Sessions personnes {formatDecimal(sessions)}
      </span>
    </span>,
    formatCurrency(total.costUsd),
    formatTokens(total.tokensIn),
    formatTokens(total.cacheRead),
    formatTokens(total.cacheWrite),
    formatTokens(total.tokensOut),
    formatDecimal(sessions),
  ]
}
