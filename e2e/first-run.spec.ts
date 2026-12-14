import { expect, test } from '@playwright/test'
import { logSession, setup } from './helpers'

test('first run: setup, log 45 minutes, streak, persists after reload', async ({ page }) => {
  await setup(page)
  await expect(page).toHaveURL(/\/$/)
  await logSession(page, 45)
  await expect(page.getByText(/^45 of \d+ min logged/)).toBeVisible()
  await expect(page.getByText(/min more keeps your streak|Streak safe today/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/^45 of \d+ min logged/)).toBeVisible()
})

test('no console errors during the first-run flow', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await setup(page)
  await logSession(page, 45)
  await expect(page.getByText(/^45 of \d+ min logged/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/days? to CAT/)).toBeVisible()
  expect(errors).toEqual([])
})
