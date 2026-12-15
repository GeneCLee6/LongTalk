// ?lang= in the address (owner, 2026-12-14): forces the language on load and saves it as the choice,
// so a portfolio link can open LongTalk in English whatever the browser says.
import { afterEach, describe, expect, it, vi } from 'vitest'

async function freshAt(url: string) {
  window.history.replaceState(null, '', url)
  vi.resetModules()
  return import('../../src/strings.ts')
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.resetModules()
  localStorage.clear()
})

describe('?lang= in the address', () => {
  it('wins over the saved choice and the browser, and is saved', async () => {
    localStorage.setItem('longtalk.locale', 'zh-TW')
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-TW'])
    const module = await freshAt('/?lang=en')
    expect(module.getLocale()).toBe('en')
    expect(localStorage.getItem('longtalk.locale')).toBe('en')
    expect(document.documentElement.lang).toBe('en')

    const again = await freshAt('/r/abc?lang=zh-TW')
    expect(again.getLocale()).toBe('zh-TW')
  })

  it('ignores a value that is not a language LongTalk speaks', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-AU'])
    const module = await freshAt('/?lang=fr')
    expect(module.getLocale()).toBe('en')
    expect(localStorage.getItem('longtalk.locale')).toBeNull()
  })
})
