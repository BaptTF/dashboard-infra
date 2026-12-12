import { useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { cn } from '~/lib/utils'

export interface TimeRangeOption {
  value: string
  label: string
  title?: string
}

export function TimeRangePicker({
  param,
  value,
  options,
  label,
  className,
  size = 'default',
  history = 'push',
}: {
  param: string
  value: string
  options: readonly TimeRangeOption[]
  label: string
  className?: string
  size?: 'default' | 'sm'
  /** `replace` keeps period and source history from filling up while toggling. */
  history?: 'push' | 'replace'
}) {
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as Record<string, unknown>
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null)
  const navigation = useRef(0)

  // The URL is the single source of truth. The pending hint only covers the
  // short navigation window; back/forward (popstate) cancels it immediately so
  // the visual state always matches the URL.
  useEffect(() => {
    const clearPending = () => setPending(null)
    window.addEventListener('popstate', clearPending)
    return () => window.removeEventListener('popstate', clearPending)
  }, [])

  const activeValue = pending && pending.from === value ? pending.to : value

  function select(next: string) {
    if (next === value) {
      setPending(null)
      return
    }
    const token = navigation.current + 1
    navigation.current = token
    setPending({ from: value, to: next })
    void navigate({
      to: '.',
      search: { ...search, [param]: next },
      replace: history === 'replace',
      resetScroll: false,
    })
      .catch(() => undefined)
      .finally(() => {
        if (navigation.current === token) setPending(null)
      })
  }

  return (
    <div
      role="group"
      aria-label={label}
      aria-busy={pending != null && pending.from === value}
      className={cn(
        'inline-flex max-w-full items-center gap-0.5 rounded-[10px] p-[3px]',
        size === 'sm' ? 'bg-muted' : 'bg-card border shadow-xs',
        options.length >= 5 && 'w-full sm:w-fit',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === activeValue
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => select(option.value)}
            aria-pressed={active}
            title={option.title}
            className={cn(
              'inline-flex flex-auto items-center justify-center rounded-[7px] text-center text-[11px] leading-tight font-medium transition-colors sm:flex-none',
              size === 'sm'
                ? 'h-8 px-2 sm:h-7 sm:px-2.5 sm:text-xs'
                : 'h-9 px-1.5 min-[380px]:text-xs sm:h-8 sm:px-3 sm:text-[13px]',
              active
                ? size === 'sm'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
