import { useNavigate, useSearch } from '@tanstack/react-router'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  calendarLabel,
  calendarSelection,
  monthStart,
  moveDay,
  parisDay,
  shiftPeriod,
  spendWindowLabel,
  validDates,
  validDay,
} from '~/lib/dates'
import { PERIOD_OPTIONS } from '~/lib/period-options'
import type { CalendarDates, Period, SpendWindow } from '~/lib/types'
import { cn } from '~/lib/utils'
import { Button } from './ui/button'

const monthLabel = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayLabel = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const week = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di']

function Calendar({
  today,
  range,
  initial,
  onSelect,
  onCancel,
}: {
  today: string
  range: SpendWindow
  initial: Required<CalendarDates>
  onSelect: (period: Period) => void
  onCancel: () => void
}) {
  const earliest = moveDay(today, -730)
  const [dates, setDates] = useState(initial)
  const [pickingEnd, setPickingEnd] = useState(false)
  const [hover, setHover] = useState('')
  const [cursor, setCursor] = useState(initial.to)
  const month = monthStart(cursor)
  const grid = useRef<HTMLDivElement>(null)
  const ready = validDates(dates.from, dates.to, today)
  const preview = pickingEnd && hover ? hover : dates.to
  const start = preview && preview < dates.from ? preview : dates.from
  const end = preview && preview < dates.from ? dates.from : preview
  const offset = (new Date(month).getUTCDay() + 6) % 7
  const days = new Date(moveDay(monthStart(month, 1), -1)).getUTCDate()

  function choose(day: string) {
    setCursor(day)
    setHover('')
    if (!pickingEnd) setDates({ from: day, to: day })
    else
      setDates({
        from: day < dates.from ? day : dates.from,
        to: day > dates.from ? day : dates.from,
      })
    setPickingEnd(!pickingEnd)
  }

  function jump(day: string, focus = false) {
    const next = day < earliest ? earliest : day > today ? today : day
    setCursor(next)
    if (focus)
      requestAnimationFrame(() =>
        grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus(),
      )
  }

  function navigateGrid(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const weekday = (new Date(day).getUTCDay() + 6) % 7
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    }
    const step = offsets[event.key]
    if (step != null) jump(moveDay(day, step), true)
    else if (event.key === 'PageUp' || event.key === 'PageDown')
      jump(monthStart(day, event.key === 'PageUp' ? -1 : 1), true)
    else return
    event.preventDefault()
  }

  return (
    <>
      <div className="flex items-center justify-between border-b py-2 pr-2 pl-5">
        <h2 className="flex items-center gap-2 font-semibold tracking-tight">
          <CalendarDays className="text-primary size-4" aria-hidden="true" />
          Période
        </h2>
        <span className="text-muted-foreground mr-3 ml-auto text-xs">Heure de Paris</span>
        <Button size="icon" variant="ghost" onClick={onCancel} aria-label="Fermer le calendrier">
          <X />
        </Button>
      </div>
      <div className="grid sm:grid-cols-[164px_minmax(0,1fr)]">
        <div
          role="group"
          aria-label="Raccourcis de période"
          className="bg-surface-raised grid grid-cols-2 gap-0.5 border-b p-2 sm:flex sm:flex-col sm:border-r sm:border-b-0 sm:p-3"
        >
          {PERIOD_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground flex min-h-9 items-center justify-between rounded-md px-2.5 text-left text-[13px] font-medium"
              onClick={() => onSelect({ range: value })}
              aria-pressed={range === value && dates === initial}
            >
              {label}
              {range === value && dates === initial && (
                <Check className="size-3.5" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        <div className="min-w-0 px-4 pt-3 pb-4 sm:px-5">
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Mois précédent"
              disabled={month <= monthStart(earliest)}
              onClick={() => jump(monthStart(month, -1))}
            >
              <ChevronLeft />
            </Button>
            <select
              aria-label="Mois du calendrier"
              className="bg-popover h-9 max-w-48 rounded-md px-2 text-sm font-semibold capitalize"
              value={month}
              onChange={(e) => jump(e.target.value)}
            >
              {Array.from({ length: 26 }, (_, index) => monthStart(today, -index))
                .filter((day) => day >= monthStart(earliest))
                .map((day) => (
                  <option key={day} value={day}>
                    {monthLabel.format(new Date(day))}
                  </option>
                ))}
            </select>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Mois suivant"
              disabled={month >= monthStart(today)}
              onClick={() => jump(monthStart(month, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div
            ref={grid}
            className="tnum mt-2 grid grid-cols-7 gap-y-1 text-center text-[13px]"
            onMouseLeave={() => setHover('')}
          >
            {week.map((day) => (
              <span className="text-muted-foreground py-1 text-xs" key={day} aria-hidden="true">
                {day}
              </span>
            ))}
            {Array.from({ length: days }, (_, i) => {
              const day = moveDay(month, i)
              const selected = !!start && day >= start && day <= end
              const edge = day === start || day === end
              return (
                <button
                  key={day}
                  type="button"
                  data-day={day}
                  tabIndex={day === cursor ? 0 : -1}
                  onKeyDown={(e) => navigateGrid(e, day)}
                  onMouseEnter={() => {
                    if (pickingEnd) setHover(day)
                  }}
                  onClick={() => choose(day)}
                  style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  disabled={day < earliest || day > today}
                  aria-label={dayLabel.format(new Date(day))}
                  aria-current={day === today ? 'date' : undefined}
                  aria-pressed={selected}
                  className={cn(
                    'group focus-visible:z-10 disabled:cursor-not-allowed disabled:opacity-30',
                    selected && 'bg-accent text-accent-foreground',
                    (day === start || (i + offset) % 7 === 0) && 'rounded-l-md',
                    (day === end || (i + offset) % 7 === 6) && 'rounded-r-md',
                  )}
                >
                  <span
                    className={cn(
                      'mx-auto flex h-9 w-full items-center justify-center rounded-md',
                      edge
                        ? 'bg-primary text-primary-foreground font-semibold'
                        : 'group-enabled:group-hover:bg-primary/15',
                      day === today &&
                        !edge &&
                        'text-primary font-bold underline underline-offset-4',
                    )}
                  >
                    {i + 1}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {(['from', 'to'] as const).map((key) => (
              <label
                key={key}
                className="text-muted-foreground grid min-w-0 gap-1 text-xs font-medium"
              >
                {key === 'from' ? 'Du' : 'Au inclus'}
                <input
                  type="date"
                  min={earliest}
                  max={today}
                  value={dates[key]}
                  onChange={(e) => {
                    const day = e.target.value
                    setPickingEnd(false)
                    setDates({ ...dates, [key]: day })
                    if (validDay(day)) jump(day)
                  }}
                  className="tnum text-foreground bg-card border-input h-9 w-full min-w-0 rounded-md border px-1.5 text-[13px]"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="bg-popover sticky bottom-0 flex items-center justify-end gap-2 border-t px-4 py-3">
        <span
          aria-live="polite"
          className={cn('mr-auto text-xs', ready ? 'text-muted-foreground' : 'text-danger')}
        >
          {!ready
            ? 'Vérifiez les dates'
            : pickingEnd
              ? 'Choisissez la fin'
              : `${(Date.parse(dates.to) - Date.parse(dates.from)) / 86_400_000 + 1} j`}
        </span>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Annuler
        </Button>
        <Button size="sm" disabled={!ready} onClick={() => onSelect({ range: 'custom', ...dates })}>
          Appliquer
        </Button>
      </div>
    </>
  )
}

export function PeriodPicker({
  param,
  value,
  reference,
}: {
  param: 'history' | 'window'
  value: SpendWindow
  reference?: string
}) {
  const id = useId()
  const search = useSearch({ strict: false })
  const navigate = useNavigate()
  const button = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const now = reference ? new Date(reference) : new Date()
  const dates = calendarSelection(now, value, search)
  const label = calendarLabel(dates)
  const prev = shiftPeriod(now, value, search, -1)
  const next = shiftPeriod(now, value, search, 1)
  function select({ range, from, to }: Period) {
    dialog.current?.close()
    void navigate({ to: '.', search: { ...search, [param]: range, from, to }, resetScroll: false })
  }
  function show() {
    const node = dialog.current
    const rect = button.current?.getBoundingClientRect()
    if (!node || !rect) return
    node.style.setProperty('--anchor-y', `${Math.max(12, rect.bottom + 10)}px`)
    node.style.setProperty(
      '--anchor-right',
      `${Math.max(12, window.innerWidth - rect.right - 38)}px`,
    )
    setOpen(true)
    node.showModal()
  }

  return (
    <div
      role="group"
      aria-label="Période calendaire"
      className="bg-card flex w-full min-w-0 items-stretch rounded-[10px] border shadow-xs sm:w-auto"
    >
      <button
        type="button"
        className="hover:bg-muted grid w-10 shrink-0 place-items-center rounded-l-[10px] disabled:opacity-30"
        disabled={!prev}
        aria-label="Période précédente"
        onClick={() => prev && select(prev)}
      >
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        ref={button}
        aria-haspopup="dialog"
        aria-controls={id}
        aria-expanded={open}
        className="hover:bg-muted flex min-h-10 min-w-0 flex-1 items-center justify-center gap-2 border-x px-2 py-1.5 text-[13px] font-medium sm:px-3"
        onClick={show}
      >
        <CalendarDays className="text-primary size-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">Choisir la période : </span>
        <span className="flex min-w-0 flex-col items-center gap-x-2 leading-snug sm:flex-row">
          {value !== 'custom' && <span>{spendWindowLabel(value)}</span>}
          <span
            className={cn(
              'tnum',
              value !== 'custom' && 'text-muted-foreground text-xs font-normal sm:border-l sm:pl-2',
            )}
          >
            {label}
          </span>
        </span>
        <ChevronDown className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="hover:bg-muted grid w-10 shrink-0 place-items-center rounded-r-[10px] disabled:opacity-30"
        disabled={!next}
        aria-label="Période suivante"
        onClick={() => next && select(next)}
      >
        <ChevronRight className="size-4" />
      </button>
      <dialog
        id={id}
        ref={dialog}
        aria-label="Choisir la période"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close()
        }}
        className="period-popover scroll-shadow bg-popover text-popover-foreground overflow-y-auto rounded-xl border p-0 shadow-xl"
      >
        {open && (
          <Calendar
            today={parisDay(now)}
            range={value}
            initial={dates}
            onCancel={() => dialog.current?.close()}
            onSelect={select}
          />
        )}
      </dialog>
    </div>
  )
}
