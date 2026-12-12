import { Link, useRouterState, useSearch } from '@tanstack/react-router'
import { ChartNoAxesColumn, Layers, ReceiptText } from 'lucide-react'
import { normalizeHistoryRange, normalizeQuotaWindow } from '~/lib/dates'
import { FreshnessBadge } from './freshness'
import { NavLink } from './nav-link'
import { RefreshControl } from './refresh-control'
import { ThemeToggle } from './theme-toggle'

export function AppHeader() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const search = useSearch({ strict: false }) as Record<string, unknown>
  const quotaSearch = {
    window: normalizeQuotaWindow(typeof search.window === 'string' ? search.window : undefined),
    history: normalizeHistoryRange(typeof search.history === 'string' ? search.history : undefined),
  }

  return (
    <header className="bg-card/95 sticky top-0 z-40 border-b backdrop-blur-md">
      <div className="shell flex flex-wrap items-center gap-x-2 lg:h-[68px] lg:flex-nowrap">
        <Link
          to="/"
          search={pathname === '/' ? quotaSearch : { window: 'monthly', history: '1m' }}
          className="flex h-14 shrink-0 items-center gap-2 rounded-lg text-[17px] font-semibold tracking-[-0.04em] sm:gap-2.5 sm:text-lg"
        >
          <img src="/favicon.svg" width="34" height="34" alt="" className="size-7 sm:size-[34px]" />
          <span>
            Pilotage <span className="text-primary">IA</span>
          </span>
        </Link>

        <nav
          aria-label="Navigation principale"
          className="order-3 flex h-11 w-full items-stretch justify-between gap-1 min-[440px]:justify-start min-[440px]:gap-5 sm:gap-8 lg:order-none lg:ml-10 lg:h-full lg:w-auto"
        >
          <NavLink to="/">
            <Layers aria-hidden="true" />
            Abonnements
          </NavLink>
          <NavLink to="/consommation">
            <ChartNoAxesColumn aria-hidden="true" />
            Consommation
          </NavLink>
          <NavLink to="/facturation">
            <ReceiptText aria-hidden="true" />
            Facturation
          </NavLink>
        </nav>

        <div className="ml-auto flex items-center gap-0.5 sm:gap-1.5">
          <FreshnessBadge compact />
          <span className="bg-border mx-2 hidden h-5 w-px sm:block" aria-hidden="true" />
          <RefreshControl compact />
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
