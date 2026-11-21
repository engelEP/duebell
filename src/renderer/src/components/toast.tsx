import { X } from 'lucide-react'
import { useSyncExternalStore, type ReactElement } from 'react'
import { copy } from '@/copy'
import { cn } from '@/lib/utils'

const DURATION_MS = 3000
const EXIT_MS = 320

type Tone = 'success' | 'error'

type ToastItem = {
  id: number
  tone: Tone
  message: string
  leaving: boolean
}

type ToastOptions = {
  persist?: boolean
}

let items: ToastItem[] = []
let sequence = 0
const timers = new Map<number, number>()
const listeners = new Set<() => void>()

function publish(): void {
  for (const listener of listeners) listener()
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function remove(id: number): void {
  if (!items.some((item) => item.id === id)) return
  items = items.filter((item) => item.id !== id)
  publish()
}

function dismiss(id: number): void {
  const current = items.find((item) => item.id === id)
  if (!current || current.leaving) return
  const timer = timers.get(id)
  if (timer !== undefined) window.clearTimeout(timer)
  timers.delete(id)
  if (reducedMotion()) {
    remove(id)
    return
  }
  items = items.map((item) => (item.id === id ? { ...item, leaving: true } : item))
  publish()
  window.setTimeout(() => remove(id), EXIT_MS)
}

function show(tone: Tone, message: string, persist: boolean): void {
  const id = ++sequence
  items = [{ id, tone, message, leaving: false }, ...items]
  publish()
  if (persist) return
  timers.set(
    id,
    window.setTimeout(() => dismiss(id), DURATION_MS)
  )
}

export const toast = {
  success(message: string): void {
    show('success', message, false)
  },
  error(message: string, options?: ToastOptions): void {
    show('error', message, options?.persist === true)
  },
  dismiss
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function snapshot(): readonly ToastItem[] {
  return items
}

export function Toaster(): ReactElement | null {
  const list = useSyncExternalStore(subscribe, snapshot, snapshot)
  if (list.length === 0) return null
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col-reverse gap-2">
      {list.map((item) => (
        <div
          key={item.id}
          role={item.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto relative overflow-hidden rounded-md border bg-card p-4 pr-10 text-sm text-card-foreground shadow-lg',
            item.leaving ? 'toast-out' : 'toast-in',
            item.tone === 'error' ? 'border-destructive/30' : 'border-border'
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'absolute inset-y-0 left-0 w-1',
              item.tone === 'error' ? 'bg-destructive' : 'bg-primary'
            )}
          />
          <p className="break-words pl-2">{item.message}</p>
          <button
            type="button"
            className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={copy.actions.close}
            onClick={() => dismiss(item.id)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  )
}
