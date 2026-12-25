import type { PageResult } from '@shared/paginate'
import { useEffect, useRef, useState } from 'react'
import { duebell, errorText } from '@/lib/duebell'

export function useServerPage<T>(
  page: number,
  setPage: (page: number) => void,
  queryKey: string,
  load: (page: number) => Promise<PageResult<T>>,
  onError: (message: string | null) => void
): PageResult<T> | null {
  const [result, setResult] = useState<PageResult<T> | null>(null)
  const request = useRef(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let active = true
    const pull = (generation: number, clear: boolean): void => {
      if (clear) setResult(null)
      void loadRef
        .current(page)
        .then((next) => {
          if (!active || generation !== request.current) return
          setPage(next.page)
          setResult(next)
          onError(null)
        })
        .catch((error: unknown) => {
          if (!active || generation !== request.current) return
          onError(errorText(error))
        })
    }
    pull(++request.current, true)
    const stop = duebell().reminders.onChanged(() => {
      pull(++request.current, false)
    })
    return () => {
      active = false
      stop()
    }
  }, [page, queryKey, setPage, onError])

  return result
}
