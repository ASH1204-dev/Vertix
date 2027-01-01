import { expect, test } from '@playwright/test'

test('guest creation, private library gate, cinematic account return and processing consent', async ({page}) => {
  const owner = '0cc570a4-1b73-45d3-93bb-6385c9e58a7f'
  const source = 'ecb351b0-9fec-4d8b-941f-f495d39bf910'
  const job = '0c572d1d-52f3-444a-af8d-19462dc83a86'
  const document = { id:source, name:'Synthetic source', mimeType:'text/plain', added:'2026-12-16T00:00:00Z',
    bytes:123, duplicate:false, kind:'local', status:'Online file', processingStatus:'unprocessed', reviews:[] }
  const localhost: string[] = []
  let posted = 0
  const cors = { 'access-control-allow-origin':'http://127.0.0.1:5176',
    'access-control-allow-headers':'authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-vertix-ai-consent',
    'access-control-allow-methods':'GET, POST, DELETE, OPTIONS' }

  page.on('request', request => {
    if (/localhost:8000|127\.0\.0\.1:8000/.test(request.url())) localhost.push(request.url())
  })
  await page.route('https://vertixtest.supabase.co/auth/v1/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'OPTIONS' || path.endsWith('/logout')) {
      await route.fulfill({status:204, headers:cors})
    } else if (path.endsWith('/token')) {
      await route.fulfill({ headers:cors, json:{
        access_token:'synthetic-online-token', refresh_token:'synthetic-refresh-token',
        token_type:'bearer', expires_in:3600,
        user:{ id:owner, email:'synthetic@example.invalid', email_confirmed_at:'2026-12-16T00:00:00Z',
          role:'authenticated', aud:'authenticated', is_anonymous:false, app_metadata:{}, user_metadata:{},
          created_at:'2026-12-16T00:00:00Z' },
      } })
    } else {
      await route.fulfill({status:404, headers:cors, json:{message:'Unexpected Auth call'}})
    }
  })
  await page.route('https://vertix-api.example/api/v1/**', async route => {
    const request = route.request()
    if (request.method() === 'OPTIONS') { await route.fulfill({status:204, headers:cors}); return }
    expect(request.headers().authorization).toBe('Bearer synthetic-online-token')
    const path = new URL(request.url()).pathname
    if (path.endsWith('/documents/text')) {
      await route.fulfill({status:201, headers:cors, json:document})
    } else if (path.endsWith('/documents')) {
      await route.fulfill({headers:cors, json:{items:[], nextOffset:null}})
    } else if (path.endsWith('/transform/report')) {
      expect(request.headers()['x-vertix-ai-consent']).toBe('non-sensitive-v1')
      posted++
      await route.fulfill({status:202, headers:cors, json:{jobId:job}})
    } else if (path.endsWith('/jobs/' + job)) {
      await route.fulfill({headers:cors, json:{status:'failed', error:'Mocked Groq limit reached. Retry later.',
        event:{stage:'Extract', progress:40, message:'Waiting for the model.'}}})
    } else {
      await route.fulfill({status:404, headers:cors, json:{detail:'Missing browser fixture'}})
    }
  })

  await page.goto('/workspace/transform?type=report')
  await expect(page.getByRole('combobox',{name:'Output type'})).toHaveValue('report')
  await page.getByRole('button',{name:'Paste text'}).click()
  await expect(page.getByRole('button',{name:'Continue as guest'})).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/workspace/history')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('textbox',{name:'Email',exact:true}).fill('synthetic@example.invalid')
  await page.getByLabel('Password',{exact:true}).fill('synthetic-browser-password')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page.getByRole('button',{name:'Skip Nocturne Ascent'}).click()
  await page.getByRole('link',{name:/Document Extraction/}).click()
  await page.getByRole('button',{name:'Skip Focus'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-experience','dusk')
  await page.getByRole('button',{name:'Switch to daylight'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-experience','atlas')
  await page.getByRole('link',{name:'Transform',exact:true}).click()
  await page.getByRole('combobox',{name:'Output type'}).selectOption('report')
  await page.getByRole('button',{name:'Paste text',exact:true}).click()
  await page.getByRole('textbox',{name:'Text to organize'}).fill('Report title: Synthetic trial\nFindings: Five items were reviewed.')
  await page.getByRole('button',{name:'Continue',exact:true}).click()

  page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('Groq will receive extracted text')
    await dialog.dismiss()
  })
  await page.getByRole('button',{name:'Generate draft',exact:true}).click()
  await expect(page.getByRole('alert')).toContainText('Online processing was cancelled.')
  expect(posted).toBe(0)

  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button',{name:'Generate draft',exact:true}).click()
  await expect(page.getByText('Mocked Groq limit reached. Retry later.')).toBeVisible()
  expect(posted).toBe(1)
  await page.getByRole('link',{name:'Workspace',exact:true}).click()
  await page.getByRole('button',{name:'Sign out',exact:true}).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(localhost).toEqual([])
})

test('recovery callback stays on the new password form until the update succeeds', async ({page})=>{
  const email='synthetic@example.invalid'
  const user={id:'0cc570a4-1b73-45d3-93bb-6385c9e58a7f',email,email_confirmed_at:'2026-12-16T00:00:00Z',role:'authenticated',aud:'authenticated',is_anonymous:false,app_metadata:{},user_metadata:{}}
  const headers={'access-control-allow-origin':'http://127.0.0.1:5176',
    'access-control-allow-methods':'GET, PUT, OPTIONS',
    'access-control-allow-headers':'authorization, apikey, content-type, x-client-info, x-supabase-api-version'}
  let updated=false
  await page.route('https://vertixtest.supabase.co/auth/v1/**',async route=>{
    const method=route.request().method()
    if(method==='OPTIONS')return route.fulfill({status:204,headers})
    if(method==='PUT')updated=true
    await route.fulfill({headers,json:user})
  })
  await page.goto('/reset-password#access_token=synthetic-test&refresh_token=synthetic-refresh&token_type=bearer&expires_in=3600&type=recovery')
  await page.getByLabel('Password',{exact:true}).fill('synthetic-browser-update')
  await page.getByLabel('Confirm password',{exact:true}).fill('synthetic-browser-update')
  await expect(page.getByRole('button',{name:'Update password'})).toBeEnabled()
  expect(updated).toBe(false)
  await page.getByRole('button',{name:'Update password'}).click()
  await expect(page.getByRole('button',{name:'Skip Nocturne Ascent'})).toBeVisible()
  expect(updated).toBe(true)
})
