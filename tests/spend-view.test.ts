import { describe, expect, it } from 'vitest'
import {
  buildHermesRows,
  buildSpendRows,
  filterSpendRows,
  groupSpendByModel,
  spendSeries,
  groupHermesByProvider,
  groupSpendByProvider,
  normalizeSpendGrouping,
} from '~/lib/spend-view'
import type { LeoUser, PersonSpend } from '~/lib/types'

const totals = { tokensIn: 0, tokensOut: 0, cacheRead: 0 }

function person(virtualKey: string, providers: PersonSpend['providers']): PersonSpend {
  return {
    virtualKey,
    origin: 'bifrost',
    ...totals,
    tokensIn: providers.reduce((sum, provider) => sum + provider.tokensIn, 0),
    tokensOut: providers.reduce((sum, provider) => sum + provider.tokensOut, 0),
    providers,
  }
}

describe('normalizeSpendGrouping', () => {
  it('keeps the key view unless the URL asks for a provider grouping', () => {
    expect(normalizeSpendGrouping(undefined)).toBe('key')
    expect(normalizeSpendGrouping('key')).toBe('key')
    expect(normalizeSpendGrouping('nope')).toBe('key')
    expect(normalizeSpendGrouping('provider')).toBe('provider')
    expect(normalizeSpendGrouping('model')).toBe('model')
  })

  it('groups a shared model without duplicating tokens and filters down to matching leaves', () => {
    const rows = buildSpendRows(
      ['blue', 'green'].map((key) =>
        person(key, [
          {
            ...totals,
            provider: 'demo',
            tokensIn: 10,
            models: [
              { ...totals, model: 'one', tokensIn: 2 },
              { ...totals, model: 'two', tokensIn: 8 },
            ],
          },
        ]),
      ),
    )
    const models = groupSpendByModel(rows)
    expect(models.map((m) => [m.label, m.tokensIn])).toEqual([
      ['two', 16],
      ['one', 4],
    ])
    expect(models[0]?.children[0]?.children).toHaveLength(2)
    expect(filterSpendRows(models, 'GREEN').map((m) => m.tokensIn)).toEqual([8, 2])
    expect(filterSpendRows(rows, 'ONE').map((m) => m.tokensIn)).toEqual([2, 2])
    expect(filterSpendRows(rows, 'else')).toHaveLength(0)
    expect(rows[0]?.tokensIn).toBe(10)
  })

  it('combines daily and live samples in UTC without adding days or changing the sum', () => {
    const lines = spendSeries(
      [
        {
          name: 'example',
          points: [
            { timestamp: 3600, value: 2 },
            { timestamp: 86340, value: 3 },
            { timestamp: 172800, value: 4 },
          ],
        },
      ],
      'day',
    )
    expect(lines[0]?.points).toEqual([
      { x: 0, y: 5 },
      { x: 172800000, y: 4 },
    ])
  })
})

describe('groupSpendByProvider', () => {
  const rows = buildSpendRows([
    person('atlas', [
      {
        provider: 'opencode-go',
        ...totals,
        tokensIn: 40,
        models: [{ model: 'deepseek-v4.1-flash', ...totals, tokensIn: 40 }],
      },
      {
        provider: 'bedrock',
        ...totals,
        tokensOut: 6,
        models: [{ model: 'anthropic/claude-sonnet-4.5', ...totals, tokensOut: 6 }],
      },
    ]),
    person('hermes-leo', [
      {
        provider: 'opencode-go',
        ...totals,
        tokensOut: 3,
        models: [{ model: 'deepseek-v4.1-flash', ...totals, tokensOut: 3 }],
      },
    ]),
    person('vide', [
      {
        provider: '',
        ...totals,
        tokensIn: 1,
        models: [{ model: '', ...totals, tokensIn: 1 }],
      },
    ]),
  ])

  it('lifts opencode-go above the keys and sorts providers by input plus output', () => {
    const grouped = groupSpendByProvider(rows)

    expect(grouped.map((row) => row.label)).toEqual(['opencode-go', 'bedrock', 'Sans fournisseur'])
    const opencode = grouped[0]
    expect(opencode?.rank).toBe(1)
    expect(opencode?.shareOfTokens).toBeCloseTo(43 / 50)
    expect(opencode?.tokensIn).toBe(40)
    expect(opencode?.tokensOut).toBe(3)
    expect(opencode?.children.map((row) => [row.label, row.tokensIn + row.tokensOut])).toEqual([
      ['atlas', 40],
      ['hermes-leo', 3],
    ])
    expect(opencode?.children[1]?.children.map((row) => row.label)).toEqual(['deepseek-v4.1-flash'])
    expect(grouped[2]?.children[0]?.children[0]?.label).toBe('Modèle inconnu')
  })
})

describe('groupHermesByProvider', () => {
  const camille: LeoUser = {
    user: 'Camille',
    source: 'telegram',
    tokensIn: 10,
    tokensOut: 2,
    cacheRead: 4,
    cacheWrite: 1,
    sessions: 0,
    providers: [
      {
        provider: 'opencode-go',
        tokensIn: 10,
        tokensOut: 2,
        cacheRead: 4,
        cacheWrite: 1,
        sessions: 14,
        models: [
          {
            model: 'deepseek-v4.1-flash',
            tokensIn: 10,
            tokensOut: 2,
            cacheRead: 4,
            cacheWrite: 1,
            sessions: 14,
          },
        ],
      },
    ],
  }
  const other: LeoUser = {
    user: '',
    source: 'other',
    tokensIn: 10,
    tokensOut: 0,
    cacheRead: 0,
    cacheWrite: 0,
    sessions: 40,
    providers: [
      {
        provider: 'custom',
        tokensIn: 6,
        tokensOut: 0,
        cacheRead: 0,
        cacheWrite: 0,
        sessions: 12,
        models: [],
      },
      {
        provider: 'opencode-go',
        tokensIn: 3,
        tokensOut: 0,
        cacheRead: 0,
        cacheWrite: 0,
        sessions: 3,
        models: [],
      },
    ],
  }

  it('keeps unscoped tokens under Sans fournisseur and leaves person sessions to the footer', () => {
    const grouped = groupHermesByProvider(buildHermesRows([camille], other, 'Hors Telegram'))

    expect(grouped.map((row) => row.label)).toEqual(['opencode-go', 'custom', 'Sans fournisseur'])
    const opencode = grouped[0]
    expect(opencode?.tokensIn).toBe(13)
    expect(opencode?.shareOfTokens).toBeCloseTo(15 / 22)
    expect(opencode?.rank).toBe(1)
    expect(opencode?.sessionsDisplay).toBe('detail')
    expect(opencode?.sessions).toBe(0)
    expect(opencode?.children.map((row) => [row.label, row.sessions, row.sessionsDisplay])).toEqual(
      [
        ['Camille', 14, 'scoped'],
        ['Hors Telegram', 3, 'scoped'],
      ],
    )
    const unattributed = grouped[2]
    expect(unattributed?.tokensIn).toBe(1)
    expect(unattributed?.sessions).toBe(0)
    expect(unattributed?.children.map((row) => row.label)).toEqual(['Hors Telegram'])
    expect(unattributed?.children[0]?.children).toEqual([])
    expect(opencode?.children[0]?.children[0]?.sessionsDisplay).toBe('model')
    const byPerson = buildHermesRows([camille], other, 'Hors Telegram')
    expect(byPerson[0]?.sessionsDisplay).toBeUndefined()
    expect(byPerson[0]?.children[0]?.sessionsDisplay).toBe('scoped')
    expect(byPerson[0]?.children[0]?.children[0]?.sessionsDisplay).toBe('model')
  })

  it('omits Sans fournisseur when the leftover is only the person session total', () => {
    const covered: LeoUser = { ...camille, sessions: 64 }
    const grouped = groupHermesByProvider(buildHermesRows([covered], null, 'Hors Telegram'))

    expect(grouped.map((row) => row.label)).toEqual(['opencode-go'])
    expect(grouped[0]?.sessions).toBe(0)
  })
})
