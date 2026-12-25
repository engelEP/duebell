import type { ReactElement } from 'react'
import { copy } from '@/copy'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  destructive = false,
  className,
  overlayClassName,
  onOpenChange,
  onConfirm
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  destructive?: boolean
  className?: string
  overlayClassName?: string
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={copy.actions.close}
        className={className}
        overlayClassName={overlayClassName}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {copy.confirm.cancel}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
