import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const api = (process.env.VERTIX_LIVE_CHECK_URL || 'http://127.0.0.1:8001') + '/api/v1'

async function blankReport(page: Page) {
  await page.goto('/workspace/transform?type=report')
  await page.getByRole('button', { name:'Start with blank fields' }).click()
  await expect(page.getByRole('textbox', { name:'Report title', exact:true })).toBeVisible()
  const id = new URL(page.url()).searchParams.get('draft')
  expect(id).toBeTruthy()
  return id!
}

const savedIndicator = (page: Page) => page.getByRole('status').filter({hasText:/^Saved$/})
const captures = process.env.VERTIX_SCREENSHOT_DIR
test.use({ actionTimeout:10_000 })

test('Phase 6 autosaves rapid edits and restores custom data after refresh', async ({ page, request }) => {
  const id = await blankReport(page)
  try {
    const endpoint = api + '/drafts/' + id
    const title = page.getByRole('textbox', {name:'Report title',exact:true})
    await title.fill('Persistence record A')
    await title.fill('Persistence record B')
    await title.fill('Persistence browser check')
    await page.getByRole('textbox', {name:'Findings',exact:true}).fill('Saved data from a browser workflow.')
    await page.getByLabel('New field name', {exact:true}).fill('Office code')
    await page.getByRole('button', {name:'Add field',exact:true}).click()
    await page.getByRole('textbox', {name:'Office code',exact:true}).fill('HQ-32')
    await page.getByText('Manage columns',{exact:true}).click()
    await page.getByLabel('New column name').fill('Inventory code')
    await page.getByRole('button',{name:'Add column',exact:true}).click()
    await page.getByRole('button',{name:'Move Inventory code column earlier',exact:true}).click()
    await page.getByRole('button',{name:'Add row',exact:true}).click()
    await page.getByRole('textbox',{name:'Measure row 1',exact:true}).fill('Synthetic orders')
    await page.getByRole('textbox',{name:'Inventory code row 1',exact:true}).fill('ITEM-42')
    await expect(savedIndicator(page)).toBeVisible()
    const record = await (await request.get(endpoint)).json()
    expect(record.draft.fields[0].value).toBe('Persistence browser check')
    expect(record.draft.tables[0].columns.map((col: {label:string}) => col.label)).toEqual(['Measure','Value','Inventory code','Unit'])
    await page.reload()
    await expect(title).toHaveValue('Persistence browser check')
    await expect(page.getByRole('textbox',{name:'Office code',exact:true})).toHaveValue('HQ-32')
    await expect(page.getByRole('textbox',{name:'Measure row 1',exact:true})).toHaveValue('Synthetic orders')
    await expect(page.getByRole('textbox',{name:'Inventory code row 1',exact:true})).toHaveValue('ITEM-42')
    await expect(page.locator('canvas[aria-label="Preview of page 1"]')).toBeVisible()
    if (captures) {
      await page.evaluate(() => window.scrollTo(0,0))
      await page.screenshot({path:join(captures,'phase-six-editor.png')})
    }
    await page.getByLabel('Export format').selectOption('json')
    const download = page.waitForEvent('download')
    await page.getByRole('button',{name:'Download document',exact:true}).click()
    const data = JSON.parse(await readFile(await (await download).path(),'utf8'))
    expect(data.tables[0].rows[0]).toMatchObject({ metric:{value:'Synthetic orders',origin:'manual'} })
    await expect(page.getByText('Exported',{exact:true})).toBeVisible()
    await title.fill('Revised after export')
    await expect(savedIndicator(page)).toBeVisible()
    await expect(page.getByText('Ready for export',{exact:true})).toBeVisible()
  } finally {
    const row = await request.get(api + '/drafts/' + id)
    if (row.ok()) await request.delete(api + '/drafts/' + id + '?revision=' + (await row.json()).revision)
  }
})

test('Phase 6 keeps failed edits in memory and retries after a lost save response', async ({ page, request }) => {
  const id = await blankReport(page)
  const endpoint = api + '/drafts/' + id
  try {
    await page.route(endpoint + '/save', async route => {
      const response = await route.fetch()
      expect(response.ok()).toBeTruthy()
      await route.abort()
    }, { times:1 })
    const title = page.getByRole('textbox',{name:'Report title',exact:true})
    await title.fill('Retained edit after connection loss')
    await expect(page.getByRole('status').filter({hasText:/^Save failed$/})).toBeVisible()
    await expect(title).toHaveValue('Retained edit after connection loss')
    await page.getByRole('button',{name:'Retry save',exact:true}).click()
    await expect(savedIndicator(page)).toBeVisible()
    expect((await (await request.get(endpoint)).json()).revision).toBe(2)
    await page.reload()
    await expect(title).toHaveValue('Retained edit after connection loss')
  } finally {
    const row = await request.get(endpoint)
    if (row.ok()) await request.delete(endpoint + '?revision=' + (await row.json()).revision)
  }
})

test('Phase 6 protects another tab’s edits and opens the latest saved version', async ({ page, request, context }) => {
  const id = await blankReport(page)
  const endpoint = api + '/drafts/' + id
  const other = await context.newPage()
  try {
    await other.goto('/workspace/transform?draft=' + id)
    const otherTitle = other.getByRole('textbox',{name:'Report title',exact:true})
    await expect(otherTitle).toHaveValue('')
    await page.getByRole('textbox',{name:'Report title',exact:true}).fill('First browser tab')
    await expect(savedIndicator(page)).toBeVisible()
    await otherTitle.fill('A stale edit')
    await expect(other.getByRole('status').filter({hasText:/^Save failed$/})).toBeVisible()
    expect((await (await request.get(endpoint)).json()).draft.fields[0].value).toBe('First browser tab')
    other.once('dialog',dialog => dialog.accept())
    await other.getByRole('button',{name:'Open saved version',exact:true}).click()
    await expect(otherTitle).toHaveValue('First browser tab')
    await expect(savedIndicator(other)).toBeVisible()
  } finally {
    await other.close()
    const row = await request.get(endpoint)
    if (row.ok()) await request.delete(endpoint + '?revision=' + (await row.json()).revision)
  }
})

test('Phase 6 history supports search, filtering, renaming, duplication and confirmed deletion', async ({ page, request }) => {
  const apiDraft = await request.post(api + '/drafts',{data:{target:'invoice'}})
  expect(apiDraft.status()).toBe(201)
  const id = (await apiDraft.json()).id
  const docName = 'Phase Six library check'
  let duplicateId: string | undefined
  try {
    await page.goto('/workspace/history')
    const main = page.getByRole('main')
    await main.getByRole('combobox',{name:'Document type',exact:true}).selectOption('invoice')
    await main.getByRole('searchbox',{name:'Search documents',exact:true}).fill('Untitled invoice')
    const untitled = main.getByRole('article').filter({hasText:'Untitled invoice'}).first()
    await untitled.getByRole('button',{name:'Rename',exact:true}).click()
    const rename = page.getByRole('dialog',{name:'Rename document'})
    await rename.getByRole('textbox',{name:'Document name'}).fill(docName)
    await rename.getByRole('button',{name:'Rename document',exact:true}).click()
    await expect(rename).toBeHidden()
    await main.getByRole('searchbox',{name:'Search documents',exact:true}).fill('Phase Six library')
    const initial = main.getByRole('article').filter({has:page.getByRole('heading',{name:docName,exact:true})})
    await expect(initial).toBeVisible()
    const duplication = page.waitForResponse(response => response.url().endsWith('/duplicate') && response.status() === 201)
    await initial.getByRole('button',{name:'Duplicate',exact:true}).click()
    await page.getByRole('dialog',{name:'Duplicate document'}).getByRole('button',{name:'Duplicate document',exact:true}).click()
    duplicateId = (await (await duplication).json()).id
    const copy = main.getByRole('article').filter({has:page.getByRole('heading',{name:docName + ' (copy)',exact:true})})
    await expect(copy).toBeVisible()
    await main.getByRole('combobox',{name:'Sort documents',exact:true}).selectOption('created')
    await expect(copy).toBeVisible()
    if (captures) await page.screenshot({path:join(captures,'phase-six-history.png')})
    for (const width of [1440,1024,390,320]) {
      await page.setViewportSize({width,height:844})
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
    if (captures) await page.screenshot({path:join(captures,'phase-six-history-mobile.png')})
    await main.getByRole('combobox',{name:'Document type',exact:true}).selectOption('report')
    await expect(main.getByText('No documents match your search.')).toBeVisible()
    await main.getByRole('combobox',{name:'Document type',exact:true}).selectOption('invoice')
    await expect(copy).toBeVisible()
    await copy.getByRole('link',{name:'Open ' + docName + ' (copy)',exact:true}).click()
    await expect(page.getByRole('heading',{name:docName + ' (copy)',exact:true})).toBeVisible()
    await page.getByRole('link',{name:'Document history',exact:true}).last().click()
    await main.getByRole('searchbox',{name:'Search documents',exact:true}).fill('Phase Six library')
    await copy.getByRole('button',{name:'Delete',exact:true}).click()
    const deletion = page.getByRole('dialog',{name:'Delete document',exact:true})
    await expect(deletion.getByText(/Delete “Phase Six library check \(copy\)”/)).toBeVisible()
    await deletion.getByRole('button',{name:/hold to delete document/i}).press('Enter')
    await expect(copy).toHaveCount(0)
    expect((await request.get(api + '/drafts/' + duplicateId)).status()).toBe(404)
    await expect(initial).toBeVisible()
  } finally {
    for (const item of [id,duplicateId]) if (item) {
      const row = await request.get(api + '/drafts/' + item)
      if (row.ok()) await request.delete(api + '/drafts/' + item + '?revision=' + (await row.json()).revision)
    }
  }
})
