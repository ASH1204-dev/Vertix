import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('sample review connects evidence and edits without changing experience or contacting a service',async ({ page }) => {
  const calls:string[] = []
  page.on('request',request => { if (/\/api\/v1\/|supabase\.co/.test(request.url())) calls.push(request.url()) })
  await page.goto('/workspace/new')
  const heading = page.getByRole('heading',{name:'Make sense of any document.'})
  await expect(heading).toBeVisible()
  const theme = await page.locator('html').getAttribute('data-experience')
  const choose = (name:string) => page.getByRole('button',{name,exact:true})
  await choose('Contract').press('Enter')
  const scope = page.getByRole('textbox',{name:'Scope'})
  await scope.focus()
  await expect(page.locator('[data-evidence=scope]')).toHaveClass(/marked/)
  await page.locator('[data-evidence=deadline]').click()
  await expect(page.getByRole('textbox',{name:'Deadline'})).toBeFocused()
  await scope.fill('New press kit')
  for(const name of ['Statement','Receipt','Report','Invoice']) {
    await choose(name).click()
    await expect(page.locator('.proof-label')).toContainText('Synthetic '+name.toLowerCase())
  }
  const total = page.getByLabel('Total',{exact:true})
  await total.fill('0')
  await expect(total).toHaveAttribute('aria-invalid','true')
  await expect(choose('Export JSON')).toBeDisabled()
  await choose('Reset edits').click()
  await expect(choose('Export JSON')).toBeEnabled()
  await choose('Contract').click()
  await expect(scope).toHaveValue('New press kit')
  const download = page.waitForEvent('download')
  await choose('Export JSON').click()
  const file = JSON.parse(await readFile(await (await download).path(),'utf8'))
  expect(file.fields.scope).toBe('New press kit')
  expect(file.source).toBe('synthetic_demo')
  await expect(page.locator('html')).toHaveAttribute('data-experience',theme!)
  await choose('All sources').click()
  await expect(choose('Contract')).toBeFocused()
  expect(calls).toEqual([])
})

test('small touch screens can review all examples with reduced motion',async ({ browser }) => {
  const page = await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'})
  await page.goto('/workspace/new')
  for (const name of ['Report','Statement','Invoice','Receipt','Contract']) {
    await page.getByRole('button',{name,exact:true}).tap()
    await expect(page.locator('.proof-label')).toHaveText('Synthetic '+name.toLowerCase())
    await expect(page.getByRole('region',{name:'Document preview'})).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  }
  await page.close()
})
