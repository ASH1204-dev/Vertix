import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const api = (process.env.VERTIX_LIVE_CHECK_URL || 'http://127.0.0.1:8001') + '/api/v1'
const invoiceNotes = [
  'Workshop order notes', 'Seller: Studio Pencil', 'Customer: Sample Library', 'Invoice number: PHASE5-27',
  'Date: 2026-12-16', 'Currency: EUR', 'Tape roll x2 @ 3.50', 'Poster print x4 @ 1.25', 'Discount: 0', 'Tax: 0',
].join('\n')

test('Phase 5 converts unstructured notes, edits live calculations and downloads every format', async ({ page, request }) => {
  const created: string[] = []
  page.on('response', async response => {
    if (response.status() === 201 && response.url() === api + '/documents' && response.request().method() === 'POST') {
      created.push((await response.json()).id)
    }
  })
  try {
    await page.goto('/workspace/transform')
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name:'Upload document' }).click()
    await (await chooser).setFiles({ name:'phase-five-workshop.txt', mimeType:'text/plain', buffer:Buffer.from(invoiceNotes + '\nSynthetic browser run ' + crypto.randomUUID()) })
    await expect(page.getByRole('combobox', {name:'Source document'})).not.toHaveValue('')
    await expect(page.getByRole('region', {name:'Document page'})).toContainText('Tape roll')
    await page.getByRole('button', {name:'Generate draft',exact:true}).click()
    await expect(page.getByRole('progressbar', {name:'Transformation progress'})).toBeVisible()
    await page.getByRole('button',{name:'Switch to Bauhaus Studio'}).click()
    await expect(page.locator('html')).toHaveAttribute('data-experience','bauhaus')
    await expect(page.getByRole('region', {name:'Document page'})).toContainText('Tape roll')
    await expect(page.getByRole('textbox', {name:'Invoice number',exact:true})).toHaveValue('PHASE5-27', {timeout:120_000})
    await page.getByRole('textbox', {name:'Invoice number',exact:true}).fill('REVIEWED-27')
    await expect(page.getByRole('textbox', {name:'Seller address',exact:true})).toHaveValue('')
    await expect(page.locator('output[aria-label="Total due"]')).toHaveText('12.00')
    await page.getByRole('textbox', {name:'Quantity row 1',exact:true}).fill('3')
    await expect(page.locator('output[aria-label="Total due"]')).toHaveText('15.50')
    await page.getByText('Manage columns', {exact:true}).click()
    await page.getByLabel('New column name').fill('Product ID')
    await page.getByRole('button', {name:'Add column',exact:true}).click()
    await page.getByRole('textbox', {name:'Product ID row 1',exact:true}).fill('TAPE-42')
    await page.getByLabel('Column name', {exact:true}).fill('Inventory code')
    await expect(page.getByRole('textbox', {name:'Inventory code row 1',exact:true})).toHaveValue('TAPE-42')
    await page.getByLabel('New field name').fill('Delivery note')
    await page.getByRole('button', {name:'Add field',exact:true}).click()
    await page.getByLabel('Delivery note', {exact:true}).fill('Leave at the reading room')
    await page.getByRole('button', {name:'Extracted information',exact:true}).click()
    await expect(page.getByText('Invoice number · PHASE5-27', {exact:true})).toBeVisible()
    await page.getByRole('button', {name:'Original source',exact:true}).click()
    await expect(page.getByRole('region', {name:'Document page'})).toContainText('Tape roll x2')
    await page.getByRole('button', {name:'Generated preview',exact:true}).click()
    await expect(page.getByRole('status').filter({hasText:/^Saved$/})).toBeVisible()
    await page.reload()
    await expect(page.locator('canvas[aria-label="Preview of page 1"]')).toBeVisible()
    await expect(page.getByRole('textbox', {name:'Invoice number',exact:true})).toHaveValue('REVIEWED-27')
    await expect(page.getByRole('textbox', {name:'Inventory code row 1',exact:true})).toHaveValue('TAPE-42')
    await expect(page.getByRole('textbox', {name:'Quantity row 1',exact:true})).toHaveValue('3')
    await page.getByRole('button', {name:'Add row',exact:true}).click()
    await expect(page.locator('output[aria-label="Total due"]')).toHaveText('Incomplete')
    await page.getByRole('button', {name:'Delete row 3',exact:true}).click()
    await expect(page.locator('output[aria-label="Total due"]')).toHaveText('15.50')
    for (const [format, signature] of [['pdf','25504446'],['docx','504b0304'],['png','89504e47'],['jpeg','ffd8ff']]) {
      await page.getByLabel('Export format').selectOption(format)
      const file = page.waitForEvent('download')
      await page.getByRole('button', {name:'Download document',exact:true}).click()
      const bytes = await readFile(await (await file).path())
      expect(bytes.toString('hex').startsWith(signature)).toBe(true)
    }
    for (const [format, content] of [['json','"value": "15.50"'],['csv','TAPE-42'],['txt','Leave at the reading room']]) {
      await page.getByLabel('Export format').selectOption(format)
      const file = page.waitForEvent('download')
      await page.getByRole('button', {name:'Download document',exact:true}).click()
      expect(await readFile(await (await file).path(),'utf8')).toContain(content)
    }
    for (const width of [1536,1024,390,320]) {
      await page.setViewportSize({width,height:844})
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
    }
    const captures = process.env.VERTIX_SCREENSHOT_DIR
    if (captures) {
      await page.setViewportSize({width:1536,height:864})
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({path:join(captures,'phase-five-workspace.png')})
    }
  } finally {
    const draftId = new URL(page.url()).searchParams.get('draft')
    if (draftId) {
      const saved = await request.get(api + '/drafts/' + draftId).catch(() => undefined)
      if (saved?.ok()) {
        const { revision } = await saved.json()
        await request.delete(api + '/drafts/' + draftId + '?revision=' + revision).catch(() => undefined)
      }
    }
    for (const id of created) await request.delete(api + '/documents/' + id).catch(() => undefined)
  }
})

test('Phase 5 keeps an unrelated source grounded and exports an unsigned contract draft', async ({ page, request }) => {
  const created: string[] = []
  page.on('response', async response => {
    if (response.status() === 201 && response.url() === api + '/documents/text') created.push((await response.json()).id)
  })
  try {
    await page.goto('/workspace/transform')
    await page.getByRole('button',{name:'Paste text'}).click()
    await page.getByRole('textbox',{name:'Text to organize'}).fill('Phase five test note. Three oak boxes on shelf B. The room has teal curtains.')
    await page.getByRole('button',{name:'Continue'}).click()
    await expect(page.getByRole('combobox',{name:'Source document'})).not.toHaveValue('')
    await page.getByRole('combobox',{name:'Output type'}).selectOption('contract')
    await page.getByRole('button',{name:'Generate draft',exact:true}).click()
    await expect(page.getByRole('textbox',{name:'First party',exact:true})).toHaveValue('',{timeout:120_000})
    await expect(page.getByRole('textbox',{name:'Obligations',exact:true})).toHaveValue('')
    await page.getByRole('textbox',{name:'First party',exact:true}).fill('Cedar Archive')
    await page.getByRole('textbox',{name:'Scope',exact:true}).fill('Review paper records.')
    await page.getByLabel('Export format').selectOption('txt')
    const file = page.waitForEvent('download')
    await page.getByRole('button',{name:'Download document',exact:true}).click()
    const content = await readFile(await (await file).path(),'utf8')
    expect(content).toContain('DRAFT AGREEMENT')
    expect(content).toContain('Cedar Archive')
    expect(content).toContain('________________')
    expect(content).not.toContain('null')
  } finally {
    for (const id of created) await request.delete(api + '/documents/' + id)
  }
})


test('Phase 5 opens the selected template from an archival tab', async ({ page }) => {
  await page.goto('/archive')
  await expect(page.getByRole('heading',{name:'Make sense of any document.'})).toBeVisible()
  await page.getByRole('tab',{name:'Report'}).click()
  await page.getByRole('link',{name:'Open report builder'}).click()
  await expect(page.getByRole('combobox',{name:'Output type'})).toHaveValue('report')
})
