import { Coins, Database, Users, Zap } from 'lucide-react'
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
import { cn } from '~/lib/utils'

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

  if (!showBifrost && !showHermes) return null

  return (
    <div
      className={cn(
        'grid grid-cols-2 items-stretch gap-3 lg:gap-5',
        showHermes ? 'lg:grid-cols-4' : 'md:grid-cols-3',
      )}
    >
      {showBifrost ? (
        <>
          <MetricCard
            label="Bifrost · coût"
            value={formatCurrency(bifrost.cost)}
            hint={selectedKey ? `Clé ${selectedKey}` : 'Toutes les clés, Hermes inclus'}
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
            hint={`${formatPercent(cacheShare)} des tokens d’entrée`}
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
      ) : null}
    </div>
  )
}
