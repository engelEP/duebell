import type { Settings } from '@shared/types'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { copy } from '@/copy'
import { duebell, errorText } from '@/lib/duebell'

type Pending =
  | { type: 'backup' }
  | { type: 'reset' }
  | { type: 'restore'; reminderCount: number; templateCount: number; exportedAt: string }

function confirmDetails(pending: Pending): { title: string; body: string; confirmLabel: string; destructive: boolean } {
  switch (pending.type) {
    case 'backup':
      return {
        title: copy.confirm.backupTitle,
        body: copy.confirm.backupBody,
        confirmLabel: copy.confirm.backup,
        destructive: false
      }
    case 'reset':
      return {
        title: copy.confirm.resetTitle,
        body: copy.confirm.resetBody,
        confirmLabel: copy.confirm.reset,
        destructive: true
      }
    case 'restore':
      return {
        title: copy.confirm.restoreTitle,
        body: copy.confirm.restoreBody(
          pending.reminderCount,
          pending.templateCount,
          formatStamp(pending.exportedAt)
        ),
        confirmLabel: copy.confirm.restore,
        destructive: true
      }
  }
}

function formatStamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('es', { dateStyle: 'long', timeStyle: 'short' }).format(date)
}

export function SettingsView({
  settings,
  onOpenAtLogin,
  onError
}: {
  settings: Settings
  onOpenAtLogin: (value: boolean) => void
  onError: (message: string | null) => void
}): ReactElement {
  const [nextValue, setNextValue] = useState<boolean | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const confirmed = useRef(false)
  const actionRef = useRef(false)
  const locked = busy || pending !== null || nextValue !== null
  const enabling = nextValue === true
  const details = pending ? confirmDetails(pending) : null

  useEffect(() => {
    return () => {
      if (confirmed.current) return
      void duebell().settings.cancelRestore().catch(() => undefined)
    }
  }, [])

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true)
    try {
      await action()
    } catch (caught: unknown) {
      toast.error(errorText(caught))
    } finally {
      actionRef.current = false
      confirmed.current = false
      setBusy(false)
    }
  }

  function pickRestore(): void {
    if (locked || actionRef.current) return
    actionRef.current = true
    void run(async () => {
      const result = await duebell().settings.prepareRestore()
      if (result.status === 'cancelled') return
      onError(null)
      setPending({
        type: 'restore',
        reminderCount: result.reminderCount,
        templateCount: result.templateCount,
        exportedAt: result.exportedAt
      })
    })
  }

  function confirmPending(): void {
    if (actionRef.current) return
    if (nextValue !== null) {
      const value = nextValue
      setNextValue(null)
      onOpenAtLogin(value)
      return
    }
    if (!pending) return
    actionRef.current = true
    const current = pending
    if (current.type === 'restore') confirmed.current = true
    setPending(null)
    if (current.type === 'backup') {
      void run(async () => {
        const result = await duebell().settings.backup()
        if (result.status === 'cancelled') return
        onError(null)
        toast.success(copy.settings.backupSaved(result.fileName))
      })
      return
    }
    if (current.type === 'reset') {
      void run(async () => {
        await duebell().settings.resetData()
        onError(null)
        toast.success(copy.settings.resetDone)
      })
      return
    }
    void run(async () => {
      const result = await duebell().settings.applyRestore()
      onError(null)
      toast.success(copy.settings.restored(result.reminderCount, result.templateCount))
    })
  }

  return (
    <div className="grid w-full max-w-xl gap-4">
      <section className="rounded-lg border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label htmlFor="open-at-login">{copy.settings.openAtLogin}</Label>
          <Switch
            id="open-at-login"
            checked={settings.openAtLogin}
            disabled={locked}
            onCheckedChange={(checked) => setNextValue(checked === true)}
          />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{copy.settings.openAtLoginHelp}</p>
      </section>
      <section className="rounded-lg border bg-card p-4 sm:p-5" aria-busy={busy}>
        <h2 className="text-sm font-medium">{copy.settings.dataTitle}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{copy.settings.dataHelp}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" disabled={locked} onClick={() => setPending({ type: 'backup' })}>
            {copy.settings.backup}
          </Button>
          <Button type="button" variant="outline" disabled={locked} onClick={pickRestore}>
            {copy.settings.restore}
          </Button>
        </div>
        <div className="mt-5 border-t pt-4">
          <p className="text-sm text-muted-foreground">{copy.settings.resetHelp}</p>
          <Button
            type="button"
            variant="destructive"
            className="mt-3"
            disabled={locked}
            onClick={() => setPending({ type: 'reset' })}
          >
            {copy.settings.reset}
          </Button>
        </div>
      </section>
      <ConfirmDialog
        open={nextValue !== null || pending !== null}
        title={
          nextValue !== null
            ? enabling
              ? copy.confirm.loginOnTitle
              : copy.confirm.loginOffTitle
            : (details?.title ?? '')
        }
        body={
          nextValue !== null
            ? enabling
              ? copy.confirm.loginOnBody
              : copy.confirm.loginOffBody
            : (details?.body ?? '')
        }
        confirmLabel={
          nextValue !== null ? (enabling ? copy.confirm.loginOn : copy.confirm.loginOff) : (details?.confirmLabel ?? '')
        }
        destructive={nextValue !== null ? false : (details?.destructive ?? false)}
        onOpenChange={(open) => {
          if (open) return
          const shouldCancel = pending?.type === 'restore' && !confirmed.current
          setPending(null)
          setNextValue(null)
          if (shouldCancel) void duebell().settings.cancelRestore().catch(() => undefined)
        }}
        onConfirm={confirmPending}
      />
    </div>
  )
}
