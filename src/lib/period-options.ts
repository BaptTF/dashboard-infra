import type { SpendWindow } from './types'

/**
 * One calendar-period vocabulary for both dashboards. The labels are the same
 * on Consommation and Abonnements; only what is plotted changes.
 */
export const PERIOD_OPTIONS = [
  { value: 'today', label: 'Aujourd’hui' },
  { value: 'yesterday', label: 'Hier' },
  { value: '7d', label: '7 derniers jours' },
  { value: '30d', label: '30 derniers jours' },
  { value: '1m', label: 'Mois en cours' },
  { value: 'last-month', label: 'Mois dernier' },
  { value: '3m', label: '3 mois' },
  { value: '6m', label: '6 mois' },
  { value: '1y', label: '1 an' },
  {
    value: 'all',
    label: 'Depuis le début',
    title: 'Au maximum deux ans, depuis la première donnée',
  },
] as const satisfies readonly { value: SpendWindow; label: string; title?: string }[]

export const periodLabels = new Map<SpendWindow, string>(
  PERIOD_OPTIONS.map(({ value, label }) => [value, label]),
)
periodLabels.set('custom', 'Sur mesure')
