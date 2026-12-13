import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ReceiptText,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import { useSyncExternalStore, type ComponentProps, type ReactNode } from 'react'
import { Button } from '~/components/ui/button'
import { billingAccountLabel, billingProviderLabel } from '~/lib/billing'
import {
  periodLabel,
  type BillingSearch,
  type BillingStatement,
  type BillingUpdate,
} from '~/lib/billing-view'
import { cn } from '~/lib/utils'

function Choices({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'bg-card text-muted-foreground flex items-center gap-0.5 rounded-[10px] border p-[3px] text-[13px] font-medium shadow-xs',
        '[&_button]:hover:text-foreground [&_button]:aria-pressed:bg-accent [&_button]:aria-pressed:text-accent-foreground [&_button]:flex [&_button]:h-8 [&_button]:flex-1 [&_button]:items-center [&_button]:justify-center [&_button]:gap-2 [&_button]:rounded-[7px] [&_button]:px-3 [&_button]:whitespace-nowrap',
        className,
      )}
    >
      {children}
    </div>
  )
}

type Controls = { search: BillingSearch; update: BillingUpdate }

export function BillingMode({ search, update }: Controls) {
  return (
    <Choices label="Vue de facturation" className="w-full sm:w-auto">
      <button type="button" aria-pressed={!search.view} onClick={() => update({ view: undefined })}>
        <ReceiptText aria-hidden="true" className="hidden size-4 sm:block" />
        Relevés
      </button>
      <button
        type="button"
        aria-pressed={search.view === 'rates'}
        onClick={() => update({ view: 'rates' })}
      >
        <RefreshCw aria-hidden="true" className="hidden size-4 sm:block" />
        <span>
          Tarifs<span className="max-sm:sr-only"> en cours</span>
        </span>
      </button>
    </Choices>
  )
}

function InteractiveSelect(props: ComponentProps<'select'>) {
  const ready = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  )
  return <select {...props} disabled={!ready} />
}

function Select({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string
  value?: string
  onChange: (value: string) => void
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <InteractiveSelect
        aria-label={label}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          'bg-card hover:border-primary/40 h-10 w-full max-w-full min-w-0 appearance-none truncate rounded-[10px] border pr-7 pl-3 text-[13px] font-medium shadow-xs',
          value && 'text-accent-foreground border-primary/35 bg-accent',
        )}
      >
        {children}
      </InteractiveSelect>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-3 right-2 size-4"
      />
    </div>
  )
}

export function BillingControls({ view, search, update }: Controls & { view: BillingStatement }) {
  const { period, prev, next, year, all, months, current, years, providers, accounts } = view
  const { provider, account, type, basis } = search
  const selectedYear = all ? (view.latest ?? current).slice(0, 4) : period.slice(0, 4)
  const month = months.findLast((key) => key.startsWith(selectedYear)) ?? current
  const filtered = provider || type || basis
  const options = year || all ? years : months
  const pick = (value: string) => update({ period: value })
  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      <div className="bg-card flex w-full min-w-0 items-center rounded-[10px] border shadow-xs sm:w-auto">
        {!all && (
          <Button
            variant="ghost"
            size="icon"
            className="h-[38px]"
            aria-label={year ? 'Année précédente' : 'Mois précédent'}
            disabled={!prev}
            onClick={() => prev && pick(prev)}
          >
            <ChevronLeft />
          </Button>
        )}
        <div className="hover:bg-muted focus-within:ring-ring relative flex h-[38px] flex-1 items-center justify-center gap-2 px-3 text-[13px] font-semibold focus-within:ring-2 sm:w-48">
          <CalendarDays aria-hidden="true" className="text-primary size-4" />
          <span className="first-letter:uppercase">{periodLabel(period)}</span>
          <ChevronDown aria-hidden="true" className="text-muted-foreground size-4" />
          <InteractiveSelect
            aria-label="Période de facturation"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={period}
            onChange={(event) => pick(event.target.value)}
          >
            {all && <option value="all">Tout l’historique</option>}
            {!all && !options.includes(period) && (
              <option value={period}>{periodLabel(period)}</option>
            )}
            {options.toReversed().map((key) => (
              <option key={key} value={key}>
                {periodLabel(key)}
              </option>
            ))}
          </InteractiveSelect>
        </div>
        {!all && (
          <Button
            variant="ghost"
            size="icon"
            className="h-[38px]"
            aria-label={year ? 'Année suivante' : 'Mois suivant'}
            disabled={!next}
            onClick={() => next && pick(next)}
          >
            <ChevronRight />
          </Button>
        )}
      </div>
      <Choices label="Échelle du relevé" className="flex-1 sm:flex-none">
        <button
          type="button"
          aria-pressed={!year && !all}
          onClick={() => pick(year || all ? month : period)}
        >
          Mois
        </button>
        <button type="button" aria-pressed={year} onClick={() => pick(selectedYear)}>
          Année
        </button>
        <button type="button" aria-pressed={all} onClick={() => pick('all')}>
          Tout
        </button>
      </Choices>
      {period !== current && (
        <Button
          variant="ghost"
          className="text-primary px-2 text-[13px]"
          onClick={() => pick(current)}
        >
          Ce mois
        </Button>
      )}
      <div className="ml-auto grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
        <Select
          label="Filtrer les factures par fournisseur"
          value={provider}
          className="sm:max-w-52"
          onChange={(value) => update({ provider: value || undefined, account: undefined })}
        >
          <option value="">Fournisseurs</option>
          {provider && !providers.includes(provider) && (
            <option value={provider}>{provider}</option>
          )}
          {providers.map((key) => (
            <option key={key} value={key}>
              {billingProviderLabel(key)}
            </option>
          ))}
        </Select>
        {provider && (accounts.length > 1 || account) && (
          <Select
            label="Compte de facturation"
            value={account}
            className="sm:max-w-44"
            onChange={(value) => update({ account: value || undefined })}
          >
            <option value="">Tous les comptes</option>
            {account && !accounts.includes(account) && <option value={account}>{account}</option>}
            {accounts.map((key) => (
              <option key={key} value={key}>
                {billingAccountLabel(provider, key)}
              </option>
            ))}
          </Select>
        )}
        <Select
          label="Type de facture"
          value={type}
          onChange={(value) => update({ type: (value || undefined) as BillingSearch['type'] })}
        >
          <option value="">Tous les types</option>
          <option value="monthly">Mensuel</option>
          <option value="annual">Annuel</option>
          <option value="one-time">Achats ponctuels</option>
        </Select>
        {filtered && (
          <Button
            variant="ghost"
            aria-label="Réinitialiser les filtres"
            title="Réinitialiser les filtres"
            className="text-muted-foreground h-10 px-2 text-xs"
            onClick={() =>
              update({ provider: undefined, account: undefined, type: undefined, basis: undefined })
            }
          >
            <RotateCcw />
            <span className="sm:sr-only">Réinitialiser</span>
          </Button>
        )}
      </div>
    </div>
  )
}

export function DateBasis({ search, update }: Controls) {
  return (
    <Select
      label="Date de classement"
      value={search.basis}
      onChange={(value) => update({ basis: value === 'start' ? value : undefined })}
    >
      <option value="">Fin de période</option>
      <option value="start">Début de période</option>
    </Select>
  )
}
