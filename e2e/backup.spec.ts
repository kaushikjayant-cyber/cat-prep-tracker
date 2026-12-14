import { expect, test } from '@playwright/test'
import { logSession, setup } from './helpers'

test('A34: export, wipe storage, restore, data matches', async ({ page }, testInfo) => {
  await setup(page)
  await logSession(page, 45)

  await page.goto('/settings')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export backup' }).click(),
  ])
  const file = testInfo.outputPath('backup.json')
  await download.saveAs(file)

  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        localStorage.clear()
        const req = indexedDB.deleteDatabase('cat-tracker')
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
        req.onblocked = () => resolve()
      }),
  )
  await page.goto('/')
  await page.reload()
  await expect(page).toHaveURL(/\/setup$/)
  await page.getByRole('button', { name: 'Create my plan' }).click()
  await expect(page.getByText(/days? to CAT/)).toBeVisible()
  await expect(page.getByText(/^0 of \d+ min logged/)).toBeVisible()

  await page.goto('/settings')
  await page.locator('input[type="file"]').setInputFiles(file)
  await expect(page.getByText(/This will replace all data on this device with/)).toContainText(
    '1 sessions',
  )
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('Backup restored')).toBeVisible()

  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.getByText(/^45 of \d+ min logged/)).toBeVisible()
})
