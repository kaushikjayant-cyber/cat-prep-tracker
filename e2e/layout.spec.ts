import { expect, test } from '@playwright/test'
import { noHorizontalScroll, setup } from './helpers'

const ROUTES = [
  '/',
  '/plan',
  '/syllabus',
  '/scoreboard',
  '/more',
  '/mocks',
  '/deadlines',
  '/settings',
  '/leaderboard',
]

test('A38: no horizontal scroll, nav and FAB visible on every route', async ({ page }) => {
  await setup(page)
  for (const route of ROUTES) {
    await test.step(route, async () => {
      await page.goto(route)
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
      await expect(
        page.getByRole('button', { name: /^Log a (study )?session$/ }).first(),
      ).toBeVisible()
      await expect(page.getByRole('heading').first()).toBeVisible()
      expect(await noHorizontalScroll(page), `horizontal scroll on ${route}`).toBe(true)
    })
  }
})
