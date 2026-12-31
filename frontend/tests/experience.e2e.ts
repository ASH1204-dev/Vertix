import { expect, test, type Page } from '@playwright/test'
import { startInBauhaus } from './savedTheme'

test.beforeEach(startInBauhaus)

async function choose(page:Page, name:'Bauhaus Studio'|'Sakura Horizon') {
  await page.getByRole('button', { name:'Switch to ' + name, exact:true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-experience', name.startsWith('B') ? 'bauhaus' : 'sakura')
}

test('saved Bauhaus stays lightweight, keyboard choice persists, reduced motion stays still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' })
  await page.goto('/archive')
  await expect(page.locator('.framework')).toBeVisible()
  expect(await page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.includes('/sakura/')))).toEqual([])
  const swatch = page.getByRole('button', { name:/^Switch to / })
  await page.getByRole('navigation',{name:'Main'}).getByRole('link',{name:'Workspace'}).focus()
  await page.keyboard.press('Tab')
  await expect(swatch).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText('Switch to Sakura Horizon')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(swatch).toHaveAccessibleName('Switch to Bauhaus Studio')
  await expect(swatch).toBeFocused()
  await expect(page.locator('.living-print')).toBeVisible()
  await page.reload()
  await expect(page.locator('.living-print')).toBeVisible()
  await expect(page.locator('.framework')).toBeHidden()
  await expect(page.locator('[data-joint=leaf]').first()).not.toHaveAttribute('transform')
  await expect(page.locator('html')).not.toHaveClass(/washing|lenis/)
  for (const width of [320,390,640,768,820,1024,1280]) {
    await page.setViewportSize({width,height:820})
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(page.getByRole('tab',{name:'Statement'})).toBeInViewport()
    const trigger = await swatch.boundingBox()
    expect(trigger!.x + trigger!.width).toBeLessThanOrEqual(width)
  }
  await swatch.press('Space')
  await expect(swatch).toHaveAccessibleName('Switch to Sakura Horizon')
  await expect(swatch).toBeFocused()
})

test('emblem previews both destinations and reverses without applying them', async ({page}) => {
  await page.goto('/archive')
  const button = page.locator('.swatch')
  const paths = () => button.locator('.emblem-cut').evaluateAll(nodes => nodes.map(node => node.getAttribute('d')))
  const tooltip = page.getByRole('tooltip')
  const preference = () => page.evaluate(() => localStorage.getItem('vertix-experience'))
  await expect(button).toHaveAccessibleName('Switch to Sakura Horizon')
  const geometry = await paths()
  expect(geometry).toHaveLength(5)
  await button.hover()
  await expect(tooltip).toHaveText('Switch to Sakura Horizon')
  await expect(button.locator('.filaments')).toHaveCSS('opacity','1')
  const flower = await paths()
  expect(flower.every((path,i) => path !== geometry[i])).toBe(true)
  expect(await preference()).toBe('bauhaus')
  await expect(page.locator('.framework')).toBeVisible()
  await page.mouse.move(15,15)
  await expect.poll(paths).toEqual(geometry)
  await button.click()
  await expect(button).toHaveAccessibleName('Switch to Bauhaus Studio')
  await expect(page.locator('html')).not.toHaveClass(/washing/)
  await page.mouse.move(15,15)
  await expect.poll(paths).toEqual(flower)
  await button.hover()
  await expect(tooltip).toHaveText('Switch to Bauhaus Studio')
  await expect.poll(paths).toEqual(geometry)
  expect(await preference()).toBe('sakura')
  await page.keyboard.press('Escape')
  await expect(tooltip).toHaveCount(0)
  await expect.poll(paths).toEqual(flower)
  await expect(page.locator('.living-print')).toBeVisible()
})

test.describe('touch emblem', () => {
  test.use({ hasTouch:true, viewport:{width:375,height:812} })
  test('one tap switches each way without a sticky preview', async ({page}) => {
    await page.goto('/archive')
    const button = page.locator('.swatch')
    await expect(button).toHaveCSS('width','44px')
    await expect(button).toHaveCSS('height','44px')
    for (const active of ['sakura','bauhaus']) {
      await button.tap()
      await expect(page.locator('html')).toHaveAttribute('data-experience',active)
      await expect(page.locator('html')).not.toHaveClass(/washing/)
      await expect(page.getByRole('tooltip')).toHaveCount(0)
      await expect(button.locator('.emblem-face')).toHaveAttribute('data-blossom',String(active === 'sakura'))
    }
  })
})

test('Sakura foliage and mist move independently, then freeze on a live motion preference change', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto('/archive')
  await choose(page,'Sakura Horizon')
  await expect(page.locator('html')).not.toHaveClass(/washing/)
  const scene = page.locator('.living-print')
  const sprig = page.locator('.margin-branch .bough')
  const lowPower = await page.evaluate(() => navigator.hardwareConcurrency <= 4)
  const motion = () => page.evaluate(() => {
    const angles = (selector:string) => Array.from(document.querySelectorAll<SVGGElement>(selector),
      node => node.transform.baseVal[0]?.angle ?? 0)
    const x = (selector:string) => document.querySelector(selector)!.getBoundingClientRect().x
    return {
      leaves:angles('.living-print [data-joint=leaf]'),
      twigs:angles('.living-print [data-joint=twig]'),
      blooms:angles('.living-print [data-joint=flower]'),
      sprig:angles('.margin-branch [data-joint=flower]'),
      peak:x('.summit'), ridge:x('.foothills'), valley:x('.valley'),
    }
  })
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:900})
    await expect(scene.locator('.stratus')).toHaveCount(width === 390 || lowPower ? 0 : 1)
    await expect(sprig).toHaveAttribute('data-playing',String(width === 1440))
    await expect(scene).toHaveAttribute('data-playing','true')
    const start = await motion()
    await expect.poll(async () => {
      const now = await motion()
      // Local rotations exclude movement inherited from a parent branch.
      const groups = ['leaves','twigs','blooms','sprig'] as const
      return groups.every(key => {
        if (width === 390 && key === 'sprig') return true
        const deltas = now[key].map((angle,i) => angle - start[key][i])
        return Math.max(...deltas) - Math.min(...deltas) > 1
      }) && now.peak < start.peak - 2 && now.ridge > start.ridge + 2 && now.valley < start.valley - 2
    }).toBe(true)
  }
  await page.setViewportSize({width:1440,height:900})
  await expect(sprig).toHaveAttribute('data-playing','true')
  await page.emulateMedia({ reducedMotion:'reduce' })
  await expect(page.locator('[data-joint][transform], .summit, [data-playing=true]')).toHaveCount(0)
  // Move off the theme control before comparing the landscape pixels.
  await page.mouse.move(75,160)
  // The desktop resize and the preference change can land in the same frame.
  // Wait for the static canvas and the new font metrics before the pixel check.
  await expect.poll(()=>scene.locator('canvas').evaluate(c=>c instanceof HTMLCanvasElement && c.width===c.clientWidth)).toBe(true)
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
  })
  const still = await scene.screenshot()
  await page.mouse.move(200,150)
  await page.mouse.move(420,190,{steps:8})
  await page.waitForTimeout(350)
  expect((await scene.screenshot()).equals(still)).toBe(true)
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await expect(scene).toHaveAttribute('data-playing','true')
  await expect(sprig).toHaveAttribute('data-playing','true')
})

test('horizon moves in both directions, pauses out of view and cleans up on interruption', async ({page}) => {
  await page.setViewportSize({width:1440,height:720})
  await page.goto('/archive')
  await choose(page,'Sakura Horizon')
  const scene = page.locator('.living-print')
  const path = page.locator('.paper-edge path')
  await expect(scene).toHaveAttribute('data-playing','true')
  await expect(page.locator('html')).not.toHaveClass(/washing/)
  const pose = () => scene.locator('[data-joint=flower],[data-joint=leaf],[data-joint=twig],.drift')
    .evaluateAll(nodes => nodes.map(node => node.getAttribute('transform') || node.getAttribute('style')))
  const start = await pose()
  await expect.poll(async () => (await pose()).filter((v,i) => v !== start[i]).length).toBeGreaterThan(12)
  const pixels = () => scene.locator('canvas').evaluate((node:HTMLCanvasElement) => {
    const data = node.getContext('2d')!.getImageData(0,0,node.width,node.height).data
    return data.filter((a,i) => i%4 === 3 && a > 5).length
  })
  await expect.poll(pixels).toBeGreaterThan(90)
  const rest = await path.getAttribute('d')
  const y = async () => Number((await path.getAttribute('d'))!.split(' ')[1])
  // Scroll in the outer margin. The document viewer consumes its own wheel events.
  await page.mouse.move(32,250)
  await page.mouse.wheel(0,280)
  await expect.poll(y).toBeGreaterThan(42)
  await expect(path).toHaveAttribute('d',rest!)
  await page.mouse.wheel(0,-240)
  await expect.poll(y).toBeLessThan(42)
  await expect(path).toHaveAttribute('d',rest!)
  await page.setViewportSize({width:980,height:720})
  await page.evaluate(() => window.scrollTo(0,document.body.scrollHeight))
  await expect(scene).toHaveAttribute('data-playing','false')
  const still = await pose()
  await page.waitForTimeout(200)
  expect(await pose()).toEqual(still)
  await page.evaluate(() => window.scrollTo(0,0))
  await expect(scene).toHaveAttribute('data-playing','true')
  await choose(page,'Bauhaus Studio')
  await choose(page,'Sakura Horizon')
  await choose(page,'Bauhaus Studio')
  await expect(scene).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveClass(/washing/)
  await expect(page.locator('.framework')).toBeVisible()
  await expect(page.locator('html')).toHaveClass(/lenis/)
})

test('switching preserves category, edits, zoom and route state', async ({page}) => {
  await page.goto('/archive')
  const tab = page.getByRole('tab',{ name:'Receipt' })
  await tab.click()
  await choose(page,'Sakura Horizon')
  await expect(tab).toHaveAttribute('aria-selected','true')
  await page.getByRole('tab',{ name:'Invoice' }).click()
  await page.getByRole('button',{name:'Edit',exact:true}).click()
  const input = page.getByLabel('Vendor',{exact:true})
  await input.fill('Unsaved draft')
  await page.getByRole('button',{name:'Zoom in'}).click()
  const original = await input.elementHandle()
  await choose(page,'Bauhaus Studio')
  await expect(input).toHaveValue('Unsaved draft')
  expect(await original!.evaluate(el => el.isConnected)).toBe(true)
  await expect(page.getByText('125%',{exact:true})).toBeVisible()
  await page.goto('/workspace/new')
  await page.getByRole('button',{name:'Paste text'}).click()
  await page.getByLabel('Text to organize').fill('Vendor: First entry')
  await page.getByRole('button',{name:'Continue'}).click()
  await page.getByRole('button',{name:'Organize text'}).click()
  await page.getByRole('button',{name:'Switch to dusk'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-experience','dusk')
  await expect(input).toHaveValue('First entry')
  await input.fill('Another version')
  await page.getByRole('button',{name:'Switch to daylight'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-experience','atlas')
  await expect(input).toHaveValue('Another version')
})
