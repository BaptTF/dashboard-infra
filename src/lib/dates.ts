import { periodLabels } from './period-options'
import type { CalendarDates, HistoryRange, Period, QuotaWindow, SpendWindow } from './types'

export const PARIS_TIME_ZONE = 'Europe/Paris'

export const SPEND_WINDOWS = [...periodLabels.keys()]
export const HISTORY_RANGES = SPEND_WINDOWS
export const QUOTA_WINDOWS: readonly QuotaWindow[] = ['monthly', 'weekly', 'daily', 'rolling']

const frenchDate = new Intl.DateTimeFormat('fr-FR', {
  timeZone: PARIS_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const frenchDateTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: PARIS_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const frenchTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: PARIS_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
})

const frenchWeekday = new Intl.DateTimeFormat('fr-FR', {
  timeZone: PARIS_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

const frenchDayTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: PARIS_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

const frenchDateTimeCompact = new Intl.DateTimeFormat('fr-FR', {
  timeZone: PARIS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const utcDate = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const utcDateCompact = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
})

const utcDayTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const partFormatters = new Map<string, Intl.DateTimeFormat>()

function partsFormatter(timeZone: string) {
  let formatter = partFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    partFormatters.set(timeZone, formatter)
  }
  return formatter
}

export function zonedParts(date: Date, timeZone = PARIS_TIME_ZONE): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(date)
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  }
}

/**
 * Converts a wall-clock time in a time zone to the matching UTC instant.
 * Two passes converge across DST offsets without pulling a date library in.
 */
export function zonedWallTimeToUtc(
  year: number,
  monthIndex: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  timeZone = PARIS_TIME_ZONE,
): Date {
  const target = Date.UTC(year, monthIndex, day, hour, minute, second)
  let guess = target
  for (let pass = 0; pass < 4; pass += 1) {
    const zoned = zonedParts(new Date(guess), timeZone)
    const wallTimeAsUtc = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
    )
    const difference = target - wallTimeAsUtc
    if (difference === 0) break
    guess += difference
  }
  return new Date(guess)
}

export function startOfParisMonth(now: Date, monthsBack = 1): Date {
  const zoned = zonedParts(now)
  const targetIndex = zoned.month - 1 - (monthsBack - 1)
  const targetYear = zoned.year + Math.floor(targetIndex / 12)
  const normalizedMonth = ((targetIndex % 12) + 12) % 12
  return zonedWallTimeToUtc(targetYear, normalizedMonth, 1)
}

export interface WindowBounds {
  from: Date
  to: Date
  range: string
  label: string
}

export function normalizeSpendWindow(value: string | undefined): SpendWindow {
  return SPEND_WINDOWS.find((id) => id === value) ?? '1m'
}

export function normalizeHistoryRange(value: string | undefined): HistoryRange {
  return normalizeSpendWindow(value)
}

export function normalizeQuotaWindow(value: string | undefined): QuotaWindow {
  if (value === 'weekly' || value === 'daily' || value === 'rolling') return value
  // Accept the raw exporter label in deep links; the UI keeps the short name.
  if (value === 'rolling_5h') return 'rolling'
  return 'monthly'
}

const dayMs = 86_400_000
const monthCounts = { '1m': 1, '3m': 3, '6m': 6, '1y': 12 } as const
const calendarFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function isoDay(ms: number) {
  return new Date(ms).toISOString().slice(0, 10)
}

export function parisDay(now: Date) {
  const { year, month, day } = zonedParts(now)
  return isoDay(Date.UTC(year, month - 1, day))
}

export function moveDay(day: string, count: number) {
  return isoDay(Date.parse(day) + count * dayMs)
}

export function monthStart(day: string, offset = 0) {
  const d = new Date(day)
  return isoDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1))
}

function parisMidnight(day: string) {
  const d = new Date(day)
  return zonedWallTimeToUtc(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

export function validDay(day: unknown): day is string {
  return (
    typeof day === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    isoDay(Date.parse(day)) === day
  )
}

export function validDates(from: unknown, to: unknown, today: string) {
  return validDay(from) && validDay(to) && from <= to && to <= today && from >= moveDay(today, -730)
}

export function normalizePeriod(
  raw: unknown,
  dates: { from?: unknown; to?: unknown },
  now = new Date(),
): Period {
  const range = normalizeSpendWindow(typeof raw === 'string' ? raw : undefined)
  if (range !== 'custom') return { range }
  const { from, to } = dates
  return typeof from === 'string' && typeof to === 'string' && validDates(from, to, parisDay(now))
    ? { range, from, to }
    : { range: '1m' }
}

export function calendarSelection(
  now: Date,
  id: SpendWindow,
  dates: CalendarDates = {},
): Required<CalendarDates> {
  const today = parisDay(now)
  const { range, from, to } = normalizePeriod(id, dates, now)
  if (range === 'custom' && from && to) return { from, to }
  if (range === 'yesterday') {
    const day = moveDay(today, -1)
    return { from: day, to: day }
  }
  if (range === 'last-month')
    return { from: monthStart(today, -1), to: moveDay(monthStart(today), -1) }
  if (range === 'today' || range === '7d' || range === '30d' || range === 'all') {
    const offset = { today: 0, '7d': 6, '30d': 29, all: 730 }[range]
    return { from: moveDay(today, -offset), to: today }
  }
  return { from: monthStart(today, 1 - monthCounts[range === 'custom' ? '1m' : range]), to: today }
}

export function calendarLabel({ from, to }: Required<CalendarDates>) {
  return calendarFormat.formatRange(new Date(from), new Date(to))
}

export function shiftPeriod(
  now: Date,
  range: SpendWindow,
  dates: CalendarDates,
  direction: -1 | 1,
): Period | null {
  if (range === 'all') return null
  const today = parisDay(now)
  const selection = calendarSelection(now, range, dates)
  const length = (Date.parse(selection.to) - Date.parse(selection.from)) / dayMs + 1
  const wholeMonths = selection.from.endsWith('-01') && moveDay(selection.to, 1).endsWith('-01')
  const first = new Date(selection.from)
  const last = new Date(selection.to)
  const count =
    range === '1m' || range === '3m' || range === '6m' || range === '1y'
      ? monthCounts[range]
      : wholeMonths && range !== '30d'
        ? 12 * (last.getUTCFullYear() - first.getUTCFullYear()) +
          last.getUTCMonth() -
          first.getUTCMonth() +
          1
        : 0
  const from = count
    ? monthStart(selection.from, direction * count)
    : moveDay(selection.from, length * direction)
  const end = count ? moveDay(monthStart(from, count), -1) : moveDay(from, length - 1)
  const to = end > today ? today : end
  if (!validDates(from, to, today)) return null
  for (const id of SPEND_WINDOWS) {
    if (id === 'custom' || id === 'all') continue
    const preset = calendarSelection(now, id)
    if (
      from === preset.from &&
      to === preset.to &&
      (!count || id in monthCounts || id === 'last-month')
    )
      return { range: id }
  }
  return { range: 'custom', from, to }
}

/**
 * Calendar windows in Europe/Paris. One month means the current calendar month;
 * longer choices walk back whole months and still start on the 1st at 00:00.
 * "Depuis le début" is a rolling two-year search: the curve only starts at the
 * first sample that actually exists. Prometheus needs at least five minutes,
 * even in the first seconds of a month.
 */
export function windowBounds(now: Date, id: SpendWindow, dates: CalendarDates = {}): WindowBounds {
  const period = normalizePeriod(id, dates, now)
  const days = calendarSelection(now, period.range, period)
  const from = id === 'all' ? new Date(now.getTime() - 730.5 * dayMs) : parisMidnight(days.from)
  const to = days.to === parisDay(now) ? now : parisMidnight(moveDay(days.to, 1))
  const label = period.range === 'custom' ? calendarLabel(days) : spendWindowLabel(period.range)
  const seconds = Math.max(300, Math.floor((to.getTime() - from.getTime()) / 1000))
  return { from, to, range: `${seconds}s`, label }
}

export function historyRangeStart(now: Date, range: HistoryRange): Date {
  return windowBounds(now, range).from
}

export function quotaWindowLabel(window: QuotaWindow): string {
  switch (window) {
    case 'weekly':
      return 'Hebdomadaire'
    case 'daily':
      return 'Quotidien'
    case 'rolling':
      return 'Glissant'
    default:
      return 'Mensuel'
  }
}

export function quotaWindowHint(window: QuotaWindow): string {
  switch (window) {
    case 'weekly':
      return 'Lundi 00:00 UTC au lundi suivant'
    case 'daily':
      return 'Fenêtre de 24 h terminée par le reset'
    case 'rolling':
      return 'Fenêtre glissante 5 h, sans début de période calculable'
    default:
      return 'Cycle propre à chaque abonnement'
  }
}

/** Compact invariant shown once per provider, never under every bar. */
export function quotaWindowInvariant(window: QuotaWindow): string {
  switch (window) {
    case 'weekly':
      return 'lundi 00:00 UTC'
    case 'daily':
      return '24 h avant reset'
    case 'rolling':
      return '5 h glissantes, sans début'
    default:
      return 'cycle propre'
  }
}

export function spendWindowLabel(window: SpendWindow): string {
  return periodLabels.get(window) ?? 'Mois en cours'
}

export function formatParisDate(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return frenchDate.format(date)
}

export function formatParisDateTime(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return frenchDateTime.format(date)
}

export function formatParisTime(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return frenchTime.format(date)
}

export function formatParisDay(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return frenchWeekday.format(date)
}

/** Short axis label for hourly windows: "10 nov. 05:15", never four times a day. */
export function formatParisDayTime(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return frenchDayTime.format(date)
}

/** Compact history cell: "12/11 05:15"; the full date stays in the title. */
export function formatParisDateTimeCompact(
  value: Date | number | string | null | undefined,
): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return frenchDateTimeCompact.format(date)
}

/** UTC consumed day for the Bifrost cost curve: "31 oct. 2026", no time. */
export function formatUtcDate(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return utcDate.format(date)
}

/** Compact UTC consumed day for the history table: "31/10". */
export function formatUtcDateCompact(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return utcDateCompact.format(date)
}

/** Fine-grained UTC bucket label: "31 oct. 2026, 23:00", never a bare day. */
export function formatUtcDayTime(value: Date | number | string | null | undefined): string {
  if (value == null) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return utcDayTime.format(date)
}

export function relativeTime(value: number | string | Date, now = Date.now()): string {
  const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return 'date inconnue'
  const seconds = Math.round((now - timestamp) / 1000)
  const future = seconds < 0
  const absolute = Math.abs(seconds)

  if (absolute < 45) return future ? 'dans un instant' : "à l'instant"
  if (absolute < 90) return future ? 'dans une minute' : 'il y a une minute'
  if (absolute < 3600) {
    const minutes = Math.round(absolute / 60)
    return future ? `dans ${minutes} min` : `il y a ${minutes} min`
  }
  if (absolute < 86400) {
    const hours = Math.round(absolute / 3600)
    return future ? `dans ${hours} h` : `il y a ${hours} h`
  }
  const days = Math.round(absolute / 86400)
  return future ? `dans ${days} j` : `il y a ${days} j`
}

export function countdown(value: number | null, now = Date.now()): string {
  if (value == null || !Number.isFinite(value)) return 'reset inconnu'
  const seconds = Math.round((value * 1000 - now) / 1000)
  if (seconds <= 0) return 'reset imminent'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  if (days > 0) return `dans ${days} j ${hours} h`
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `dans ${hours} h ${minutes} min`
  return `dans ${Math.max(1, minutes)} min`
}

export function isOlderThan(
  timestamp: number | null,
  thresholdSeconds: number,
  now = Date.now(),
): boolean {
  if (timestamp == null || !Number.isFinite(timestamp)) return true
  return now / 1000 - timestamp > thresholdSeconds
}
