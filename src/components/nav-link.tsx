import { Link, useRouterState, useSearch } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { normalizeHistoryRange, normalizeQuotaWindow, normalizeSpendWindow } from '~/lib/dates'
import { normalizeSpendGrouping, type SpendSource } from '~/lib/spend-view'
import { cn } from '~/lib/utils'

const defaults = {
  '/': { window: 'monthly', history: '1m' },
  '/consommation': { window: '1m', source: 'all', group: 'key' },
} as const

function normalizeSource(value: unknown): SpendSource {
  return value === 'bifrost' || value === 'leo' || value === 'lea' ? value : 'all'
}

export function NavLink({
  to,
  children,
  className,
}: {
  to: '/' | '/consommation' | '/facturation'
  children: ReactNode
  className?: string
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const search = useSearch({ strict: false }) as Record<string, unknown>
  const active = to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)
  const linkClassName = cn(
    'relative inline-flex items-center justify-center gap-2 text-[12px] font-medium transition-colors min-[360px]:text-[13px] sm:text-sm [&_svg]:hidden [&_svg]:size-4 min-[490px]:[&_svg]:block',
    active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
    className,
  )
  const content = (
    <>
      {children}
      {active ? (
        <span
          aria-hidden="true"
          className="bg-primary absolute inset-x-0 -bottom-px h-0.5 rounded-full"
        />
      ) : null}
    </>
  )

  if (to === '/') {
    const quotaSearch = {
      window: normalizeQuotaWindow(typeof search.window === 'string' ? search.window : undefined),
      history: normalizeHistoryRange(
        typeof search.history === 'string' ? search.history : undefined,
      ),
    }
    return (
      <Link
        to="/"
        // Re-clicking the active tab must not erase its filters.
        search={active ? quotaSearch : defaults['/']}
        aria-current={active ? 'page' : undefined}
        className={linkClassName}
      >
        {content}
      </Link>
    )
  }

  if (to === '/facturation') {
    return (
      <Link to="/facturation" aria-current={active ? 'page' : undefined} className={linkClassName}>
        {content}
      </Link>
    )
  }

  const spendSearch = {
    window: normalizeSpendWindow(typeof search.window === 'string' ? search.window : undefined),
    source: normalizeSource(search.source),
    group: normalizeSpendGrouping(search.group),
  }
  return (
    <Link
      to="/consommation"
      search={active ? spendSearch : defaults['/consommation']}
      aria-current={active ? 'page' : undefined}
      className={linkClassName}
    >
      {content}
    </Link>
  )
}
