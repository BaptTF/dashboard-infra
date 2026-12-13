import type { Page } from '@playwright/test'

export async function gotoHydrated(page: Page, path: string) {
  await page.goto(path)
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true')
}

export const periodTrigger = (page: Page) =>
  page.getByRole('button', { name: /^Choisir la période/ })

export async function choosePeriod(page: Page, name: string) {
  await periodTrigger(page).click()
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
}
