import { expect, type Page } from '@playwright/test'

export async function setup(page: Page) {
  await page.goto('/')
  await expect(page).toHaveURL(/\/setup$/)
  await page.getByRole('button', { name: 'Create my plan' }).click()
  await expect(page.getByText(/days? to CAT/)).toBeVisible()
}

export async function logSession(page: Page, minutes = 45) {
  await page
    .getByRole('button', { name: /^Log a (study )?session$/ })
    .first()
    .click()
  await page.getByRole('button', { name: `${minutes} minutes`, exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(new RegExp(`Logged ${minutes} min`))).toBeVisible()
}

export async function noHorizontalScroll(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  )
}
