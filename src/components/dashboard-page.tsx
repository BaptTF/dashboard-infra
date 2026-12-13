import type { ReactNode } from 'react'
import { cn } from '~/lib/utils'

export function DashboardPage({
  title,
  description,
  badge,
  actions,
  children,
  className,
  headerClassName,
}: {
  title: string
  description?: ReactNode
  badge?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  headerClassName?: string
}) {
  return (
    <main
      id="contenu"
      tabIndex={-1}
      className={cn(
        'shell focus-visible:ring-ring py-5 focus-visible:ring-2 focus-visible:outline-none sm:py-7 lg:pt-8 lg:pb-12',
        className,
      )}
    >
      <div
        className={cn(
          'mb-5 flex flex-col justify-between gap-4 sm:mb-6 lg:flex-row lg:items-center',
          headerClassName,
        )}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.045em] sm:text-[32px]">
              {title}
            </h1>
            {badge}
          </div>
          {description ? (
            <p className="text-muted-foreground mt-1 text-[13px] sm:text-sm">{description}</p>
          ) : null}
        </div>
        {actions ? (
          <div className="no-print relative flex min-w-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
      <div className="space-y-5">{children}</div>
    </main>
  )
}
