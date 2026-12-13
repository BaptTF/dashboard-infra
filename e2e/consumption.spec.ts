import { expect, test } from '@playwright/test'
import { choosePeriod, gotoHydrated, periodTrigger } from './utils'

function parseTokens(text: string | null): number {
  const value = (text ?? '')
    .replace('Total courbe :', '')
    .replace(/ tokens$/, '')
    .replace(/\s/g, '')
  return value ? Number(value) : Number.NaN
}

test('an unversioned consumption request reloads the tab instead of serving tokens as dollars', async ({
  page,
}) => {
  await gotoHydrated(page, '/consommation?window=1m&source=bifrost&group=model&bucket=day')
  const current = page.url()
  await page.route('**/_serverFn/**', (route) => {
    const url = new URL(route.request().url())
    const payload = url.searchParams.get('payload')
    if (payload) url.searchParams.set('payload', payload.replace('"unit"', '"legacy"'))
    return route.continue({ url: url.href })
  })

  await Promise.all([
    page.waitForEvent('domcontentloaded', { timeout: 10000 }),
    page.getByRole('button', { name: 'Actualiser les données' }).click(),
  ])
  await page.unroute('**/_serverFn/**')
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true')
  await expect(page).toHaveURL(current)
  await expect(page.getByRole('heading', { name: 'Tokens dans le temps' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/[$€]/)
})

test('only the AI invoice breakdown shows money, independent of traffic and grouping', async ({
  page,
}) => {
  await gotoHydrated(page, '/consommation?window=last-month&source=all')
  const invoices = page.getByRole('button', { name: /Factures IA/ })
  await expect(invoices).toContainText('Aucune facture enregistrée')
  await expect(page.locator('main')).not.toContainText(/[$€]/)
  await choosePeriod(page, 'Mois en cours')
  await expect(invoices).toContainText('10,00 $')
  await expect(invoices).toContainText('1 facture · fin de période')
  await page.getByRole('button', { name: 'Par modèle', exact: true }).click()
  await expect(invoices).toContainText('10,00 $')
  await expect(page.getByRole('list', { name: 'Légende des séries' })).not.toContainText(/[$€]/)
  await expect(page.locator('main table').first()).not.toContainText(/[$€]/)
  await expect(page.locator('main')).not.toContainText(/Coût|Part du coût|12,50 €|4,20 €|8,00 €/i)
  await invoices.click()
  const line = page.getByRole('link', { name: /OpenCode · B · Go/ })
  await expect(line).toContainText('10,00 $')
  await line.click()
  await expect(page).toHaveURL(/facturation\?/)
  await expect(page).toHaveURL(/provider=opencode/)
  await expect(page).toHaveURL(/account=b/)
  await expect(page.getByRole('region', { name: 'Montants facturés' })).toContainText('10,00 $')
})

test('drills from person to provider and model, and keeps period/source in the URL', async ({
  page,
}) => {
  await gotoHydrated(page, '/consommation?window=1m&source=all')
  await expect(page.getByRole('heading', { level: 1, name: 'Consommation' })).toBeVisible()
  await expect(page.getByText('Factures IA', { exact: true })).toBeVisible()
  await expect(page.getByText('Bifrost · tokens')).toBeVisible()
  await expect(page.getByText('Bifrost · cache lu')).toBeVisible()
  await expect(page.getByText('Hermes · sessions')).toBeVisible()
  // Only four useful summary cards: no separate entry/output cards.
  await expect(page.getByText('Bifrost · entrée', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Bifrost · sortie', { exact: true })).toHaveCount(0)

  const expandPerson = page.getByRole('button', { name: /^(Déplier|Replier) tailscale-noe$/ })
  await expandPerson.scrollIntoViewIfNeeded()
  await expandPerson.click()
  await expect(expandPerson).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('bedrock', { exact: true }).first()).toBeVisible()
  await page
    .getByRole('button', { name: /bedrock/ })
    .first()
    .click()
  await expect(page.getByText('anthropic/claude-sonnet-4.5', { exact: true }).first()).toBeVisible()

  await expect(page.getByText('compteur increase')).toHaveCount(0)
  await expect(page.getByText('fenêtre Hermes')).toHaveCount(0)

  await choosePeriod(page, '3 mois')
  await expect(page).toHaveURL(/window=3m/)
  await expect(periodTrigger(page)).toContainText('3 mois')
  await page.getByRole('button', { name: 'Léo', exact: true }).click()
  await expect(page).toHaveURL(/source=leo/)
  await expect(page.getByRole('heading', { name: 'Hermes Léo · personnes Telegram' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Clés Bifrost/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tokens dans le temps' })).toBeVisible()

  // One source filter drives cards, tables and the curve together. Léo is the
  // Bifrost key hermes-leo, with Hermes kept as a distinct detail view.
  await expect(page.getByText('Modèles utilisés')).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/[$€]/)
  await expect(page.getByText('Hermes Léo · sessions')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Déplier hermes-leo' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Déplier hermes-lea' })).toHaveCount(0)

  const url = page.url()
  await page.getByRole('button', { name: 'Actualiser les données' }).click()
  await expect(page).toHaveURL(url)
  await page.reload()
  await expect(page).toHaveURL(url)
  await expect(periodTrigger(page)).toContainText('3 mois')
})

test('shows Hermes keys as Bifrost keys and offers all-time', async ({ page }) => {
  await gotoHydrated(page, '/consommation?window=1m&source=all')
  await expect(page.getByRole('heading', { name: /Clés Bifrost/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Déplier hermes-leo' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Déplier hermes-lea' })).toBeVisible()

  await choosePeriod(page, 'Depuis le début')
  await expect(page).toHaveURL(/window=all/)
  await expect(periodTrigger(page)).toContainText('Depuis le début')
  await expect(page.getByRole('heading', { name: 'Tokens dans le temps' })).toBeVisible()
  await page.getByText('Méthode de calcul').click()
  const description = page.getByText(/Tokens reconstruits.*backfill inclus/).first()
  await expect(description).toBeVisible()
  await expect(description).toContainText(/totaux identiques à la somme des points/)
  await expect(page.getByText(/Total courbe :/)).toBeVisible()
})

test('all-time keeps Léo and Léa Bifrost keys instead of an empty source', async ({ page }) => {
  for (const [source, key] of [
    ['leo', 'hermes-leo'],
    ['lea', 'hermes-lea'],
  ] as const) {
    await gotoHydrated(page, `/consommation?window=all&source=${source}`)
    await expect(page.getByText('Aucune consommation pour cette source')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: /Clés Bifrost/ })).toBeVisible()
    await expect(page.getByRole('button', { name: `Déplier ${key}` })).toBeVisible()
    await expect(page.getByText('Modèles utilisés')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Tokens dans le temps' })).toBeVisible()
    await expect(page.getByText(/Vue Hermes par personne indisponible/)).toBeVisible()
  }
})

test('the accessible token table contains every point and sums to the curve total', async ({
  page,
}, testInfo) => {
  await gotoHydrated(page, '/consommation?window=1m&source=all')
  const totalLabel = page.getByText(/Total courbe :/).first()
  await expect(totalLabel).toBeVisible()
  await expect(totalLabel).toHaveText(/[\d\s]+ tokens$/)
  const total = parseTokens(await totalLabel.textContent())
  expect(Number.isFinite(total)).toBe(true)

  await page.waitForTimeout(1000)
  const summary = page
    .locator('summary', { hasText: 'Voir les données sous forme de tableau' })
    .first()
  await summary.scrollIntoViewIfNeeded()
  if (testInfo.project.name.includes('mobile')) await summary.tap()
  else await summary.click()
  const region = page.getByRole('region', { name: /Données du graphique/ }).first()
  await expect(region).toBeVisible()
  const rows = region.locator('tbody tr')
  const rowCount = await rows.count()
  expect(rowCount).toBeGreaterThan(24)

  const tokens = await rows.evaluateAll((elements) =>
    elements.map((row) => row.querySelectorAll('td')[2]?.textContent ?? ''),
  )
  const sum = tokens.reduce((count, text) => count + parseTokens(text), 0)
  // Rounded rows can drift by a cent each; the table must not be truncated.
  expect(sum).toBe(total)
  expect(parseTokens(await region.locator('tfoot td').nth(2).textContent())).toBe(total)
})

test('the mobile series legend can hide a key and rescale the chart', async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.includes('mobile'), 'DOM legend is the mobile control')
  await gotoHydrated(page, '/consommation?window=all&source=all')
  const chart = page.locator('[data-data-key^="bifrost-all-day"]')
  await expect(chart).toHaveAttribute('data-stacked', 'true')
  await expect(chart).toHaveAttribute('data-hidden-series', '')

  const hide = page.getByRole('button', { name: 'Masquer hermes-lea' })
  await expect(hide).toBeVisible()
  await hide.click()
  const show = page.getByRole('button', { name: 'Afficher hermes-lea' })
  await expect(show).toBeVisible()
  await expect(show).toHaveAttribute('aria-pressed', 'false')
  await expect(chart).toHaveAttribute('data-hidden-series', 'hermes-lea')

  await show.click()
  await expect(chart).toHaveAttribute('data-hidden-series', '')
  await expect(page.getByRole('button', { name: 'Masquer hermes-lea' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('back and forward resynchronise period and source controls', async ({ page }) => {
  await gotoHydrated(page, '/consommation?window=1m&source=all')
  const all = page.getByRole('button', { name: 'Tout', exact: true })
  const leo = page.getByRole('button', { name: 'Léo', exact: true })

  await choosePeriod(page, '3 mois')
  await expect(periodTrigger(page)).toContainText('3 mois')
  await leo.click()
  await expect(leo).toHaveAttribute('aria-pressed', 'true')

  await page.goBack()
  await expect(page).toHaveURL(/source=all/)
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await expect(leo).toHaveAttribute('aria-pressed', 'false')

  await page.goBack()
  await expect(page).toHaveURL(/window=1m/)
  await expect(periodTrigger(page)).toContainText('Mois en cours')
  await expect(periodTrigger(page)).not.toContainText('3 mois')

  await page.goForward()
  await expect(periodTrigger(page)).toContainText('3 mois')
  await expect(periodTrigger(page)).not.toContainText('Mois en cours')
})

test('groups the tables by provider and keeps the choice in the URL', async ({ page }) => {
  await gotoHydrated(page, '/consommation?window=1m&source=all')
  const byKey = page.getByRole('button', { name: 'Par clé', exact: true })
  const byProvider = page.getByRole('button', { name: 'Par fournisseur', exact: true })
  await expect(byKey).toHaveAttribute('aria-pressed', 'true')

  await byProvider.click()
  await expect(page).toHaveURL(/group=provider/)
  await expect(byProvider).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: 'Répartition par fournisseur' })).toBeVisible()

  const bifrost = page.getByRole('region', { name: /Consommation Bifrost par fournisseur/ })
  await expect(bifrost.getByRole('button', { name: 'Déplier tailscale-noe' })).toHaveCount(0)
  await bifrost.getByRole('button', { name: 'Déplier opencode-go' }).click()
  await expect(bifrost.getByRole('button', { name: 'Déplier tailscale-camille' })).toBeVisible()
  await bifrost.getByRole('button', { name: 'Déplier tailscale-camille' }).click()
  await expect(bifrost.getByText('deepseek-v4.1-flash', { exact: true })).toBeVisible()

  const leo = page.getByRole('region', { name: /Consommation Hermes leo par fournisseur/ })
  await expect(leo.getByRole('button', { name: 'Déplier Sans fournisseur' })).toHaveCount(0)
  await expect(leo.getByRole('button', { name: 'Déplier opencode-go' })).toBeVisible()

  await expect(page.getByRole('heading', { name: /Fournisseurs Bifrost/ })).toBeVisible()
  await expect(page.getByRole('group', { name: /Regroupement/ })).toBeVisible()
  await expect(page.getByText('Bifrost · tokens')).toBeVisible()
  await expect(page.locator('[data-data-key*="-provider"]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Masquer opencode-go' })).toBeVisible()

  await byKey.click()
  await expect(page).toHaveURL(/group=key/)
  await expect(page.getByRole('button', { name: 'Déplier tailscale-noe' })).toBeVisible()

  // Grouping replaces the current history entry so it does not bury period and source.
  const historyLength = await page.evaluate(() => history.length)
  await byProvider.click()
  await byKey.click()
  expect(await page.evaluate(() => history.length)).toBe(historyLength)
  await expect(page).toHaveURL(/group=key/)
})

test('a slow filter change keeps previous data visible and announces the update', async ({
  page,
}) => {
  await gotoHydrated(page, '/consommation?window=1m&source=all')
  await expect(page.getByText('Bifrost · tokens')).toBeVisible()

  await page.route('**/_serverFn/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    // A superseded server-function request can already be handled by the time
    // the artificial delay ends; the test only needs the slow initial request.
    await route.continue().catch(() => undefined)
  })

  await choosePeriod(page, '3 mois')
  await expect(page).toHaveURL(/window=3m/)
  await expect(periodTrigger(page)).toContainText('3 mois')
  await expect(page.getByText('Mise à jour…')).toBeVisible()
  // keepPreviousData: the old cards stay on screen until the new payload lands.
  await expect(page.getByText('Bifrost · tokens')).toBeVisible()
  await page.unroute('**/_serverFn/**')
})
