import { expect, test } from '@playwright/test'
import { gotoHydrated } from './utils'

test('provider symbols follow the dashboard theme independently of the system', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await gotoHydrated(page, '/')
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') {
      await page.getByRole('button', { name: /Thème/ }).click()
      await page.getByRole('menuitemradio', { name: 'Sombre' }).click()
    }
    for (const name of ['OpenCode', 'Cursor', 'Devin']) {
      const heading = page.getByRole('heading', { level: 2, name: new RegExp(`^${name}`) })
      const mark = heading.locator('[aria-hidden="true"]')
      const url = new URL(`/providers/${name.toLowerCase()}-${theme}.svg`, page.url())
      await expect(mark).toBeVisible()
      await expect(mark).toHaveCSS('background-image', `url("${url}")`)
      await page.evaluate(async (src) => {
        const image = new Image()
        image.src = src
        await image.decode()
      }, url.href)
    }
  }
})

test('manual theme persists across reloads', async ({ page }) => {
  await gotoHydrated(page, '/?window=monthly&history=1m')
  await page.getByRole('button', { name: /Thème/ }).click()
  await page.getByRole('menuitemradio', { name: 'Sombre' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('button', { name: 'Thème : Sombre' })).toBeVisible()
})
