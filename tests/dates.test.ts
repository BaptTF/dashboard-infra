import { describe, expect, it } from 'vitest'
import {
  QUOTA_WINDOWS,
  calendarSelection,
  countdown,
  formatParisDateTime,
  formatParisDateTimeCompact,
  formatParisDayTime,
  formatUtcDate,
  formatUtcDateCompact,
  formatUtcDayTime,
  historyRangeStart,
  normalizeHistoryRange,
  normalizePeriod,
  normalizeQuotaWindow,
  normalizeSpendWindow,
  quotaWindowHint,
  quotaWindowLabel,
  shiftPeriod,
  startOfParisMonth,
  windowBounds,
  zonedParts,
  zonedWallTimeToUtc,
} from '~/lib/dates'

describe('Europe/Paris calendar windows', () => {
  it('closes a finished Paris day at the next local midnight across both clock changes', () => {
    const spring = windowBounds(new Date('2026-03-30T12:00:00Z'), 'yesterday')
    expect(spring.from.toISOString()).toBe('2026-03-28T23:00:00.000Z')
    expect(spring.to.toISOString()).toBe('2026-03-29T22:00:00.000Z')
    const autumn = windowBounds(new Date('2026-10-30T10:00:00Z'), 'custom', {
      from: '2026-10-25',
      to: '2026-10-25',
    })
    expect(autumn.to.getTime() - autumn.from.getTime()).toBe(25 * 3600_000)
  })

  it('uses inclusive calendar days, clips today to now and ignores invalid URL ranges', () => {
    const now = new Date('2026-11-30T23:12:00Z')
    expect(calendarSelection(now, '7d')).toEqual({ from: '2026-11-25', to: '2026-12-01' })
    expect(windowBounds(now, 'today').from.toISOString()).toBe('2026-11-30T23:00:00.000Z')
    expect(windowBounds(now, 'custom', { from: '2026-11-12', to: '2026-12-01' }).to).toEqual(now)
    for (const [from, to] of [
      ['2026-11-31', '2026-12-01'],
      ['2026-11-12', '2026-11-01'],
      ['2021-01-01', '2026-12-01'],
      ['2026-11-10', '2026-12-02'],
      ['2026-11-01', undefined],
    ]) {
      expect(normalizePeriod('custom', { from, to }, now)).toEqual({ range: '1m' })
    }
    expect(normalizePeriod('7d', { from: '2026-11-01' }, now)).toEqual({ range: '7d' })
  })

  it('steps by calendar months or by the selected number of days, never into the future', () => {
    const now = new Date('2024-03-12T10:00:00Z')
    expect(calendarSelection(now, 'last-month')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(shiftPeriod(now, '1m', {}, -1)).toEqual({ range: 'last-month' })
    expect(shiftPeriod(now, 'last-month', {}, 1)).toEqual({ range: '1m' })
    expect(shiftPeriod(now, '1m', {}, 1)).toBeNull()
    expect(shiftPeriod(now, '7d', {}, -1)).toEqual({
      range: 'custom',
      from: '2024-02-28',
      to: '2024-03-05',
    })
    expect(shiftPeriod(now, 'custom', { from: '2024-02-28', to: '2024-03-05' }, 1)).toEqual({
      range: '7d',
    })
  })

  it('starts the current month at Paris midnight', () => {
    const now = new Date('2026-11-12T10:00:00Z')
    const start = startOfParisMonth(now, 1)
    expect(start.toISOString()).toBe('2026-10-31T23:00:00.000Z')
    const parts = zonedParts(start)
    expect(parts).toMatchObject({ year: 2026, month: 11, day: 1, hour: 0 })
  })

  it('walks back whole months and keeps a summer/winter offset', () => {
    const now = new Date('2026-11-11T12:00:00Z')
    const cases = [
      ['1m', '2026-10-31T23:00:00.000Z', 'Mois en cours'],
      ['3m', '2026-08-31T22:00:00.000Z', '3 mois'],
      ['6m', '2026-05-31T22:00:00.000Z', '6 mois'],
      ['1y', '2025-11-30T23:00:00.000Z', '1 an'],
    ] as const
    for (const [id, iso, label] of cases) {
      const bounds = windowBounds(now, id)
      expect(bounds.from.toISOString()).toBe(iso)
      expect(bounds.label).toBe(label)
      expect(bounds.range).toMatch(/^\d+s$/)
    }
  })

  it('labels "Depuis le début" as a two-year search', () => {
    const now = new Date('2026-11-12T10:00:00Z')
    const bounds = windowBounds(now, 'all')
    expect(bounds.label).toBe('Depuis le début')
    const ageDays = (now.getTime() - bounds.from.getTime()) / 86_400_000
    expect(ageDays).toBeGreaterThan(730)
    expect(ageDays).toBeLessThan(731.5)
  })

  it('formats a fine UTC bucket with its hour', () => {
    const value = Date.parse('2026-10-31T23:00:00Z')
    expect(formatUtcDayTime(value)).toMatch(/31\s+oct\..*23:00/)
  })

  it('uses at least five minutes of range', () => {
    const bounds = windowBounds(new Date('2026-11-01T00:00:10+01:00'), '1m')
    expect(bounds.range).toBe('300s')
  })

  it('converts a zoned wall time across DST', () => {
    expect(zonedWallTimeToUtc(2026, 5, 1, 0, 0, 0).toISOString()).toBe('2026-05-31T22:00:00.000Z')
    expect(zonedWallTimeToUtc(2026, 10, 1, 0, 0, 0).toISOString()).toBe('2026-10-31T23:00:00.000Z')
  })

  it('normalizes selectors and keeps daily and rolling_5h selectable', () => {
    expect(normalizeSpendWindow('3m')).toBe('3m')
    expect(normalizeSpendWindow('all')).toBe('all')
    expect(normalizeSpendWindow('nope')).toBe('1m')
    expect(normalizeQuotaWindow('weekly')).toBe('weekly')
    expect(normalizeQuotaWindow('daily')).toBe('daily')
    expect(normalizeQuotaWindow('rolling_5h')).toBe('rolling')
    expect(normalizeQuotaWindow('rolling')).toBe('rolling')
    expect(normalizeQuotaWindow('nope')).toBe('monthly')
    expect(normalizeHistoryRange('3m')).toBe('3m')
    // Legacy links still land on a valid professional period.
    expect(normalizeHistoryRange('90d')).toBe('1m')
    expect(QUOTA_WINDOWS).toEqual(['monthly', 'weekly', 'daily', 'rolling'])
    expect(quotaWindowLabel('daily')).toBe('Quotidien')
    expect(quotaWindowLabel('rolling')).toBe('Glissant')
    expect(quotaWindowHint('daily')).toContain('24 h')
    expect(quotaWindowHint('rolling')).toContain('glissante')
    expect(historyRangeStart(new Date('2026-11-11T00:00:00Z'), '1m').toISOString()).toBe(
      '2026-10-31T23:00:00.000Z',
    )
  })

  it('formats a reset countdown', () => {
    const now = Date.parse('2026-11-11T12:00:00Z')
    expect(countdown(now / 1000 + 90, now)).toBe('dans 1 min')
    expect(countdown(now / 1000 + 3600 * 5, now)).toBe('dans 5 h 0 min')
    expect(countdown(now / 1000 - 1, now)).toBe('reset imminent')
  })

  it('formats short axis and compact history dates', () => {
    const value = Date.parse('2026-11-12T04:15:00Z')
    expect(formatParisDayTime(value)).toMatch(/12 nov\..*05:15/)
    expect(formatParisDateTimeCompact(value)).toMatch(/12\/11\s+05:15/)
  })

  it('formats the consumed UTC day without drifting to the Paris next day', () => {
    const value = Date.parse('2026-10-31T23:59:00Z')
    expect(formatUtcDate(value)).toMatch(/31\s+oct\..*2026/)
    expect(formatUtcDateCompact(value)).toBe('31/10')
    // Other dashboards keep the Paris formatters: 23:59 UTC is 00:59 on 1 Nov.
    expect(formatParisDateTime(value)).toMatch(/1 nov\..*00:59/)
    expect(formatParisDateTimeCompact(value)).toMatch(/01\/11\s+00:59/)
  })
})
