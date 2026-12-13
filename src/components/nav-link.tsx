import { Link, useRouterState, useSearch } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { normalizePeriod, normalizeQuotaWindow } from '~/lib/dates'
import { normalizeSpendGrouping, type SpendSource } from '~/lib/spend-view'
import { cn } from '~/lib/utils'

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
  const { range, ...dates } = normalizePeriod(
    pathname === '/' ? search.history : search.window,
    search,
  )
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
      history: range,
      ...dates,
    }
    return (
      <Link
        to="/"
        // Re-clicking the active tab must not erase its filters.
        search={quotaSearch}
        aria-current={active ? 'page' : undefined}
        className={linkClassName}
      >
        {content}
      </Link>
    )
  }

  if (to === '/facturation') {
    return (
      <Link
        to="/facturation"
        search={active ? true : {}}
        aria-current={active ? 'page' : undefined}
        className={linkClassName}
      >
        {content}
      </Link>
    )
  }

  const spendSearch = {
    window: range,
    ...dates,
    bucket: search.bucket === 'day' || search.bucket === 'fine' ? search.bucket : undefined,
    source: normalizeSource(search.source),
    group: normalizeSpendGrouping(search.group),
  } as const
  return (
    <Link
      to="/consommation"
      search={spendSearch}
      aria-current={active ? 'page' : undefined}
      className={linkClassName}
    >
      {content}
    </Link>
  )
}
