import type { Page } from '@playwright/test'

// These suites start on the geometric artwork and exercise the switch to Sakura.
// Seed a returning visitor's preference once, then allow the real picker to persist.
export async function startInBauhaus({ page }: { page:Page }) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('vertix-experience')) localStorage.setItem('vertix-experience','bauhaus')
  })
}
