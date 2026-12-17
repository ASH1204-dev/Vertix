import { afterEach, expect, test, vi } from 'vitest'
import { createHttpService } from '../src/services/http'

afterEach(() => vi.unstubAllGlobals())

test('document requests require a loopback API and never follow redirects', async () => {
  const fetch = vi.fn(async () => Response.json({ status:'ok' }))
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal

  await expect(createHttpService('https://workspace.example/api/v1').health(signal)).rejects.toThrow('loopback')
  expect(fetch).not.toHaveBeenCalled()

  await expect(createHttpService('http://127.0.0.1:8001/api/v1/').health(signal)).resolves.toEqual({ status:'ok' })
  expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:8001/api/v1/health', expect.objectContaining({
    cache:'no-store', credentials:'omit', redirect:'error',
  }))
})
