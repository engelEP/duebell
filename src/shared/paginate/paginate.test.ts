import { describe, expect, it } from 'vitest'
import { paginate } from './paginate'

const items = ['a', 'b', 'c', 'd', 'e']

describe('paginate', () => {
  it('returns the first page', () => {
    expect(paginate(items, 1, 2)).toEqual({ items: ['a', 'b'], page: 1, pageSize: 2, total: 5 })
  })

  it('returns a short last page', () => {
    expect(paginate(items, 3, 2)).toEqual({ items: ['e'], page: 3, pageSize: 2, total: 5 })
  })

  it('clamps a page below 1', () => {
    expect(paginate(items, 0, 2).page).toBe(1)
    expect(paginate(items, 0, 2).items).toEqual(['a', 'b'])
  })

  it('clamps a page past the end', () => {
    expect(paginate(items, 9, 2)).toEqual({ items: ['e'], page: 3, pageSize: 2, total: 5 })
  })

  it('keeps an empty list on page 1', () => {
    expect(paginate([], 4, 10)).toEqual({ items: [], page: 1, pageSize: 10, total: 0 })
  })

  it('fills a page that lands on an exact multiple', () => {
    expect(paginate(['a', 'b', 'c', 'd'], 2, 2)).toEqual({
      items: ['c', 'd'],
      page: 2,
      pageSize: 2,
      total: 4
    })
  })
})
