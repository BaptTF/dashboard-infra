import { CustomChart, LineChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components'
import * as echarts from 'echarts/core'
import { LegacyGridContainLabel } from 'echarts/features'
import { CanvasRenderer } from 'echarts/renderers'
import { ChartNoAxesCombined, ChevronRight } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  barDomain,
  barUnderPointer,
  barYMaxInRange,
  fillGaps,
  hasIsolatedPoint,
  seriesHasValue,
  stackBars,
} from '~/lib/chart-series'
import { formatParisDateTime, formatParisDay, formatUtcDate, formatUtcDayTime } from '~/lib/dates'
import { formatCurrency, formatPercent, formatTokens } from '~/lib/format'
import { useTheme } from './theme-provider'
import { EmptyState } from './empty-state'

echarts.use([
  LineChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  AriaComponent,
  CanvasRenderer,
  LegacyGridContainLabel,
])

export interface ChartSeries {
  name: string
  points: { x: number; y: number | null }[]
  color?: string
}

export interface ChartTable {
  columns: { label: string; align?: 'left' | 'right' }[]
  rows: ReactNode[][]
  /** Optional total row. Kept separate so a sampled table can still state its real sum. */
  footer?: ReactNode[]
  /** Optional note under the table, for rounding or sampling caveats. */
  note?: string
  summaryHint?: string
}

const fallbackPalette = [
  '#7055eb',
  '#149d97',
  '#f0883b',
  '#3d83f6',
  '#df5293',
  '#9d6bdd',
  '#72a727',
  '#cc6861',
]
const EMPTY_HIDDEN: string[] = []

function RankedLegend({
  series,
  title,
  hidden,
  toggle,
  reset,
  height,
}: {
  series: ChartSeries[]
  title: string
  hidden: string[]
  toggle: (name: string) => void
  reset: () => void
  height: number
}) {
  const entries = series.map(({ name, points }, index) => ({
    name,
    amount: points.reduce((sum, p) => sum + (p.y ?? 0), 0),
    color: `var(--chart-${(index % fallbackPalette.length) + 1})`,
  }))
  const total = entries.reduce((sum, { amount }) => sum + amount, 0)
  const visible = entries.filter(({ name }) => !hidden.includes(name))
  const subtotal = visible.reduce((sum, { amount }) => sum + amount, 0)
  return (
    <div className="min-w-0 border-t pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
      <div className="mb-2 flex h-7 items-center justify-between gap-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        {visible.length === entries.length ? (
          <span className="text-muted-foreground text-xs">Part du coût</span>
        ) : (
          <button
            className="text-primary text-xs font-medium hover:underline"
            type="button"
            onClick={reset}
          >
            Tout afficher
          </button>
        )}
      </div>
      <div className="mb-2 flex h-2 gap-0.5 overflow-hidden rounded-sm" aria-hidden="true">
        {entries.map(({ name, amount, color }) => (
          <span
            key={name}
            style={{
              backgroundColor: color,
              flexGrow: amount,
              opacity: hidden.includes(name) ? 0.18 : 1,
            }}
          />
        ))}
      </div>
      <ul
        style={{ maxHeight: height - 78 }}
        className="scroll-shadow overflow-y-auto"
        aria-label="Légende des séries"
      >
        {entries.map(({ name, amount, color }) => {
          const shown = !hidden.includes(name)
          return (
            <li key={name}>
              <button
                type="button"
                aria-pressed={shown}
                title={name}
                onClick={() => toggle(name)}
                className="tnum hover:bg-muted aria-[pressed=false]:text-muted-foreground flex min-h-9 w-full items-center gap-2 rounded-md px-1 text-[13px] focus-visible:-outline-offset-2"
              >
                <span className="sr-only">{shown ? 'Masquer' : 'Afficher'} </span>
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-[3px] border border-transparent"
                  style={{ backgroundColor: shown ? color : undefined, borderColor: color }}
                />
                <span
                  className={`min-w-0 flex-1 truncate text-left font-medium ${shown ? '' : 'line-through'}`}
                >
                  {name}
                </span>
                <span className="font-semibold">{formatCurrency(amount)}</span>
                <span className="text-muted-foreground w-14 shrink-0 text-right text-xs">
                  {formatPercent(amount / total)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <div
        aria-live="polite"
        className="tnum text-muted-foreground mt-1 flex justify-between border-t pt-2 text-xs"
      >
        <span>
          {visible.length === entries.length
            ? `Total courbe : ${formatCurrency(total)}`
            : `Visible : ${formatCurrency(subtotal)} sur ${formatCurrency(total)}`}
        </span>
        <span>
          {visible.length}/{entries.length} séries
        </span>
      </div>
    </div>
  )
}

function readColors() {
  if (typeof window === 'undefined') {
    return {
      palette: fallbackPalette,
      text: '#334155',
      muted: '#64748b',
      grid: '#e2e8f0',
      warning: '#b45309',
      background: '#ffffff',
    }
  }
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback
  return {
    palette: fallbackPalette.map((fallback, index) => read(`--chart-${index + 1}`, fallback)),
    text: read('--foreground', '#334155'),
    muted: read('--muted-foreground', '#64748b'),
    grid: read('--chart-grid', '#e2e8f0'),
    warning: read('--warning', '#b45309'),
    background: read('--card', '#ffffff'),
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function formatValue(value: number, unit: 'percent' | 'currency' | 'tokens'): string {
  if (unit === 'percent') return formatPercent(value)
  if (unit === 'currency') return formatCurrency(value)
  return formatTokens(value)
}

const monthYearFormatter = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  month: 'short',
  year: '2-digit',
})

function tickFormatter(timeZone: string) {
  const day = new Intl.DateTimeFormat('fr-FR', { timeZone, month: 'short', day: 'numeric' })
  const time = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
  return (value: number, short: boolean) => (short ? time.format(value) : day.format(value))
}

const parisTick = tickFormatter('Europe/Paris')
const utcTick = tickFormatter('UTC')

function renderStackedBar(
  params: { coordSys: { x: number; y: number; width: number; height: number } },
  api: {
    value: (index: number) => unknown
    coord: (value: number[]) => number[]
    visual: (key: string) => unknown
  },
) {
  const value = Number(api.value(1))
  if (!Number.isFinite(value) || value <= 0) return undefined
  const start = Number(api.value(2))
  const end = Number(api.value(3))
  const base = Number(api.value(4))
  const topLeft = api.coord([start, base + value])
  const bottomRight = api.coord([end, base])
  const x0 = Math.min(topLeft[0] ?? 0, bottomRight[0] ?? 0)
  const y0 = Math.min(topLeft[1] ?? 0, bottomRight[1] ?? 0)
  const width = Math.max(Math.abs((bottomRight[0] ?? 0) - (topLeft[0] ?? 0)), 1)
  const height = Math.abs((bottomRight[1] ?? 0) - (topLeft[1] ?? 0))
  const bounds = params.coordSys
  const gap = width < 6 ? 0 : Math.min(width * 0.12, 10)
  const left = Math.max(x0 + gap, bounds.x)
  const top = Math.max(y0, bounds.y)
  const right = Math.min(x0 + width - gap, bounds.x + bounds.width)
  const bottom = Math.min(y0 + height, bounds.y + bounds.height)
  if (right <= left || bottom <= top) return undefined
  const fill = api.visual('color')
  return {
    type: 'rect' as const,
    // Custom shapes ignore series.emphasis.disabled. Without this flag the
    // hover state fades every other bar, which reads as flicker.
    emphasisDisabled: true,
    shape: { x: left, y: top, width: right - left, height: bottom - top },
    style: { fill: typeof fill === 'string' ? fill : fallbackPalette[0], opacity: 1 },
  }
}

export function Chart({
  series,
  unit,
  ariaLabel,
  description,
  height = 320,
  stacked = false,
  area = false,
  thresholdLines,
  yMax,
  xLabelMode = 'day',
  table,
  stepSeconds,
  dataKey = 'default',
  emptyTitle = 'Aucun point à tracer',
  emptyDescription,
  listLegend = false,
  rankedLegend,
  sampling = 'lttb',
  variant = 'line',
}: {
  series: ChartSeries[]
  unit: 'percent' | 'currency' | 'tokens'
  ariaLabel: string
  description?: string
  height?: number
  stacked?: boolean
  area?: boolean
  thresholdLines?: number[]
  yMax?: number
  xLabelMode?: 'day' | 'month' | 'time' | 'utc-day' | 'utc-time'
  table?: ChartTable
  /** Sampling step. Missing steps become null so real holes stay visible. */
  stepSeconds?: number
  /** Stable key of the displayed period. Zoom is kept within one key only. */
  dataKey?: string
  emptyTitle?: string
  emptyDescription?: ReactNode
  /** Render a DOM legend below the chart when the canvas legend would hide on mobile. */
  listLegend?: boolean
  rankedLegend?: string
  /** ECharts sampling mode. minmax preserves short quota cycle peaks. */
  sampling?: 'lttb' | 'minmax'
  /** Cost history is stacked bars. Quota levels stay lines. */
  variant?: 'line' | 'bar'
}) {
  const container = useRef<HTMLDivElement>(null)
  const chart = useRef<ReturnType<typeof echarts.init> | null>(null)
  const zoomState = useRef<{ key: string; start: number; end: number } | null>(null)
  const { resolvedTheme } = useTheme()
  const [reducedMotion, setReducedMotion] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  const [tableOverflowing, setTableOverflowing] = useState(false)
  const [legendState, setLegendState] = useState<{ key: string; hidden: string[] }>({
    key: dataKey,
    hidden: [],
  })
  const hiddenSeries = legendState.key === dataKey ? legendState.hidden : EMPTY_HIDDEN
  const hiddenKey = hiddenSeries.join('\u0000')
  const toggleSeries = (name: string) => {
    setLegendState((current) => {
      const base = current.key === dataKey ? current.hidden : EMPTY_HIDDEN
      const hidden = base.includes(name) ? base.filter((entry) => entry !== name) : [...base, name]
      return { key: dataKey, hidden }
    })
  }
  const tableScroll = useRef<HTMLDivElement>(null)
  const descriptionId = useId()
  const hasData = series.some((entry) => seriesHasValue(entry.points))
  const stepMs = stepSeconds != null ? stepSeconds * 1000 : undefined
  // Small legends stay readable on mobile as a wrapped DOM-free ECharts legend;
  // only large histories fall back to the accessible table.
  const legendVisible =
    !rankedLegend &&
    series.length > 1 &&
    (!listLegend || variant === 'bar') &&
    (!narrow || series.length <= 4)
  // Five or more series do not fit in the canvas legend on a phone. The cost
  // chart opts into a readable DOM legend instead of hiding the colours.
  const legendAsList =
    !rankedLegend && listLegend && series.length > 1 && (variant === 'line' || series.length > 4)
  const legendMode = legendVisible
    ? narrow
      ? 'plain'
      : 'scroll'
    : legendAsList || rankedLegend
      ? 'list'
      : 'hidden'

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const mobile = window.matchMedia('(max-width: 767px)')
    const updateMotion = () => setReducedMotion(motion.matches)
    const updateWidth = () => setNarrow(mobile.matches)
    updateMotion()
    updateWidth()
    motion.addEventListener('change', updateMotion)
    mobile.addEventListener('change', updateWidth)
    return () => {
      motion.removeEventListener('change', updateMotion)
      mobile.removeEventListener('change', updateWidth)
    }
  }, [])

  useEffect(() => {
    const scroll = tableScroll.current
    if (!scroll) return
    const update = () => setTableOverflowing(scroll.scrollWidth > scroll.clientWidth + 1)
    queueMicrotask(update)
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => update()) : null
    observer?.observe(scroll)
    if (scroll.firstElementChild) observer?.observe(scroll.firstElementChild)
    const mutation =
      typeof MutationObserver !== 'undefined' ? new MutationObserver(() => update()) : null
    mutation?.observe(scroll, { childList: true, subtree: true, characterData: true })
    return () => {
      observer?.disconnect()
      mutation?.disconnect()
    }
  }, [tableOpen, table?.columns.length, table?.rows.length])

  useEffect(() => {
    if (!hasData || !container.current) return
    const colors = readColors()
    const instance =
      chart.current ?? echarts.init(container.current, undefined, { renderer: 'canvas' })
    chart.current = instance
    const restore = zoomState.current?.key === dataKey ? zoomState.current : null
    const hidden = new Set(hiddenSeries)
    const stackedBars = variant === 'bar' ? stackBars(series, hidden, stepMs) : null
    const domain = stackedBars ? barDomain(stackedBars, hidden) : null
    const first = Math.min(...series.map((entry) => entry.points[0]?.x ?? Infinity))
    const last = Math.max(...series.map((entry) => entry.points.at(-1)?.x ?? -Infinity))
    const showTime = () => {
      const zoom = zoomState.current
      const fraction = zoom?.key === dataKey ? (zoom.end - zoom.start) / 100 : 1
      return (last - first) * fraction <= 5 * 86_400_000
    }
    // Stacked bars set their own Y max, so ECharts cannot rescale it on zoom.
    const barYMax = (start: number, end: number) => {
      if (!stackedBars || !domain) return yMax
      const span = domain.xMax - domain.xMin
      const top = barYMaxInRange(
        stackedBars,
        hidden,
        domain.xMin + (span * start) / 100,
        domain.xMin + (span * end) / 100,
      )
      return (top > 0 ? top : domain.yMax) * 1.05
    }
    const pointer = { x: Number.NaN, y: Number.NaN }
    const onPointer = (event: { offsetX?: number; offsetY?: number }) => {
      if (typeof event.offsetX === 'number' && typeof event.offsetY === 'number') {
        pointer.x = event.offsetX
        pointer.y = event.offsetY
      }
    }
    // Registered before the tooltip handler so the formatter sees this move.
    instance.getZr().on('mousemove', onPointer)

    const option = {
      animation: !reducedMotion,
      animationDuration: 260,
      textStyle: { fontFamily: '"Geist Variable", sans-serif' },
      stateAnimation: variant === 'bar' ? { duration: 0 } : undefined,
      // Time-axis ticks must follow the same clock as the labels. Without this,
      // ECharts places ticks on Paris midnight while the formatter prints UTC.
      useUTC: xLabelMode === 'utc-day' || xLabelMode === 'utc-time',
      color: colors.palette,
      backgroundColor: 'transparent',
      aria: {
        enabled: true,
        decal: { show: false },
        label: { description: description ?? ariaLabel },
      },
      grid: {
        left: 0,
        // Keep the last timestamp label fully visible instead of clipping it.
        right:
          xLabelMode === 'time' || xLabelMode === 'utc-day' || xLabelMode === 'utc-time' ? 44 : 32,
        top: legendVisible ? (narrow ? 66 : 42) : 12,
        bottom: 40,
        containLabel: true,
      },
      legend: {
        // Small mobile legends wrap on several lines; large histories use the
        // interactive DOM legend below instead of a clipped canvas legend.
        show: legendVisible,
        data: series.map((entry) => entry.name),
        selected: Object.fromEntries(
          series.map((entry) => [entry.name, !hiddenSeries.includes(entry.name)]),
        ),
        type: narrow ? 'plain' : 'scroll',
        top: 0,
        left: 0,
        right: 0,
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 20,
        icon: 'circle',
        textStyle: { color: colors.text, fontSize: 12 },
        pageTextStyle: { color: colors.muted, fontSize: 10 },
        pageIconColor: colors.muted,
        pageIconInactiveColor: colors.grid,
        formatter: (name: string) => (name.length > 36 ? `${name.slice(0, 35)}…` : name),
      },
      tooltip: {
        trigger: 'axis',
        transitionDuration: variant === 'bar' ? 0 : undefined,
        confine: true,
        className: 'chart-tooltip',
        extraCssText:
          'max-height: min(60vh, 320px); overflow-y: auto; max-width: min(92vw, 420px);',
        backgroundColor: colors.background,
        borderColor: colors.grid,
        borderWidth: 1,
        axisPointer: {
          // A snapping shadow jumps between the hour and the day bar and
          // flashes the canvas. A line that follows the pointer stays put.
          type: 'line',
          snap: variant === 'bar' ? false : undefined,
          lineStyle: { color: colors.muted, width: 1, type: 'dashed' },
        },
        textStyle: { color: colors.text, fontSize: 11 },
        formatter: (params: unknown) => {
          // Keep the tooltip content in the theme text colour; the CSS class
          // provides radius, padding and shadow without fighting ECharts.

          if (!Array.isArray(params)) return ''
          const rows = params
            .filter(
              (
                entry,
              ): entry is {
                axisValue: number
                seriesName: string
                value: [number, number | null]
                color: string
              } => {
                if (typeof entry !== 'object' || entry === null) return false
                if (!('axisValue' in entry) || !('seriesName' in entry) || !('value' in entry)) {
                  return false
                }
                const value = (entry as { value?: unknown }).value
                return Array.isArray(value) && value[1] != null
              },
            )
            .map((entry) => {
              const point = Array.isArray(entry.value) ? entry.value : [0, null]
              return `<div style="display:flex;align-items:center;gap:8px;justify-content:space-between;margin-top:3px"><span style="display:inline-flex;align-items:center;gap:6px;min-width:0"><span style="width:7px;height:7px;border-radius:2px;background:${escapeHtml(entry.color)};flex:none"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:300px">${escapeHtml(entry.seriesName)}</span></span><strong style="font-variant-numeric:tabular-nums">${escapeHtml(formatValue(Number(point[1] ?? 0), unit))}</strong></div>`
            })
            .join('')
          if (rows === '') return ''
          const first = params[0] as { axisValue?: number } | undefined
          const axisValue = first?.axisValue ?? Date.now()
          const date =
            xLabelMode === 'utc-day'
              ? formatUtcDate(axisValue)
              : xLabelMode === 'utc-time'
                ? formatUtcDayTime(axisValue)
                : formatParisDateTime(axisValue)
          const pointed =
            variant === 'bar' && stackedBars && Number.isFinite(pointer.x)
              ? instance.convertFromPixel({ gridIndex: 0 }, [pointer.x, pointer.y])
              : null
          const pointedTime = Array.isArray(pointed) ? Number(pointed[0]) : Number.NaN
          const pointedValue = Array.isArray(pointed) ? Number(pointed[1]) : Number.NaN
          const hit =
            stackedBars && Number.isFinite(pointedTime) && Number.isFinite(pointedValue)
              ? barUnderPointer(stackedBars, hidden, pointedTime, pointedValue)
              : null
          if (hit) {
            const date =
              xLabelMode === 'utc-day'
                ? formatUtcDate(hit.x)
                : xLabelMode === 'utc-time'
                  ? formatUtcDayTime(hit.x)
                  : formatParisDateTime(hit.x)
            const colorOf = new Map(
              series.map((entry, index) => [
                entry.name,
                entry.color ?? colors.palette[index % colors.palette.length] ?? colors.palette[0],
              ]),
            )
            const hitRows = hit.parts
              .map((part) => {
                const color = colorOf.get(part.name) ?? fallbackPalette[0] ?? '#0f766e'
                return `<div style="display:flex;align-items:center;gap:8px;justify-content:space-between;margin-top:3px"><span style="display:inline-flex;align-items:center;gap:6px;min-width:0"><span style="width:7px;height:7px;border-radius:2px;background:${escapeHtml(color)};flex:none"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:300px">${escapeHtml(part.name)}</span></span><strong style="font-variant-numeric:tabular-nums">${escapeHtml(formatValue(part.y, unit))}</strong></div>`
              })
              .join('')
            const hitTotal = hit.parts.reduce((sum, part) => sum + part.y, 0)
            const hitTotalRow =
              hitTotal > 0
                ? `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:6px;padding-top:4px;border-top:1px solid ${escapeHtml(colors.grid)}"><span>Total</span><strong style="font-variant-numeric:tabular-nums">${escapeHtml(formatValue(hitTotal, unit))}</strong></div>`
                : ''
            return `<div><div style="color:${escapeHtml(colors.muted)};font-size:10px;margin-bottom:4px">${escapeHtml(date)}</div>${hitRows}${hitTotalRow}</div>`
          }
          const total =
            variant === 'bar'
              ? params.reduce((sum, entry) => {
                  if (typeof entry !== 'object' || entry === null || !('value' in entry)) return sum
                  const value = (entry as { value?: unknown }).value
                  const amount = Array.isArray(value) ? Number(value[1]) : Number.NaN
                  return Number.isFinite(amount) ? sum + amount : sum
                }, 0)
              : 0
          const totalRow =
            variant === 'bar' && total > 0
              ? `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:6px;padding-top:4px;border-top:1px solid ${escapeHtml(colors.grid)}"><span>Total</span><strong style="font-variant-numeric:tabular-nums">${escapeHtml(formatValue(total, unit))}</strong></div>`
              : ''
          return `<div><div style="color:${escapeHtml(colors.muted)};font-size:10px;margin-bottom:4px">${escapeHtml(date)}</div>${rows}${totalRow}</div>`
        },
      },
      dataZoom: [
        // Bars are clipped to the grid, so a column cut by the window edge
        // stays drawn instead of vanishing when its sample timestamp leaves it.
        {
          type: 'inside',
          throttle: 60,
          zoomOnMouseWheel: 'ctrl',
          moveOnMouseMove: !narrow,
          filterMode: variant === 'bar' ? 'none' : undefined,
        },
        {
          type: 'slider',
          filterMode: variant === 'bar' ? 'none' : undefined,
          height: 14,
          bottom: 4,
          borderColor: colors.grid,
          backgroundColor: colors.background,
          fillerColor: `${colors.palette[0]}12`,
          dataBackground: { lineStyle: { color: colors.muted }, areaStyle: { color: colors.grid } },
          selectedDataBackground: {
            lineStyle: { color: colors.palette[0] },
            areaStyle: { color: colors.palette[0], opacity: 0.1 },
          },
          handleStyle: { color: colors.background, borderColor: colors.palette[0] },
          textStyle: { color: colors.muted, fontSize: 10 },
          brushSelect: false,
        },
      ],
      xAxis: {
        type: 'time',
        boundaryGap: false,
        splitNumber: narrow ? 3 : 6,
        // Bars are wider than their sample: a backfill day starts at 00:00
        // while the point is 23:59, and a live bar ends one step later.
        ...(domain ? { min: domain.xMin, max: domain.xMax } : {}),
        axisLine: { lineStyle: { color: colors.grid } },
        axisTick: { show: false },
        axisLabel: {
          color: colors.muted,
          fontSize: 11,
          hideOverlap: true,
          showMaxLabel: true,
          margin: 8,
          formatter: (value: number) => {
            if (xLabelMode === 'month') return monthYearFormatter.format(new Date(value))
            if (xLabelMode === 'time') return parisTick(value, showTime())
            if (xLabelMode === 'utc-day' || xLabelMode === 'utc-time')
              return utcTick(value, xLabelMode === 'utc-time' && showTime())
            return formatParisDay(value)
          },
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: barYMax(restore?.start ?? 0, restore?.end ?? 100),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: colors.muted,
          fontSize: 11,
          // The bar max is 5 % above the tallest column; its label would sit on top of the last round tick.
          showMaxLabel: domain || yMax === 1.05 ? false : undefined,
          formatter: (value: number) => formatValue(value, unit),
        },
        splitLine: { lineStyle: { color: colors.grid, type: 'dashed' } },
      },
      series:
        variant === 'bar' && stackedBars
          ? stackedBars.map((entry, index) => {
              const color = series[index]?.color ?? colors.palette[index % colors.palette.length]
              return {
                type: 'custom' as const,
                name: entry.name,
                color,
                coordinateSystem: 'cartesian2d' as const,
                encode: { x: 0, y: 1 },
                itemStyle: { color },
                // Highlighting moves custom bars onto a hover layer, which
                // drops the other colours for a frame and makes the column flicker.
                emphasis: { disabled: true },
                legendHoverLink: false,
                data: hiddenSeries.includes(entry.name)
                  ? []
                  : entry.points.map((point) => [
                      point.x,
                      point.y,
                      point.start,
                      point.end,
                      point.base,
                    ]),
                renderItem: renderStackedBar,
              }
            })
          : series.map((entry, index) => {
              const color = entry.color ?? colors.palette[index % colors.palette.length]
              const filled = fillGaps(entry.points, stepMs)
              // A singleton or a point cut off by holes has no line segment: draw its
              // symbol so real data never looks like an empty chart.
              const isolated = hasIsolatedPoint(filled, stepMs)
              return {
                type: 'line' as const,
                name: entry.name,
                data: filled.map((point) => [point.x, point.y]),
                showSymbol: isolated,
                symbol: 'circle',
                symbolSize: 4,
                smooth: false,
                sampling,
                connectNulls: false,
                lineStyle: { width: 2.3, color, join: 'round' },
                itemStyle: { color },
                areaStyle: area ? { opacity: stacked ? 0.16 : 0.08, color } : undefined,
                stack: stacked ? 'total' : undefined,
                emphasis: { focus: 'series' as const },
                markLine:
                  index === 0 && thresholdLines && thresholdLines.length > 0
                    ? {
                        silent: true,
                        symbol: 'none',
                        lineStyle: { color: colors.warning, type: 'dashed', width: 1 },
                        label: {
                          color: colors.muted,
                          fontSize: 10,
                          formatter: (params: { value: number }) =>
                            formatPercent(Number(params.value)),
                          position: 'insideEndTop' as const,
                        },
                        data: thresholdLines.map((value) => ({ yAxis: value })),
                      }
                    : undefined,
              }
            }),
    }

    instance.setOption(option, { notMerge: true })
    if (restore) {
      instance.dispatchAction({
        type: 'dataZoom',
        start: restore.start,
        end: restore.end,
      })
    } else {
      if (container.current) delete container.current.dataset.zoom
      zoomState.current = null
    }

    const onZoom = (event: unknown) => {
      if (typeof event !== 'object' || event === null) return
      // The slider sends start/end; wheel and pinch zoom send them in a batch.
      const batch = (event as { batch?: unknown }).batch
      const payload = (Array.isArray(batch) ? batch[0] : event) as
        { start?: unknown; end?: unknown } | undefined
      const start = payload?.start
      const end = payload?.end
      if (typeof start !== 'number' || typeof end !== 'number') return
      zoomState.current = { key: dataKey, start, end }
      if (container.current) container.current.dataset.zoom = `${start},${end}`
      if (stackedBars) instance.setOption({ yAxis: { max: barYMax(start, end) } })
    }
    instance.on('datazoom', onZoom)

    const onLegendChange = (event: unknown) => {
      if (typeof event !== 'object' || event === null) return
      const selected = (event as { selected?: unknown }).selected
      if (typeof selected !== 'object' || selected === null) return
      const hidden = Object.entries(selected as Record<string, boolean>)
        .filter(([, visible]) => !visible)
        .map(([name]) => name)
      setLegendState((current) => {
        if (current.key === dataKey && current.hidden.join('\u0000') === hidden.join('\u0000')) {
          return current
        }
        return { key: dataKey, hidden }
      })
    }
    instance.on('legendselectchanged', onLegendChange)

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => instance.resize()) : null
    if (observer && container.current) observer.observe(container.current)
    const onResize = () => instance.resize()
    window.addEventListener('resize', onResize)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', onResize)
      instance.off('datazoom', onZoom)
      instance.off('legendselectchanged', onLegendChange)
      instance.getZr().off('mousemove', onPointer)
    }
  }, [
    ariaLabel,
    area,
    dataKey,
    description,
    hasData,
    hiddenSeries,
    legendVisible,
    narrow,
    reducedMotion,
    resolvedTheme,
    sampling,
    series,
    stacked,
    stepMs,
    thresholdLines,
    unit,
    variant,
    xLabelMode,
    yMax,
  ])

  useEffect(() => {
    return () => {
      chart.current?.dispose()
      chart.current = null
    }
  }, [])

  if (!hasData) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        icon={ChartNoAxesCombined}
        className="min-h-56"
      />
    )
  }

  return (
    <div className="min-w-0">
      {description ? (
        <p id={descriptionId} className="sr-only">
          {description}
        </p>
      ) : null}
      <div
        className={
          rankedLegend
            ? 'grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(310px,31%)] lg:gap-6'
            : undefined
        }
      >
        <div
          ref={container}
          className="w-full min-w-0"
          style={{ height }}
          role="img"
          aria-label={ariaLabel}
          aria-describedby={description ? descriptionId : undefined}
          data-data-key={dataKey}
          data-series-count={series.length}
          data-legend-mode={legendMode}
          data-x-label-mode={xLabelMode}
          data-stacked={variant === 'bar' || stacked ? 'true' : 'false'}
          data-chart={variant}
          data-hidden-series={hiddenKey}
        />
        {rankedLegend && (
          <RankedLegend
            series={series}
            title={rankedLegend}
            hidden={hiddenSeries}
            toggle={toggleSeries}
            reset={() => setLegendState({ key: dataKey, hidden: [] })}
            height={height}
          />
        )}
      </div>
      {legendAsList ? (
        <ul
          className={`mt-3 flex flex-wrap gap-x-4 text-xs ${variant === 'bar' ? 'md:hidden' : ''}`}
          aria-label="Légende des séries"
        >
          {series.map((entry, index) => {
            const hidden = hiddenSeries.includes(entry.name)
            return (
              <li key={entry.name}>
                <button
                  type="button"
                  aria-pressed={!hidden}
                  aria-label={hidden ? `Afficher ${entry.name}` : `Masquer ${entry.name}`}
                  title={hidden ? `Afficher ${entry.name}` : `Masquer ${entry.name}`}
                  onClick={() => toggleSeries(entry.name)}
                  className="focus-visible:ring-ring hover:text-primary inline-flex min-h-8 items-center gap-1.5 rounded px-0.5 text-left font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: hidden
                        ? 'var(--unknown)'
                        : (entry.color ?? `var(--chart-${(index % fallbackPalette.length) + 1})`),
                    }}
                    aria-hidden="true"
                  />
                  <span
                    className={
                      hidden ? 'text-muted-foreground wrap-anywhere line-through' : 'wrap-anywhere'
                    }
                  >
                    {entry.name}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
      {table ? (
        <details
          key="chart-data-table"
          className="group mt-2 border-t pt-2"
          onToggle={(event) => setTableOpen(event.currentTarget.open)}
        >
          <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-9 flex-wrap items-center gap-1.5 rounded text-xs font-medium focus-visible:ring-2 focus-visible:outline-none sm:min-h-7">
            <ChevronRight
              className="size-3.5 shrink-0 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
            <span>
              {tableOpen ? 'Masquer les données' : 'Voir les données sous forme de tableau'}
            </span>
            {table.summaryHint ? (
              <span className="ml-auto font-normal">{table.summaryHint}</span>
            ) : null}
          </summary>
          <div
            ref={tableScroll}
            className="scroll-shadow mt-2 max-h-72 overflow-auto rounded-md border"
            role="region"
            aria-label={`Données du graphique — ${ariaLabel}`}
            tabIndex={0}
          >
            <table className="w-full border-collapse text-xs">
              <caption className="sr-only">{ariaLabel}</caption>
              <thead className="bg-muted/60 sticky top-0">
                <tr>
                  {table.columns.map((column, columnIndex) => (
                    <th
                      key={column.label}
                      scope="col"
                      className={`text-muted-foreground border-b px-2 py-1.5 font-medium whitespace-nowrap sm:px-2.5 ${column.align === 'right' ? 'text-right' : 'text-left'} ${
                        columnIndex === table.columns.length - 1
                          ? 'bg-muted sticky right-0 z-10 sm:static sm:bg-transparent'
                          : ''
                      }`}
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableOpen &&
                  table.rows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="border-b last:border-0">
                      {row.map((cell, cellIndex) => (
                        <td
                          key={cellIndex}
                          className={`bg-card px-2 py-1.5 tabular-nums sm:bg-transparent sm:px-2.5 ${table.columns[cellIndex]?.align === 'right' ? 'text-right' : ''} ${
                            cellIndex === row.length - 1 ? 'sticky right-0 z-[1] sm:static' : ''
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
              {table.footer ? (
                <tfoot className="bg-muted/60 font-medium">
                  <tr>
                    {table.footer.map((cell, cellIndex) => (
                      <td
                        key={cellIndex}
                        className={`border-t px-2 py-1.5 tabular-nums sm:px-2.5 ${table.columns[cellIndex]?.align === 'right' ? 'text-right' : ''} ${
                          cellIndex === table.footer!.length - 1
                            ? 'bg-muted sticky right-0 z-[2] sm:static sm:bg-transparent'
                            : ''
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
          {table.note ? <p className="text-muted-foreground mt-1 text-xs">{table.note}</p> : null}
          {tableOverflowing ? (
            <p className="text-muted-foreground mt-1 text-xs">
              Défilement horizontal… La dernière colonne reste visible.
            </p>
          ) : null}
        </details>
      ) : null}
    </div>
  )
}
