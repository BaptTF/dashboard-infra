import { z } from 'zod'
import { subscriptionJoinKey } from './providers'

const name = z.string().trim().min(1)
const endDate = z.union([z.literal('disabled'), z.iso.datetime({ offset: true })])
const schema = z.record(name, z.record(name, endDate))

export function subscriptionEnds(now: Date, env: NodeJS.ProcessEnv) {
  const ends = new Map<string, string>()
  const raw = env.SUBSCRIPTION_ENDS?.trim()
  if (raw) {
    let config: z.infer<typeof schema>
    try {
      config = schema.parse(JSON.parse(raw))
    } catch {
      throw new Error('Configuration SUBSCRIPTION_ENDS invalide')
    }
    for (const [provider, accounts] of Object.entries(config)) {
      for (const [account, end] of Object.entries(accounts)) {
        ends.set(subscriptionJoinKey(provider, account), end)
      }
    }
  }

  function get(provider?: string, account?: string) {
    if (!provider || !account) return null
    const value = ends.get(subscriptionJoinKey(provider, account))
    if (!value) return null
    return value === 'disabled' || Date.parse(value) <= now.getTime() ? 'disabled' : value
  }

  return get
}
