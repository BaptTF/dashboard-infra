import { expect, test } from '@playwright/test'
import { choosePeriod, gotoHydrated, periodTrigger } from './utils'

test('compact subscriptions page keeps weakest link, real quotas and OpenCode weights', async ({
  page,
}) => {
  await gotoHydrated(page, '/?window=monthly&history=1m')
  await expect(page.getByRole('heading', { level: 1, name: 'Abonnements' })).toBeVisible()
  await expect(page.getByText('Maillon faible')).toBeVisible()
  await expect(page.getByRole('heading', { name: /OpenCode/ }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: /Vercel/ }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Équipe', level: 3 })).toBeVisible()
  await page.getByRole('button', { name: /Détails · Vercel/ }).click()
  const credits = page.locator('[data-subscription="team"] > div[id]')
  await expect(credits.getByText('Solde AI Gateway')).toBeVisible()
  await expect(page.getByText(/Cumul consommé/)).toBeVisible()
  await expect(credits.getByText('Token Pass')).toBeVisible()
  // The separator is explicit: "OpenCode · A", never a run-together label.
  await expect(page.getByText('OpenCode · A', { exact: true })).toHaveCount(0)
  await expect(page.locator('[data-subscription="a"]')).toHaveCount(0)
  await expect(page.locator('[data-subscription="b"]')).toBeVisible()
  // The weakest-link hint names the chosen quota, not only provider/subscription.
  await expect(page.getByText(/OpenCode · B — Total · Hebdomadaire/).first()).toBeVisible()
  // The dry-day card names the quota that owns the maximum projection.
  await expect(page.getByText(/OpenCode · main — Total · Mensuel/)).toBeVisible()

  // The duplicated top-level KPI cards and the separate weights panel are gone.
  await expect(page.getByText('Coût mensuel', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Collecte', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Poids Bifrost des clés OpenCode' })).toHaveCount(
    0,
  )

  await page.getByRole('button', { name: 'Détails · OpenCode · main' }).click()
  await expect(page.getByText('main-01', { exact: true }).first()).toBeVisible()
  const mainZero = page.locator('li').filter({ hasText: 'main-02' })
  await expect(mainZero).toContainText('zéro')

  await page.getByRole('button', { name: /Détails · Devin/ }).click()
  await expect(page.getByText(/Reset ACU dans/)).toBeVisible()
  // 1m is the current month on the consumption page, but the quota history keeps
  // explicit monthly/weekly/daily/rolling controls.
  await expect(page.getByText(/· Total$/).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quotidien', exact: true })).toBeVisible()
  // One failing subscription does not turn fresh data into a stale page banner.
  await expect(page.getByText('Données anciennes')).toHaveCount(0)

  const selected = page.getByRole('link', { name: 'Abonnements', exact: true })
  await expect(selected).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('link', { name: 'Consommation', exact: true })).not.toHaveAttribute(
    'aria-current',
    'page',
  )
})

test('Antigravity separates shared model pools, disabled limits and real zeros without a price', async ({
  page,
}) => {
  await gotoHydrated(page, '/?window=weekly&history=1m')
  await expect(page.getByRole('heading', { name: /Antigravity/, level: 2 })).toBeVisible()
  const account = page.locator('[data-subscription="personal"]')
  const gemini = account.getByRole('group', { name: 'Gemini' })
  const shared = account.getByRole('group', { name: 'Claude et GPT' })
  await expect(gemini.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '81')
  await expect(gemini.getByText('Désactivé')).toBeVisible()
  await expect(shared.getByRole('progressbar', { name: 'Hebdo' })).toHaveAttribute(
    'aria-valuenow',
    '36',
  )
  await expect(shared.getByRole('progressbar', { name: '5 h' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  )
  await account.getByRole('button', { name: /Détails · Antigravity/ }).click()
  const details = account.locator('> div[id]')
  await expect(details.getByText(/Reste : 64\s*%/)).toBeVisible()
  await expect(details.getByText(/Reset le/)).toHaveCount(2)
  await expect(account).not.toContainText(/1970|\$|€/)
  const legend = page.getByRole('list', { name: 'Légende des séries' })
  await expect(legend).toContainText('Antigravity · Gemini')
  await expect(legend).toContainText('Antigravity · Claude et GPT')
  await page.getByRole('button', { name: 'Glissant', exact: true }).click()
  await expect(page.locator('[data-data-key^="quotas-rolling-"]')).toBeVisible()
  await expect(legend).toContainText('Antigravity · Claude et GPT')
  await expect(legend).not.toContainText('Antigravity · Gemini')
})

test('attention filter keeps real incidents and the global picture while details expand', async ({
  page,
}) => {
  await gotoHydrated(page, '/')
  const watch = page.getByRole('button', { name: /^À surveiller/ })
  const account = page.locator('[data-subscription="r"]')
  const details = account.getByRole('button', { name: /Détails · OpenCode/ })
  await expect(page.locator('[data-subscription="n"]')).toBeVisible()
  await watch.click()
  await expect(watch).toHaveAttribute('aria-pressed', 'true')
  await expect(account).toBeVisible()
  await expect(page.locator('[data-subscription="n"]')).toHaveCount(0)
  await expect(page.locator('[data-subscription="b"]')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Historique des quotas' })).toBeVisible()
  await details.focus()
  await page.keyboard.press('Enter')
  await expect(details).toHaveAttribute('aria-expanded', 'true')
  await expect(account.getByText('r-01')).toBeVisible()
  await page.getByRole('button', { name: /^Tous les comptes/ }).click()
  await expect(page.locator('[data-subscription="n"]')).toBeVisible()
  await expect(details).toHaveAttribute('aria-expanded', 'true')
})

test('open_code subscription collection is per subscription, never the first one', async ({
  page,
}) => {
  await gotoHydrated(page, '/?window=monthly&history=1m')
  const failing = page.locator('[data-subscription="r"]')
  const healthy = page.locator('[data-subscription="main"]')
  await expect(failing).toHaveAttribute('data-collection', 'failure')
  await expect(failing).toContainText('Collecte en échec')
  await expect(healthy).toHaveAttribute('data-collection', 'ok')
  await expect(healthy).toContainText('Collecte à jour')
  // The provider aggregate exposes the failure instead of hiding it behind main.
  await expect(
    page
      .locator('[data-subscription="r"]')
      .getByText('Collecte en échec')
      .filter({ visible: true }),
  ).toBeVisible()
})

test('history controls live in the URL, use aria-pressed and survive a refresh', async ({
  page,
}) => {
  await gotoHydrated(page, '/?window=monthly&history=1m')
  const weekly = page.getByRole('button', { name: 'Hebdo', exact: true })
  await weekly.click()
  await expect(page).toHaveURL(/window=weekly/)
  await expect(weekly).toHaveAttribute('aria-pressed', 'true')
  await choosePeriod(page, '3 mois')
  await expect(page).toHaveURL(/history=3m/)
  await expect(periodTrigger(page)).toContainText('3 mois')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Abonnements' })).toBeVisible()
  await expect(page).toHaveURL(/window=weekly/)
  await expect(page).toHaveURL(/history=3m/)
  await expect(page.getByRole('button', { name: 'Hebdo', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('re-clicking the active tab keeps the selected filters', async ({ page }) => {
  await gotoHydrated(page, '/?window=weekly&history=3m')
  await page.getByRole('link', { name: 'Abonnements', exact: true }).click()
  await expect(page).toHaveURL(/window=weekly/)
  await expect(page).toHaveURL(/history=3m/)
})

test('back and forward resynchronise quota window and history range', async ({ page }) => {
  await gotoHydrated(page, '/?window=monthly&history=1m')
  const weekly = page.getByRole('button', { name: 'Hebdo', exact: true })
  const monthly = page.getByRole('button', { name: 'Mensuel', exact: true })

  await weekly.click()
  await expect(weekly).toHaveAttribute('aria-pressed', 'true')
  await choosePeriod(page, '3 mois')
  await expect(periodTrigger(page)).toContainText('3 mois')

  await page.goBack()
  await expect(page).toHaveURL(/window=weekly/)
  await expect(page).toHaveURL(/history=1m/)
  await expect(weekly).toHaveAttribute('aria-pressed', 'true')
  await expect(periodTrigger(page)).toContainText('Mois en cours')
  await expect(periodTrigger(page)).not.toContainText('3 mois')

  await page.goForward()
  await expect(page).toHaveURL(/history=3m/)
  await expect(periodTrigger(page)).toContainText('3 mois')

  await monthly.click()
  await expect(monthly).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(weekly).toHaveAttribute('aria-pressed', 'true')
  await expect(monthly).toHaveAttribute('aria-pressed', 'false')
})

test('history merges exact duplicates and keeps readable current labels', async ({ page }) => {
  await gotoHydrated(page, '/?window=monthly&history=1m')
  // Totals by key by default: OpenCode main/r/a/n + Cursor default = 5 series.
  const chart = page.locator('[data-data-key^="quotas-monthly-1m-"]')
  await chart.scrollIntoViewIfNeeded()
  await expect(chart).toHaveAttribute('data-series-count', '5')
  const seriesMenu = page.getByRole('button', { name: /Séries/ })
  await seriesMenu.click()
  await page.getByRole('menuitem', { name: 'Tout afficher' }).click()
  await expect(chart).toHaveAttribute('data-series-count', '8')
  await seriesMenu.click()
  await page.getByRole('menuitem', { name: 'Totaux seuls' }).click()
  await expect(chart).toHaveAttribute('data-series-count', '5')
  // Mixed OpenCode 80/95 and Cursor 70/90 grids hide the misleading markers.
  await page.getByText('Voir les données sous forme de tableau').click()
  await expect(page.getByText(/Plusieurs grilles de repères coexistent/).first()).toBeVisible()
  await expect(page.getByText('Fin de période')).toHaveCount(0)
})
