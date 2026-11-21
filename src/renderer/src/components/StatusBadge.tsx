import type { DerivedStatus } from '@shared/types'
import type { ReactElement } from 'react'
import { copy } from '@/copy'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const tones: Record<DerivedStatus | 'paused', string> = {
  pending: 'border-transparent bg-amber-100 text-amber-950',
  notified: 'border-transparent bg-sky-100 text-sky-950',
  passed: 'border-transparent bg-violet-100 text-violet-950',
  done: 'border-transparent bg-emerald-100 text-emerald-950',
  paused: 'border-transparent bg-stone-200 text-stone-700'
}

export function StatusBadge({ status }: { status: DerivedStatus | 'paused' }): ReactElement {
  return <Badge className={cn('hover:bg-inherit', tones[status])}>{copy.status[status]}</Badge>
}
