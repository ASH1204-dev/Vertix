import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const screenshotDirectory = process.env.VERTIX_SCREENSHOT_DIR
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9CD1nUQAAAABJRU5ErkJggg=='

function tinyPdf() {
  const stream = '0 0 1 rg 20 20 50 50 re f'
  const nodes = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 5 0 R >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ]
  let text = '%PDF-1.4\n'
  const offsets = nodes.map((node, i) => {
    const offset = text.length
    text += String(i + 1) + ' 0 obj\n' + node + '\nendobj\n'
    return offset
  })
  return Buffer.from(text + 'xref\n0 6\n0000000000 65535 f \n' +
    offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + text.length + '\n%%EOF\n')
}

test('local image and PDF previews, filters, rejection, removal and workspace layout', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/workspace')
  await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible()
  if (screenshotDirectory) {
    await mkdir(screenshotDirectory, { recursive: true })
    await page.screenshot({ path: join(screenshotDirectory, 'vertix-library.png'), animations: 'disabled' })
  }
  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Documents', exact: true }).click()
  const picker = page.getByTestId('file-picker')
  await picker.setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') })
  const image = page.getByRole('img', { name: 'pixel.png' })
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)
  await expect.poll(() => image.evaluate(el => el.clientWidth)).toBeGreaterThan(300)
  await picker.setInputFiles({ name: 'example.pdf', mimeType: 'application/pdf', buffer: tinyPdf() })
  await expect(page.getByRole('button', { name: 'Next page' })).toBeEnabled()
  await page.getByRole('button', { name: 'Next page' }).click()
  const canvas = page.locator('canvas[aria-label="Preview of page 2"]')
  await expect(canvas).toBeVisible()
  await expect.poll(() => canvas.evaluate((node: HTMLCanvasElement) => {
    const pixelData = node.getContext('2d')?.getImageData(node.width * .2, node.height * .8, 1, 1).data
    return pixelData ? Array.from(pixelData) : []
  })).toEqual([0, 0, 255, 255])
  const stage = page.locator('.viewer-stage')
  const overflow = () => stage.evaluate(el => el.scrollWidth - el.clientWidth)
  expect(await overflow()).toBe(0)
  await page.getByRole('button', { name: 'Fit to width' }).click()
  await expect.poll(() => canvas.evaluate(el => el.clientWidth)).toBeGreaterThan(570)
  await expect.poll(overflow).toBe(0)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(overflow).toBeGreaterThan(50)
  await page.getByRole('button', { name: 'Fit to page' }).click()
  await expect.poll(overflow).toBe(0)
  await page.getByRole('button', { name: 'Expand preview' }).click()
  await expect(page.locator('.viewer:modal')).toBeVisible()
  await expect(canvas).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Expand preview' })).toBeFocused()
  await expect(canvas).toBeVisible()
  await picker.setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid') })
  await expect(page.getByRole('alert')).toContainText('Choose a valid PDF')
  await page.getByLabel('Filter documents').selectOption('local')
  await page.getByLabel('Search documents').fill('pixel')
  await expect(page.getByRole('button', { name: /invoice-1042/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove pixel.png' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /hold to remove document/i }).press('Enter')
  await expect(page.getByText('No documents match this view.')).toBeVisible()
  expect(errors).toEqual([])
})

test('pipeline failure and completion, invoice corrections, JSON export, settings, auth, and charts', async ({ page }) => {
  await page.goto('/workspace/pipeline')
  await page.getByLabel('Simulate an OCR failure').check()
  await page.getByRole('button', { name: 'Run simulation' }).click()
  await expect(page.getByRole('alert')).toContainText('Simulated OCR failure')
  await page.getByLabel('Simulate an OCR failure').uncheck()
  await page.getByRole('button', { name: 'Run simulation' }).click()
  await expect(page.getByText('Prepared result in browser memory.')).toBeVisible({ timeout: 6500 })
  await page.getByRole('link', { name: 'Human Review' }).click()
  await page.getByLabel('Document', { exact: true }).selectOption('sample-1088')
  await expect(page.getByText('Tax is missing.')).toBeVisible()
  await page.getByLabel(/^Tax/).fill('36.80')
  await expect(page.getByText('Subtotal plus tax should equal $496.80.')).toBeVisible()
  await page.getByLabel(/^Total/).fill('496.80')
  await page.getByLabel('Review notes').fill('Reconciled against the invoice.')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(page.getByText('Reconciled against the invoice.', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Extracted details', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  expect((await download).suggestedFilename()).toBe('invoice-1088.json')
  await page.keyboard.press('Control+k')
  await page.getByRole('searchbox', { name: 'Search workspace pages' }).fill('evaluation')
  await page.getByRole('dialog').getByRole('link', { name: 'Evaluation' }).click()
  await expect(page.getByRole('heading', { name: 'Field-level accuracy, precision and recall' })).toBeVisible()
  await expect(page.getByRole('cell', { name: '98%' }).first()).toBeVisible()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Motion intensity').selectOption('reduced')
  await page.getByLabel('Display density').selectOption('compact')
  await page.reload()
  await expect(page.getByLabel('Motion intensity')).toHaveValue('reduced')
  await expect(page.getByLabel('Display density')).toHaveValue('compact')
  await page.getByRole('link', { name: 'View sign-in' }).click()
  await page.getByLabel('Email').fill('invalid email')
  await page.getByLabel('Password', { exact: true }).fill('sample-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  expect(await page.getByLabel('Email').evaluate((input: HTMLInputElement) => input.validity.typeMismatch)).toBe(true)
  await page.getByLabel('Email').fill('demo@example.com')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('status')).toContainText('Authentication is unavailable')
})

test('mobile navigation and document layout fit the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/workspace')
  await page.getByRole('button', { name: 'Toggle workspace navigation' }).click()
  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Documents' }).click()
  await expect(page.getByRole('heading', { name: 'Document library' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Workspace navigation' })).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('playground error, synthetic response and clear', async ({ page }) => {
  await page.goto('/workspace/playground')
  await page.getByRole('button', { name: 'Generate sample' }).click()
  await expect(page.getByRole('status')).toContainText('Enter a prompt')
  await page.getByRole('textbox', { name: 'Prompt' }).fill('Extract sample invoice fields.')
  await page.getByRole('button', { name: 'Generate sample' }).click()
  await expect(page.getByText(/synthetic_demo/)).toBeVisible()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(page.getByText(/synthetic_demo/)).toHaveCount(0)
})

test('preview reflows at laptop, tablet and phone widths without page or sidebar overflow', async ({ page }) => {
  await page.goto('/workspace/extraction')
  await page.getByRole('button', { name: 'Advanced tools' }).click()
  for (const width of [1440, 1280, 1100, 1061, 1060, 920, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    const viewer = page.locator('.viewer')
    await expect(viewer).toBeVisible()
    await expect.poll(() => page.evaluate(() =>
      [...document.querySelectorAll('html, .workspace-sidebar, .workspace-sidebar nav, .viewer-stage, .viewer-tools, .workspace-content, .workspace-columns, .panel')]
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className)
    )).toEqual([])
    await viewer.evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)) })
    const [left, right] = await page.locator('.viewer, .workspace-columns > .panel').evaluateAll(els =>
      els.map(el => {
        const { width, height, y } = el.getBoundingClientRect()
        return { width, height, y }
      }))
    const available = await page.locator('.workspace-columns').first().evaluate(el => el.clientWidth)
    if (width > 1060 && available >= 920) expect(left.width / (left.width + right.width)).toBeCloseTo(.6, 2)
    else expect(right.y).toBeGreaterThanOrEqual(left.y + left.height)
    if (screenshotDirectory && [1440, 768, 390].includes(width)) {
      await page.screenshot({ path: join(screenshotDirectory, 'viewer-' + width + '.png'), fullPage: true, animations: 'disabled' })
    }
  }
})

test('row lift and compression leave neighbouring rows stationary and at full brightness', async ({ page }) => {
  await page.goto('/workspace/documents')
  const rows = page.locator('.document-list li')
  const row = rows.first()
  const neighbour = rows.nth(1)
  await expect(row).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('.workspace-stack')).toHaveCSS('opacity', '1')
  const before = await neighbour.boundingBox()
  await row.hover()
  await expect(row).toHaveAttribute('data-elevation', 'raised')
  await expect.poll(() => row.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m42)).toBeLessThan(-2)
  await expect(neighbour).toHaveCSS('filter', 'none')
  expect(await neighbour.boundingBox()).toEqual(before)
  await page.mouse.down()
  await expect(row).toHaveAttribute('data-elevation', 'pressed')
  await page.mouse.up()
  await page.mouse.move(2, 5)
  await expect(row).toHaveCSS('transform', 'none')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await row.hover()
  await expect(row).toHaveCSS('transform', 'none')
  await expect(neighbour).toHaveCSS('filter', 'none')
})

test('wide and tall images fit the available page without distortion or scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/workspace/documents')
  for (const [w, h] of [[600, 1400], [1250, 440]]) {
    const png = await page.evaluate(([width, height]) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      return canvas.toDataURL().split(',')[1]
    }, [w, h])
    const name = 'test-'.repeat(28) + w + '.png'
    await page.getByTestId('file-picker').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    const image = page.getByRole('img', { name })
    await expect(image).toBeVisible()
    for (const width of [320, 768, 1160, 1440]) {
      await page.setViewportSize({ width, height: 820 })
      await expect.poll(() => image.evaluate(element => {
        const { width, height } = element.getBoundingClientRect()
        return width / height
      })).toBeCloseTo(w / h, 2)
      await expect.poll(() => page.locator('.viewer-stage').evaluate(el => [
        el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight,
        document.documentElement.scrollWidth - window.innerWidth,
      ])).toEqual([0, 0, 0])
    }
  }
})

test('evidence and field copy follow the edited value and preserve the original', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/workspace/extraction')
  const vendor = page.getByLabel('Vendor', { exact:true })
  await vendor.fill('Revised vendor')
  await expect(page.locator('.sample-sheet .marked')).toHaveText('Northline Materials')
  await page.getByRole('button', { name:'Copy Vendor' }).click()
  await expect(page.getByText('Vendor copied.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Revised vendor')
  await page.getByRole('link', { name:'Review fields' }).click()
  await page.getByLabel('Document', { exact:true }).selectOption('sample-1088')
  await page.getByRole('link', { name:'Tax is missing.' }).click()
  await expect(page.locator('#review-tax')).toBeFocused()
  await expect(page.getByRole('button', { name:'Accept', exact:true })).toBeDisabled()
  await page.getByRole('button', { name:'Reject', exact:true }).click()
  await expect(page.getByText('Review saved: rejected.')).toBeVisible()
})

test('personal library separates samples, searches previews and reopens the chosen source',async({page})=>{
  await page.goto('/workspace')
  await expect(page.locator('.shelf-empty')).toBeVisible()
  await expect(page.locator('.shelf-item')).toHaveCount(0)
  await page.getByRole('link',{name:'All files'}).click()
  await page.getByTestId('file-picker').setInputFiles({name:'Study notes.pdf',mimeType:'application/pdf',buffer:tinyPdf()})
  await expect(page.locator('.viewer')).toBeVisible()
  await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('link',{name:'Workspace',exact:true}).click()
  await expect(page.locator('.shelf-item')).toHaveCount(1)
  await page.getByLabel('Find recent documents').fill('missing')
  await expect(page.locator('.shelf-item')).toHaveCount(0)
  await page.getByRole('button',{name:'Clear filters'}).click()
  await page.getByLabel('Document status').selectOption({index:1})
  await page.locator('.shelf-item').click()
  await expect(page.locator('.viewer')).toContainText('Study notes.pdf')
  await page.getByRole('link',{name:'Document Extraction',exact:true}).click()
  const statement = page.getByRole('button',{name:'Statement',exact:true})
  await statement.click()
  await expect(statement).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.proof-label')).toHaveText('Synthetic statement')
  await expect(page.getByRole('textbox',{name:'Opening balance'})).toHaveValue('$1,250.00')
  await expect(page).toHaveURL(/workspace\/new$/)
})
