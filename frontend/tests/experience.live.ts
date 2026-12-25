import { expect, test } from '@playwright/test'

const api = (process.env.VERTIX_LIVE_CHECK_URL || 'http://127.0.0.1:8001') + '/api/v1'

for (const type of ['invoice','receipt','contract','statement','report']) {
  test(type + ' retains a live preview and unsaved edits across experiences', async ({ page, request }) => {
    await page.goto('/workspace/transform?type=' + type)
    await expect(page.getByRole('combobox',{ name:'Output type' })).toHaveValue(type)
    await page.getByRole('button',{ name:'Start with blank fields' }).click()
    await expect(page).toHaveURL(/draft=/)
    const draft = new URL(page.url()).searchParams.get('draft')!
    const endpoint = api + '/drafts/' + draft
    try {
      const preview = page.locator('canvas[aria-label="Preview of page 1"]')
      await expect(preview).toBeVisible()
      await page.getByRole('button',{ name:'Zoom in' }).click()
      const canvas = await preview.elementHandle()
      const toggle = async (name:string) => {
        await page.getByRole('button',{ name:'Switch to ' + name, exact:true }).click()
        await expect(page.locator('html')).toHaveAttribute('data-experience',name.startsWith('S') ? 'sakura' : 'bauhaus')
      }
      await toggle('Bauhaus Studio')
      expect(await canvas!.evaluate(node => node.isConnected)).toBe(true)
      await expect(page.getByText('125%', {exact:true})).toBeVisible()
      await page.route(endpoint + '/save', route => route.abort(), { times:1 })
      await page.getByLabel('New field name').fill('Folio')
      await page.getByRole('button',{name:'Add field',exact:true}).click()
      const entry = page.getByLabel('Folio',{exact:true})
      await entry.fill('Library A')
      await expect(page.locator('.draft-save')).toHaveText('Save failed')
      await toggle('Sakura Horizon')
      await expect(entry).toHaveValue('Library A')
      expect(new URL(page.url()).searchParams.get('draft')).toBe(draft)
      await page.getByRole('button',{name:'Retry save'}).click()
      await expect(page.locator('.draft-save')).toHaveText('Saved')
      await page.reload()
      await expect(entry).toHaveValue('Library A')
    } finally {
      const row = await request.get(endpoint)
      if (row.ok()) await request.delete(endpoint + '?revision=' + (await row.json()).revision)
    }
  })
}
