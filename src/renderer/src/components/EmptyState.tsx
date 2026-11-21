import type { ReactElement, ReactNode } from 'react'

export function EmptyState({
  title,
  body,
  action
}: {
  title: string
  body: string
  action?: ReactNode
}): ReactElement {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-card px-6 py-10">
      <h2 className="text-lg font-medium">{title}</h2>
      <p className="max-w-lg text-sm text-muted-foreground">{body}</p>
      {action}
    </div>
  )
}
