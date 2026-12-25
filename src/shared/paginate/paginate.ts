export const PAGE_SIZE = 10

export interface PageResult<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
}

export function pageWindow(
  total: number,
  page: number,
  pageSize: number
): { page: number; offset: number } {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const current = total === 0 ? 1 : Math.min(Math.max(1, Math.floor(page)), pageCount)
  return { page: current, offset: (current - 1) * pageSize }
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): PageResult<T> {
  const bounds = pageWindow(items.length, page, pageSize)
  return {
    items: items.slice(bounds.offset, bounds.offset + pageSize),
    page: bounds.page,
    pageSize,
    total: items.length
  }
}
