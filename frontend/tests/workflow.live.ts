import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const api = (process.env.VERTIX_LIVE_CHECK_URL || 'http://127.0.0.1:8001') + '/api/v1'
const fixtures = process.env.VERTIX_FIXTURE_DIR ?? ''
const records = new Set<string>()
const digitalName = 'browser-integration-invoice.pdf'
const pngName = 'browser-integration-receipt.png'
const invoiceText = 'INVOICE\nVendor: Harbor Office Supply\nInvoice Number: TEXT-2718\nDate: 2026-12-10\nCurrency: USD\nSubtotal: 22.00\nTax: 2.20\nTotal: 24.20'

test.beforeEach(async ({ page, request }) => {
  expect(fixtures, 'Set VERTIX_FIXTURE_DIR to a directory containing generated fixtures.').toBeTruthy()
  expect((await request.get(api + '/status')).ok()).toBeTruthy()
  page.on('response', async response => {
    if (response.status() === 201 && response.url().startsWith(api + '/documents') && response.request().method() === 'POST') {
      const payload = await response.json()
      if (payload.id) records.add(payload.id)
    }
  })
})

test.afterEach(async ({ request }) => {
  for (const id of records) {
    const result = await request.delete(api + '/documents/' + id)
    if (result.ok() || result.status() === 404) records.delete(id)
  }
})

test('PDF intake runs Ollama, persists the source and exports reviewed values', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read','clipboard-write'])
  await page.goto('/archive')
  await expect(page.getByRole('heading',{name:'Make sense of any document.'})).toBeVisible()
  const fileChooser = page.waitForEvent('filechooser')
  await page.locator('.site-hero').getByRole('button', {name:'Upload document'}).click()
  const file = await fileChooser
  let processRequests = 0
  page.on('request', request => { if (request.url().startsWith(api) && request.url().endsWith('/process')) processRequests++ })
  await page.route(api + '/jobs/*', route => route.abort(), { times:1 })
  await file.setFiles({ name:digitalName, mimeType:'application/pdf', buffer:await readFile(join(fixtures,'invoice.pdf')) })
  await expect(page.getByRole('alert')).toContainText('local Vertix API could not be reached')
  await page.getByRole('button', {name:'Retry extraction',exact:true}).click()
  await expect(page.locator('.site-hero .transfer-track')).toBeVisible()
  await page.getByRole('button',{name:'Review document',exact:true}).click({timeout:130_000})
  await expect(page.locator('canvas[aria-label="Preview of page 1"]')).toBeVisible()
  await expect(page.getByRole('heading', {name:'Review your results'})).toBeVisible({ timeout:130_000 })
  await page.getByText('Full extraction report').click()
  await expect(page.getByText(/PDF text · qwen/)).toBeVisible()
  expect(processRequests).toBe(1)
  await expect(page.getByRole('button',{name:'Fields'})).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('textbox', {name:'Invoice ID'})).toHaveValue('INV-2048')
  await expect(page.getByRole('textbox', { name:'Total', exact:true })).toHaveValue('103.00')
  await page.getByRole('button', {name:'Copy Total', exact:true}).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('103.00')
  await page.getByRole('textbox', {name:'Vendor'}).fill('Harbor Office Review')
  const inlineJson = page.waitForEvent('download')
  await page.getByRole('button', {name:'Export JSON', exact:true}).click()
  expect(JSON.parse(await readFile(await (await inlineJson).path(), 'utf8')).fields.vendor).toBe('Harbor Office Review')
  await expect(page.getByRole('link', {name:'Review history'})).toBeVisible()
  const total = page.getByRole('textbox', {name:/^Total/})
  await total.fill('99.00')
  await expect(page.getByRole('button', {name:'Accept'})).toBeDisabled()
  await total.fill('103.00')
  await page.getByRole('textbox', {name:'Review notes'}).fill('Synthetic PDF reviewed')
  await page.getByRole('button', {name:'Accept'}).click()
  await expect(page.getByRole('status').filter({hasText:'Review saved'}).first()).toBeVisible()
  await page.getByRole('link', {name:'Review history'}).click()
  await expect(page.getByText('Synthetic PDF reviewed')).toBeVisible()
  await page.reload()
  await page.getByRole('combobox', {name:'Document'}).selectOption({ label:digitalName })
  await expect(page.getByText('Synthetic PDF reviewed')).toBeVisible()
  await page.getByRole('navigation', {name:'Workspace navigation'}).getByRole('link', {name:'Extracted details'}).click()
  await expect(page.locator('canvas[aria-label="Preview of page 1"]')).toBeVisible()
  await expect(page.getByRole('textbox', {name:'Vendor'})).toHaveValue('Harbor Office Review')
  const csv = page.waitForEvent('download')
  await page.getByRole('button', {name:'Export CSV'}).click()
  expect(await readFile(await (await csv).path(), 'utf8')).toContain('Harbor Office Review')
})

test('PNG uses OCR and stores one record for duplicate uploads', async ({ page }) => {
  await page.goto('/workspace/documents')
  const picker = page.getByTestId('file-picker')
  const file = { name:pngName, mimeType:'image/png', buffer:await readFile(join(fixtures,'receipt.png')) }
  await picker.setInputFiles(file)
  await expect(page.getByRole('img', {name:pngName})).toBeVisible()
  const duplicate = page.waitForResponse(response => response.url() === api + '/documents' && response.request().method() === 'POST')
  await picker.setInputFiles(file)
  expect((await duplicate).status()).toBe(200)
  await expect(page.getByRole('button', {name:new RegExp('^' + pngName)})).toHaveCount(1)
  await page.getByRole('link', {name:'Open document details'}).click()
  await page.getByRole('button', {name:'Extract information',exact:true}).click()
  await expect(page.getByRole('textbox', {name:'Total',exact:true})).toHaveValue('25.20', {timeout:130_000})
  await page.getByText('Full extraction report').click()
  await expect(page.getByText(/Receipt · Tesseract OCR · qwen/)).toBeVisible()
})

test('pasted text is stored and processed with the model', async ({page}) => {
  await page.goto('/workspace/new')
  await page.getByRole('button', {name:'Paste text'}).click()
  await page.getByRole('textbox', {name:'Text to organize'}).fill(invoiceText)
  await page.getByRole('button', {name:'Continue'}).click()
  await expect(page.getByRole('region', {name:'Document page'})).toContainText('TEXT-2718')
  await page.getByRole('button', {name:'Extract information',exact:true}).click()
  await expect(page.getByRole('heading', {name:'Review your results'})).toBeVisible({timeout:130_000})
  await page.getByText('Full extraction report').click()
  await expect(page.getByText(/Invoice · Pasted text · qwen/)).toBeVisible()
  await expect(page.getByRole('button',{name:'Fields'})).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('textbox', {name:'Total',exact:true})).toHaveValue('24.20')
})

test('invalid uploads and unavailable API are reported', async ({ page }) => {
  await page.goto('/workspace/documents')
  const picker = page.getByTestId('file-picker')
  await picker.setInputFiles({ name:'broken.pdf', mimeType:'application/pdf', buffer:Buffer.from('invalid content') })
  await expect(page.getByRole('alert')).toContainText(/PDF|unsupported/i)
  await page.route(api + '/documents', route => route.abort())
  await picker.setInputFiles({ name:digitalName, mimeType:'application/pdf', buffer:await readFile(join(fixtures,'invoice.pdf')) })
  await expect(page.getByRole('alert')).toContainText('local Vertix API could not be reached')
})
