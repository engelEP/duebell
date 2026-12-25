import type { ReactElement } from 'react'
import { copy } from '@/copy'
import { Button } from '@/components/ui/button'

export function Pagination({
  page,
  total,
  pageSize,
  onPageChange
}: {
  page: number
  total: number
  pageSize: number
  onPageChange: (page: number) => void
}): ReactElement | null {
  if (pageSize < 1) return null
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const start = (page - 1) * pageSize + 1
  const end = Math.min(total, page * pageSize)
  return (
    <nav
      aria-label={copy.pagination.label}
      className="flex shrink-0 flex-wrap items-center justify-between gap-3"
    >
      <p className="text-sm text-muted-foreground">{copy.pagination.range(start, end, total)}</p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={copy.pagination.previous}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {copy.pagination.previous}
        </Button>
        <span className="text-sm">{copy.pagination.page(page, pageCount)}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={copy.pagination.next}
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          {copy.pagination.next}
        </Button>
      </div>
    </nav>
  )
}
