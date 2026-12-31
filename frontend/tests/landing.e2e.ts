import { expect, test } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { startInBauhaus } from './savedTheme'

test.beforeEach(startInBauhaus)

const screenshotDirectory = process.env.VERTIX_SCREENSHOT_DIR
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9CD1nUQAAAABJRU5ErkJggg=='

async function capture(page: Page, name: string, fullPage = false) {
  if (!screenshotDirectory) return
  await mkdir(screenshotDirectory, { recursive:true })
  await page.screenshot({ path:join(screenshotDirectory, name + '.png'), fullPage })
}
const errors = new WeakMap<Page,string[]>()
test.beforeEach(({page}) => {
  const problems: string[] = []
  errors.set(page, problems)
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
})
test.afterEach(({page}) => { expect(errors.get(page)).toEqual([]) })

test('assembly completes, counterweights respond together and return to a stable rest', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto('/archive')
  const hero = page.getByRole('heading', { name:'Make sense of any document.' })
  await expect(hero).toBeVisible()
  await expect(page.locator('.tab-entry').last()).toHaveCSS('opacity', '1')
  await expect(page.locator('html')).toHaveClass(/lenis/)
  await page.evaluate(() => document.fonts.ready)
  const pose = () => page.locator('.counterweight,.wedge,.pendulum').evaluateAll(els => els.map(el => el.getAttribute('transform')))
  const atRest = await pose()
  await capture(page, 'vertix-desktop', true)
  await page.mouse.move(1310, 479)
  await expect.poll(async () => (await pose()).filter((p,i) => p !== atRest[i]).length).toBe(3)
  await page.mouse.move(10, 10)
  await expect.poll(pose).toEqual(atRest)
  await page.waitForTimeout(1000)
  expect(await pose()).toEqual(atRest)
  await page.emulateMedia({ reducedMotion:'reduce' })
  await expect(page.locator('html')).not.toHaveClass(/lenis/)
  await page.mouse.move(1270,180)
  expect(await pose()).toEqual(atRest)
})

test('scroll bends the divider both ways, returns to rest and reverses the geometry', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto('/archive')
  const d = page.locator('.paper-edge path')
  const disc = page.locator('.counterweight')
  await expect(page.locator('.tab-entry').last()).toHaveCSS('opacity','1')
  const rest = await d.getAttribute('d')
  const original = await disc.getAttribute('transform')
  const midpoint = async () => Number((await d.getAttribute('d'))?.split(' ')[7])
  expect(await midpoint()).toBe(60)
  await page.mouse.wheel(0,420)
  await expect.poll(midpoint).toBeGreaterThan(60)
  await capture(page, 'wave-down')
  await expect(d).toHaveAttribute('d', rest!)
  await expect(disc).not.toHaveAttribute('transform', original!)
  await page.mouse.wheel(0,-550)
  await expect.poll(midpoint).toBeLessThan(60)
  await expect(d).toHaveAttribute('d',rest!)
  await expect(disc).toHaveAttribute('transform',original!)
  await page.getByRole('link',{name:'How it works'}).click()
  await expect(page.locator('#example')).toBeFocused()
  await expect(page.getByRole('tablist')).toBeInViewport({ratio:1})
  await capture(page, 'sample-desk')
})

test('archive hover, shared mark, rapid selection and keyboard navigation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto('/archive')
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(5)
  const receipt = tabs.nth(1)
  const face = receipt.locator('.tab-face')
  await expect(page.locator('.tab-entry').last()).toHaveCSS('opacity','1')
  const original = await receipt.boundingBox()
  await receipt.hover()
  await expect.poll(() => face.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m42)).toBeLessThan(-5)
  expect(await receipt.boundingBox()).toEqual(original)
  await receipt.click()
  await expect(page.locator('.registration-transfer')).toHaveCount(1)
  await expect(page.getByText('Cedar & Rye',{exact:true})).toBeAttached()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.nth(2)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected','true')
  for (const index of [4,1,3,2,0,3,1,0,2,4]) await tabs.nth(index).click()
  await expect(page.locator('.registration-transfer')).toHaveCount(0)
  await expect(page.getByRole('tabpanel')).toHaveCount(1)
  await expect(page.getByText('Monthly brief',{exact:true})).toBeAttached()
  await expect(page.getByRole('button',{name:'Download',exact:true})).toBeVisible()
  await page.keyboard.press('Home')
  await page.keyboard.press('Space')
  await expect(page.getByRole('heading',{name:'Extracted information'})).toBeVisible()
})

test('one underline retargets and fits the active label after resizing', async ({ page }) => {
  await page.goto('/#example')
  const line = page.locator('.stages i')
  const stages = page.locator('.stages button')
  for (const i of [0,2,0,1,2]) await stages.nth(i).click()
  const alignment = async () => {
    const label = await page.locator('.stages [aria-pressed=true] span').boundingBox()
    const box = await line.boundingBox()
    return Math.max(Math.abs(box!.x - label!.x + 2), Math.abs(box!.width - label!.width - 4))
  }
  await expect(line).toHaveCount(1)
  await expect.poll(alignment).toBeLessThan(1)
  await page.setViewportSize({width:390,height:844})
  await expect.poll(alignment).toBeLessThan(1)
})

test('responsive typography, controls and reader avoid horizontal overflow', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' })
  await page.goto('/archive')
  await page.evaluate(() => document.fonts.ready)
  for (const [width,height] of [[1920,1080],[1536,864],[1440,900],[1366,768],[1280,720],[1100,800],[1061,850],[1060,850],
    [1024,768],[768,1024],[600,900],[390,844],[375,667],[320,568],[667,375]]) {
    await page.setViewportSize({width,height})
    await expect(page.locator('.framework')).toHaveAttribute('viewBox',width < 768 ? '0 0 350 100' : '0 0 1280 376')
    await expect.poll(() => page.evaluate(() => Array.from(document.querySelectorAll('html,.site-hero,.tab-bank,.viewer-stage,.sample-desk,.information'))
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || 'root'))).toEqual([])
    const button = await page.getByRole('button',{name:'Paste text'}).boundingBox()
    if (height >= 568) expect(button!.y + button!.height).toBeLessThan(height)
    const grid = await page.locator('.sample-desk').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    expect(grid).toBe(width > 1060 ? 2 : 1)
    if (width >= 1366) {
      const edge = await page.locator('.paper-edge').boundingBox()
      const boundary = (edge!.y + edge!.height * 60 / 112) / height
      expect(boundary).toBeGreaterThan(.54)
      expect(boundary).toBeLessThan(.61)
      await expect(page.locator('.sample-sheet strong')).toBeInViewport()
      await expect(page.locator('.sample-field').first()).toBeInViewport()
    }
    await capture(page,'screen-' + width, true)
  }
})

test('settings change the live motion policy without an artwork button', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  for (const option of ['reduced','subtle','system']) {
    await page.goto('/workspace/settings')
    await page.getByLabel('Motion intensity').selectOption(option)
    await page.getByRole('link', { name: 'Vertix home' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-motion',option)
    await expect(page.locator('.crossing .terrain')).toBeVisible()
    if (option === 'system') await expect(page.locator('html')).toHaveClass(/lenis/)
    else await expect(page.locator('html')).not.toHaveClass(/lenis/)
    if (option === 'system') {
      await page.keyboard.press('Escape')
      await expect(page.locator('html')).not.toHaveClass(/lenis/)
    }
    await page.goto('/archive')
    await expect(page.locator('.framework')).toBeVisible()
    if (option !== 'system') await expect(page.locator('html')).not.toHaveClass(/lenis/)
    else await expect(page.locator('html')).toHaveClass(/lenis/)
    await expect(page.locator('.framework button')).toHaveCount(0)
  }
})

test('global drops prevent accidental navigation and accept only valid local files', async ({page}) => {
  await page.goto('/archive')
  const drop = async (name:string) => {
    const dataTransfer = await page.evaluateHandle(({name,pixel}) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([Uint8Array.from(atob(pixel),c => c.charCodeAt(0))],name))
      return transfer
    },{name,pixel})
    await page.locator('main').dispatchEvent('dragover',{dataTransfer})
    await expect(page.locator('.file-overlay')).toBeVisible()
    await page.locator('main').dispatchEvent('drop',{dataTransfer})
    await dataTransfer.dispose()
  }
  await drop('broken.pdf')
  await expect(page.getByRole('alert')).toContainText('Choose a valid PDF')
  await drop('valid.png')
  await expect(page.getByRole('img',{name:'valid.png'})).toBeVisible()
})

test('homepage example switches between upload, extraction and a real download', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/archive')
  await page.getByRole('link', { name: 'How it works' }).click()
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Document added' })).toBeVisible()
  await page.getByRole('button', { name: 'Extract information' }).click()
  await expect(page.getByRole('heading', { name: 'Extracted information' })).toBeVisible()
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download example', exact: true }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('vertix-example.json')
  const output = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(output).toMatchObject({source:'synthetic_demo', fields:{invoiceId:'INV-1042',total:'1339.20'}})
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.site-hero').getByRole('button', { name: 'Upload document' }).click()
  await (await chooser).setFiles([])
  await expect(page).toHaveURL(/#example$/)
})

test('upload opens the selected source in the workspace and shows the example option', async ({ page }) => {
  await page.goto('/archive')
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.site-hero').getByRole('button', { name: 'Upload document' }).click()
  await (await chooser).setFiles({ name: 'example-image.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') })
  await expect(page).toHaveURL(/\/workspace\/new$/)
  await expect(page.getByRole('img', { name: 'example-image.png' })).toBeVisible()
  await expect(page.getByText(/This preview runs in demo mode/)).toBeVisible()
  await page.getByRole('button', { name: 'Try an example' }).click()
  await page.getByRole('button', { name: 'Extract information' }).click()
  await expect(page.getByRole('heading', { name: 'Review your results' })).toBeVisible({ timeout: 7000 })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download JSON' }).click()
  expect((await download).suggestedFilename()).toBe('vertix-example.json')
})

test('paste organizes explicitly labeled lines, keeps notes, and supports edits and copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/archive')
  await page.getByRole('button', { name: 'Paste text' }).click()
  const dialog = page.getByRole('dialog', { name: 'Paste your text' })
  await expect(dialog.getByRole('button', { name: 'Continue' })).toBeDisabled()
  await dialog.getByLabel('Text to organize').fill('Total: $25\nVendor: Stationery Club\nPaid this morning.')
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL(/\/workspace\/new$/)
  await page.getByRole('button', { name: 'Organize text' }).click()
  await expect(page.getByLabel('Total', { exact: true })).toHaveValue('$25')
  await expect(page.getByLabel('Notes')).toHaveValue('Paid this morning.')
  await page.getByLabel('Total', { exact: true }).fill('$27')
  await page.getByRole('button', { name: 'Copy results' }).click()
  await expect(page.getByRole('status')).toContainText('Results copied.')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(JSON.parse(copied)).toEqual({ fields: [{ label: 'Total', value: '$27' }, { label: 'Vendor', value: 'Stationery Club' }], notes: ['Paid this morning.'] })
})

test('try an example lands directly in the sample workflow', async ({ page }) => {
  await page.goto('/archive')
  await page.getByRole('button', { name: 'Try an example' }).click()
  await expect(page).toHaveURL(/\/workspace\/new$/)
  await expect(page.getByRole('button', { name: 'Extract information' })).toBeVisible()
})

test('early interaction finishes assembly and modal focus returns to paste', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto('/archive')
  const paste = page.getByRole('button', { name:'Paste text' })
  await paste.click()
  await expect(page.getByRole('dialog', {name:'Paste your text'})).toBeVisible()
  await expect(page.locator('.studio')).not.toHaveClass(/assembling/)
  await page.keyboard.press('Escape')
  await expect(paste).toBeFocused()
  await expect(page.locator('.tab-entry').last()).toHaveCSS('opacity','1')
})

test('sample deep link and native viewer scrolling stay independent of the landing scroll', async ({ page }) => {
  await page.goto('/#example')
  await expect(page.locator('#example-title')).toBeInViewport({ ratio:1 })
  await expect(page.locator('.sample-desk')).toBeInViewport({ ratio:.99 })
  await expect(page.locator('#hero-title')).not.toBeInViewport()
  await page.getByRole('button',{name:'Fit to width'}).click()
  const stage = page.getByRole('region',{name:'Document page'})
  await stage.hover()
  const before = await page.evaluate(() => window.scrollY)
  await page.mouse.wheel(0,130)
  await expect.poll(() => stage.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
  await page.getByRole('button',{name:'Expand preview'}).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button',{name:'Expand preview'})).toBeFocused()
  await expect(page.locator('.reader-frame')).toHaveCSS('transform','none')
})

test('hover, keyboard focus and selection leave every other tab untouched', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto('/archive')
  const tabs = page.getByRole('tab')
  await expect(page.locator('.studio')).not.toHaveClass(/assembling/)
  await page.evaluate(() => document.fonts.ready)
  const snapshot = () => tabs.evaluateAll(buttons => buttons.map(button =>
    [button, ...button.querySelectorAll('.tab-face, .tab-stock, .tab-paper, .mark')].map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      const { transform, filter, opacity, fill, color, backgroundColor } = getComputedStyle(node)
      return { x, y, width, height, transform, filter, opacity, fill, color, backgroundColor }
    })
  ))
  const elevations = () => tabs.locator('.tab-face').evaluateAll(faces =>
    faces.map(face => new DOMMatrix(getComputedStyle(face).transform).m42))
  let previous = 0
  for (const index of [1, 2, 3, 4, 0]) {
    const before = await snapshot()
    const item = tabs.nth(index)
    await item.focus()
    const neighbours = (_: unknown, i: number) => i !== index
    expect((await snapshot()).filter(neighbours)).toEqual(before.filter(neighbours))
    await item.hover()
    await expect.poll(async () => (await elevations())[index]).toBe(-6)
    expect((await snapshot()).filter(neighbours)).toEqual(before.filter(neighbours))
    await page.mouse.down()
    await expect.poll(async () => (await elevations())[index]).toBe(-1)
    await page.mouse.up()
    await page.mouse.move(10, 10)
    await expect(item).toHaveAttribute('aria-selected','true')
    await expect.poll(elevations).toEqual(before.map((_, i) => i === index ? -3 : 0))
    const untouched = (_: unknown, i: number) => i !== index && i !== previous
    expect((await snapshot()).filter(untouched)).toEqual(before.filter(untouched))
    previous = index
  }
})

test('sample edits validate, copy and download locally without changing the source', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ reducedMotion:'reduce' })
  await page.goto('/#example')
  const action = (name: string) => page.getByRole('button',{ name, exact:true })
  await action('Edit').click()
  const vendor = page.getByLabel('Vendor', { exact:true })
  await vendor.fill('')
  await expect(page.getByText('Vendor is missing.')).toBeVisible()
  await expect(action('Save')).toBeDisabled()
  await action('Cancel edits').click()
  await action('Edit').click()
  await expect(vendor).toHaveValue('Northline Materials')
  await vendor.fill('Test supplier')
  await page.getByLabel('Total', { exact:true }).fill('10')
  await expect(action('Save')).toBeDisabled()
  await page.getByLabel('Total', { exact:true }).fill('1339.20')
  await action('Download').click()
  await action('Return to edits').click()
  await action('Save').click()
  await page.getByRole('tab',{name:'Receipt'}).click()
  await page.getByRole('tab',{name:'Invoice'}).click()
  await expect(page.locator('.sample-sheet')).toContainText('Northline Materials')
  await action('Copy Vendor').click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Test supplier')
  const downloading = page.waitForEvent('download')
  await action('Download').click()
  await action('Download example').click()
  const output = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
  expect(output).toMatchObject({ source:'synthetic_demo', fields:{ vendor:'Test supplier', total:'1339.20' } })
  await page.reload()
  await expect(page.locator('.sample-field').nth(1)).toContainText('Northline Materials')
})

for (const theme of ['bauhaus','sakura']) {
  test(theme + ' links each local sample to its fields and exports the matching JSON', async ({page}) => {
    const requests:string[] = []
    page.on('request',req => {
      if (/supabase\.co|api\.groq\.com|\/api\/v1\//.test(req.url())) requests.push(req.url())
    })
    await page.emulateMedia({ reducedMotion:'reduce' })
    await page.goto('/archive')
    if (theme === 'sakura') await page.locator('.swatch').click()
    await page.evaluate(() => document.fonts.ready)
    const height = async () => (await page.locator('.sample-desk').boundingBox())!.height
    const initial = await height()
    const upload = page.getByRole('tabpanel').getByRole('button',{name:'Upload document',exact:true})
    await expect(upload).toBeVisible()
    for (const [type,key,field,expected] of [
      ['Receipt','tax','tax',1.1],
      ['Contract','deadline','deadline','30 Jun 2026'],
      ['Statement','entry2','closing',2230],
      ['Report','peak','orders','250'],
    ] as const) {
      await page.getByRole('tab',{name:type}).click()
      await expect(page.locator('.sample-caption')).toContainText('Synthetic ' + type.toLowerCase())
      expect(Math.abs(await height()-initial)).toBeLessThan(2)
      const chooser = page.waitForEvent('filechooser')
      await upload.click()
      await (await chooser).setFiles([])
      await expect(page.getByRole('button',{name:'Download JSON'})).toHaveCount(0)
      const row = page.locator('[data-row="' + key + '"]')
      const source = page.locator('[data-evidence="' + key + '"]').first()
      await row.hover()
      await expect(source).toHaveClass(/marked/)
      await page.getByRole('button',{name:'Upload',exact:true}).click()
      await expect(page.getByText('Document added')).toBeVisible()
      await source.focus()
      await page.keyboard.press('Enter')
      await expect(row.locator('dt button')).toBeFocused()
      await expect(source).toHaveClass(/marked/)
      await page.getByRole('button',{name:'Download',exact:true}).click()
      const preview = await page.getByLabel('JSON preview').innerText()
      const pending = page.waitForEvent('download')
      await page.getByRole('button',{name:'Download example'}).click()
      const file = await pending
      const output = JSON.parse(await readFile(await file.path(),'utf8'))
      expect(output).toEqual(JSON.parse(preview))
      expect(output).toMatchObject({ source:'synthetic_demo', type:type.toLowerCase(), fields:{[field]:expected} })
      if (type === 'Statement') expect(output.fields.transactions.map((entry:{balance:number}) => entry.balance)).toEqual([3450,2250,2185,2230])
    }
    await page.getByRole('button',{name:'Expand preview'}).click()
    await page.locator('.weekly [data-evidence=peak]').click()
    await expect(page.locator('[data-row=peak] dt button')).toBeFocused()
    await expect(page.locator('.viewer:modal')).toHaveCount(0)
    expect(requests).toEqual([])
  })
}

test('the sample reader fits every page and keeps its height on phones and tablets', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/archive')
  await page.getByRole('button',{name:'Switch to Sakura Horizon'}).click()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320,390,768]) {
    await page.setViewportSize({width,height:760})
    const desk = page.locator('.sample-desk')
    const heights = []
    for (const tab of await page.getByRole('tab').all()) {
      await tab.click()
      await expect.poll(() => desk.evaluate(node => {
        const sheet = node.querySelector('.preview-media')!
        const reader = node.querySelector('.viewer-stage')!
        const paper = sheet.firstElementChild!
        return sheet.clientWidth > 0 && paper.scrollHeight <= paper.clientHeight + 1 &&
          reader.scrollWidth <= reader.clientWidth + 1 && reader.scrollHeight <= reader.clientHeight + 1
      })).toBe(true)
      heights.push((await desk.boundingBox())!.height)
    }
    expect(Math.max(...heights)-Math.min(...heights)).toBeLessThan(2)
  }
})

test('playground upload handles invalid files inline and opens a valid file in the workspace', async ({page}) => {
  await page.goto('/#example')
  await page.getByRole('tab',{name:'Contract'}).click()
  const panel = page.getByRole('tabpanel')
  const upload = async (buffer:Buffer) => {
    const chooser = page.waitForEvent('filechooser')
    await panel.getByRole('button',{name:'Upload document',exact:true}).click()
    await (await chooser).setFiles({name:'agreement.png',mimeType:'image/png',buffer})
  }
  await upload(Buffer.alloc(0))
  await expect(panel.getByRole('alert')).toHaveText('This file is empty.')
  await upload(Buffer.from(pixel,'base64'))
  await expect(page).toHaveURL(/\/workspace\/new$/)
  await expect(page.getByRole('img',{name:'agreement.png'})).toBeVisible()
})
