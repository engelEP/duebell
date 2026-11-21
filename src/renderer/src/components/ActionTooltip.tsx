import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function ActionTooltip({
  label,
  children
}: {
  label: string
  children: ReactElement<{ disabled?: boolean }>
}): ReactElement {
  const disabled = Boolean(children.props.disabled)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {disabled ? (
          <span className="inline-flex" tabIndex={0} aria-label={label}>
            {children}
          </span>
        ) : (
          children
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
