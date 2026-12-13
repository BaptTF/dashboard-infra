import { Coins, Database, Layers, Users, Zap } from 'lucide-react'
import { MetricCard } from '~/components/metric-card'
import {
  formatCurrency,
  formatDecimal,
  formatPercent,
  formatTokens,
  formatTokensExact,
  share,
} from '~/lib/format'
import { sumLeo, sumPeople } from '~/lib/spend'
import {
  includesAgent,
  includesBifrost,
  selectedBifrostKey,
  type SpendSource,
} from '~/lib/spend-view'
import type { SpendReport } from '~/lib/types'

export function SpendSummary({ report, source }: { report: SpendReport; source: SpendSource }) {
  const selectedKey = selectedBifrostKey(source)
  const people = selectedKey
    ? report.people.filter((person) => person.virtualKey === selectedKey)
    : report.people
  const bifrost = sumPeople(people, 'bifrost')
  const leo = sumLeo(report.leo, report.leoOther)
  const lea = sumLeo(report.lea, report.leaOther)
  const cacheShare = share(bifrost.cacheRead, bifrost.tokensIn)
  const bifrostTokens = bifrost.tokensIn + bifrost.tokensOut
  const hasBifrostData =
    bifrost.cost !== 0 ||
    bifrost.tokensIn !== 0 ||
    bifrost.tokensOut !== 0 ||
    bifrost.cacheRead !== 0
  const hasLeoData =
    leo.costUsd !== 0 ||
    leo.sessions !== 0 ||
    leo.tokensIn !== 0 ||
    leo.tokensOut !== 0 ||
    leo.cacheRead !== 0 ||
    leo.cacheWrite !== 0
  const hasLeaData =
    lea.costUsd !== 0 ||
    lea.sessions !== 0 ||
    lea.tokensIn !== 0 ||
    lea.tokensOut !== 0 ||
    lea.cacheRead !== 0 ||
    lea.cacheWrite !== 0
  const showBifrost = includesBifrost(source) && hasBifrostData
  const showLeo = includesAgent(source, 'leo') && hasLeoData
  const showLea = includesAgent(source, 'lea') && hasLeaData
  const hermesSessions = (showLeo ? leo.sessions : 0) + (showLea ? lea.sessions : 0)
  const hermesCache = share(
    (showLeo ? leo.cacheRead + leo.cacheWrite : 0) + (showLea ? lea.cacheRead + lea.cacheWrite : 0),
    (showLeo ? leo.tokensIn + leo.cacheRead + leo.cacheWrite : 0) +
      (showLea ? lea.tokensIn + lea.cacheRead + lea.cacheWrite : 0),
  )
  const showHermes = showLeo || showLea
  const models = new Map<string, number>()
  for (const person of people) {
    if (person.origin !== 'bifrost') continue
    for (const provider of person.providers) {
      for (const { model, cost } of provider.models)
        models.set(model, (models.get(model) ?? 0) + cost)
    }
  }
  const top = [...models].sort((a, b) => b[1] - a[1])[0]

  if (!showBifrost && !showHermes) return null

  return (
    <div className="grid grid-cols-2 items-stretch gap-3 lg:grid-cols-4 lg:gap-5">
      {showBifrost ? (
        <>
          <MetricCard
            label="Bifrost · coût"
            value={formatCurrency(bifrost.cost)}
            hint={
              selectedKey
                ? `Clé ${selectedKey}`
                : `${people.length} clé${people.length > 1 ? 's' : ''} · ${models.size} modèle${models.size > 1 ? 's' : ''}`
            }
            icon={Coins}
            tone="primary"
          />
          <MetricCard
            label="Bifrost · tokens"
            value={formatTokens(bifrostTokens)}
            valueTitle={`${formatTokensExact(bifrost.tokensIn)} entrée + ${formatTokensExact(bifrost.tokensOut)} sortie`}
            hint={`${formatTokens(bifrost.tokensIn)} entrée · ${formatTokens(bifrost.tokensOut)} sortie`}
            icon={Database}
            tone="info"
          />
          <MetricCard
            label="Bifrost · cache lu"
            value={formatTokens(bifrost.cacheRead)}
            valueTitle={formatTokensExact(bifrost.cacheRead)}
            hint={
              bifrost.tokensIn ? `${formatPercent(cacheShare)} des entrées` : 'Entrées inconnues'
            }
            icon={Zap}
            tone="success"
          />
        </>
      ) : null}
      {showHermes ? (
        <MetricCard
          label={
            source === 'leo'
              ? 'Hermes Léo · sessions'
              : source === 'lea'
                ? 'Hermes Léa · sessions'
                : 'Hermes · sessions'
          }
          value={formatDecimal(hermesSessions)}
          hint={`${formatPercent(hermesCache)} de cache · hors cumul`}
          icon={Users}
          tone="warning"
        />
      ) : showBifrost ? (
        <MetricCard
          label="Premier modèle"
          value={top && top[1] > 0 ? formatPercent(share(top[1], bifrost.cost)) : '—'}
          hint={
            top && top[1] > 0 ? (
              <span className="block truncate" title={top[0]}>
                {top[0] || 'Modèle inconnu'} · part du coût
              </span>
            ) : (
              'Aucun coût ventilé'
            )
          }
          icon={Layers}
          tone="warning"
        />
      ) : null}
    </div>
  )
}
