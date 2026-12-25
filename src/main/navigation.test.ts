import { describe, expect, it } from 'vitest'
import { allowsNavigation, rendererDevUrl } from './navigation'

describe('rendererDevUrl', () => {
  it('ignores the environment when the app is packaged', () => {
    expect(rendererDevUrl(true, 'http://localhost:5173/')).toBeUndefined()
  })

  it('accepts a loopback renderer and rejects anything else', () => {
    expect(rendererDevUrl(false, 'http://localhost:5173/')).toBe('http://localhost:5173/')
    expect(rendererDevUrl(false, 'http://127.0.0.1:5173/index.html')).toBe(
      'http://127.0.0.1:5173/index.html'
    )
    expect(rendererDevUrl(false, 'https://example.com')).toBeUndefined()
    expect(rendererDevUrl(false, 'file:///tmp/index.html')).toBeUndefined()
    expect(rendererDevUrl(false, 'not a url')).toBeUndefined()
  })
})

describe('allowsNavigation', () => {
  it('allows only the dev renderer origin', () => {
    expect(allowsNavigation('http://localhost:5173/', 'http://localhost:5173/index.html')).toBe(
      true
    )
    expect(allowsNavigation('http://localhost:5173/', 'https://example.com')).toBe(false)
    expect(allowsNavigation(undefined, 'http://localhost:5173/')).toBe(false)
  })
})
