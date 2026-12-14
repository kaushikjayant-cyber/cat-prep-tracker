import { expect, test } from '@playwright/test'
import { logSession, setup } from './helpers'

test('A37: works offline and data persists across offline reloads', async ({ page, context }) => {
  await setup(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText(/days? to CAT/)).toBeVisible()

  await logSession(page, 45)
  await expect(page.getByText(/^45 of \d+ min logged/)).toBeVisible()

  await page.getByRole('link', { name: 'Syllabus' }).click()
  const select = page.getByRole('combobox', { name: /^Stage for / }).first()
  await expect(select).toBeVisible()
  const label = await select.getAttribute('aria-label')
  await select.selectOption({ label: 'Learned' })
  await expect(page.getByRole('combobox', { name: label! })).toHaveValue('1')

  await page.reload()
  await expect(page.getByRole('combobox', { name: label! })).toHaveValue('1')
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.getByText(/^45 of \d+ min logged/)).toBeVisible()
})
