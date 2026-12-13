import { expect, test } from '@playwright/test'
import { formatBillingMonth } from '../src/lib/billing'
import { monthStart, parisDay } from '../src/lib/dates'
import { gotoHydrated } from './utils'

test('monthly statements, chart, navigation and filters share one selection', async ({ page }) => {
  await gotoHydrated(page, '/facturation')
  const today = parisDay(new Date())
  const month = today.slice(0, 7)
  const previous = monthStart(today, -1).slice(0, 7)
  const period = page.getByRole('combobox', { name: 'Période de facturation' })
  const summary = page.getByRole('region', { name: 'Montants facturés' })
  const invoices = page.getByRole('table', { name: 'Factures du relevé' })
  await expect(period).toHaveValue(month)
  await expect(summary).toContainText('12,20')
  await expect(summary).toContainText('10,00')
  await expect(invoices.locator('tbody tr')).toHaveCount(3)
  await expect(invoices).not.toContainText('Hetzner')
  await expect(page.getByRole('button', { name: 'Mois suivant' })).toBeDisabled()

  const bar = page.getByRole('button', {
    name: new RegExp(`${formatBillingMonth(previous)}.*7,00`, 'i'),
  })
  await bar.click()
  await expect(bar).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(new RegExp(`period=${previous}`))
  await expect(period).toHaveValue(previous)
  await expect(invoices.locator('tbody tr')).toHaveCount(1)
  await expect(summary).toContainText('7,00')
  await expect(summary).toContainText('Stable')
  await page.getByRole('button', { name: 'Mois précédent' }).click()
  await expect(period).toHaveValue(monthStart(today, -2).slice(0, 7))
  await page.getByRole('button', { name: 'Mois suivant' }).click()
  await expect(period).toHaveValue(previous)
  await page.getByRole('button', { name: 'Année', exact: true }).click()
  await expect(period).toHaveValue(previous.slice(0, 4))
  await expect(page.getByRole('button', { name: 'Année', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Tout', exact: true }).click()
  await expect(summary).toContainText('26,20')
  const group = page.locator('summary').filter({ hasText: formatBillingMonth(month) })
  await expect(group).toContainText('12,20')
  await expect(group).toContainText('10,00')
  await group.click()
  await expect(
    page
      .getByRole('table', { name: `Factures · ${formatBillingMonth(month)}` })
      .locator('tbody tr'),
  ).toHaveCount(3)
  await page.getByRole('button', { name: 'Liste complète' }).click()
  await expect(invoices.locator('tbody tr')).toHaveCount(5)
  const provider = page.getByRole('combobox', { name: 'Filtrer les factures par fournisseur' })
  await provider.selectOption('cloudflare')
  await expect(invoices).not.toContainText('Contabo')
  await expect(invoices).toContainText('DNS')
  await expect(summary).toContainText('4,20')
  await expect(summary).not.toContainText('26,20')
  await page.getByRole('combobox', { name: 'Date de classement' }).selectOption('start')
  await expect(page).toHaveURL(/basis=start/)
  await page.getByRole('link', { name: 'Facturation', exact: true }).click()
  await expect(page).toHaveURL(/provider=cloudflare/)
  await page.reload()
  await page.waitForSelector('html[data-hydrated="true"]')
  await expect(provider).toHaveValue('cloudflare')
  await expect(invoices.locator('tbody tr')).toHaveCount(1)
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exporter en CSV' }).click(),
  ])
  const text = await (await file.createReadStream()).toArray()
  const csv = Buffer.concat(text).toString()
  expect(csv).toContain('Cloudflare')
  expect(csv).toContain('4,20')
  expect(csv).not.toContain('Contabo')
  await page.getByRole('button', { name: 'Réinitialiser les filtres' }).click()
  await expect(provider).toHaveValue('')
  await expect(summary).toContainText('26,20')
  await page.goBack()
  await expect(provider).toHaveValue('cloudflare')
  await page.goForward()
  await expect(provider).toHaveValue('')
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
})

test('rates stay outside statements, including when a selection is empty', async ({ page }) => {
  await gotoHydrated(page, '/facturation?period=all&provider=opencode&account=b')
  const invoices = page.getByRole('table', { name: 'Factures du relevé' })
  await expect(invoices.locator('tbody tr')).toHaveCount(1)
  await expect(invoices).toContainText('OpenCode')
  const type = page.getByRole('combobox', { name: 'Type de facture' })
  await type.selectOption('one-time')
  await expect(page.getByText('Aucune facture pour cette sélection')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Exporter en CSV' })).toBeDisabled()
  await type.selectOption('monthly')
  await expect(invoices).toContainText('10,00')

  await page.getByRole('button', { name: 'Tarifs en cours' }).click()
  await expect(page).toHaveURL(/view=rates/)
  await expect(invoices).toHaveCount(0)
  await expect(page.getByText('20,50 €', { exact: true })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Prix mensuels en cours' })).toContainText('Hetzner')
  await expect(page.getByRole('table', { name: 'Prix mensuels en cours' })).toContainText(
    'Estimation',
  )
  const yearly = page.getByRole('table', { name: 'Prix annuel en cours' })
  await expect(yearly).toContainText('Cloudflare')
  await expect(yearly).toContainText('DNS')
  await expect(yearly).not.toContainText('Contabo')
  await page.getByRole('button', { name: 'Relevés', exact: true }).click()
  await expect(type).toHaveValue('monthly')
  await expect(invoices).toContainText('OpenCode')
  await expect(invoices).not.toContainText('Hetzner')
  await expect(invoices).not.toContainText('Contabo')
})
