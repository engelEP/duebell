import type { Reminder } from '@shared/types'
import { useEffect, useState, type ReactElement } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { copy } from '@/copy'
import { EntityDialog } from '@/features/form/EntityDialog'
import { duebell, errorText } from '@/lib/duebell'
import {
  formFromOccurrence,
  formFromReminder,
  reminderDraftFromForm,
  type FormState
} from '@/lib/form-state'
import { formatDay, formatStampOfEvent } from '@/lib/format'

export interface EditTarget {
  reminder: Reminder
  // The day that was picked. Null edits the reminder without asking about a single day.
  date: string | null
}

type Step = 'choose' | 'occurrence' | 'skip' | 'reminder'

export function ReminderEditor({
  target: { reminder, date },
  onClose,
  onSaved,
  onError
}: {
  target: EditTarget
  onClose: () => void
  onSaved?: () => void
  onError: (message: string | null) => void
}): ReactElement {
  const recurring = reminder.recurrence.kind !== 'none'
  const [step, setStep] = useState<Step>(recurring && date ? 'choose' : 'reminder')
  const [busy, setBusy] = useState(false)

  function finish(message: string): void {
    onError(null)
    onSaved?.()
    toast.success(message)
  }

  async function skip(day: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      await duebell().reminders.skipOccurrence(reminder.id, day)
      finish(copy.toasts.occurrenceSkipped)
    } catch (caught) {
      toast.error(errorText(caught))
    }
    onClose()
  }

  if (step === 'choose' && date) {
    return (
      <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
        <DialogContent closeLabel={copy.actions.close}>
          <DialogHeader>
            <DialogTitle>{copy.occurrence.chooseTitle}</DialogTitle>
            <DialogDescription>
              {copy.occurrence.chooseBody(reminder.name, formatDay(date))}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Button type="button" onClick={() => setStep('occurrence')}>
              {copy.occurrence.editOne}
            </Button>
            <Button type="button" variant="outline" onClick={() => setStep('reminder')}>
              {copy.occurrence.editSeries}
            </Button>
            <Button type="button" variant="outline" onClick={() => setStep('skip')}>
              {copy.occurrence.skipOne}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  if (step === 'skip' && date) {
    return (
      <ConfirmDialog
        open
        title={copy.confirm.skipTitle}
        body={copy.confirm.skipBody(reminder.name, formatDay(date))}
        confirmLabel={copy.confirm.skip}
        onOpenChange={(open) => (open ? undefined : onClose())}
        onConfirm={() => void skip(date)}
      />
    )
  }

  if (step === 'occurrence' && date) {
    return (
      <EntityDialog
        key="occurrence"
        open
        intent="occurrence"
        title={copy.form.occurrenceEdit}
        help={copy.form.occurrenceHelp(formatDay(date))}
        initial={formFromOccurrence(reminder, date)}
        onOpenChange={(open) => (open ? undefined : onClose())}
        onSubmit={async (form: FormState) => {
          await duebell().reminders.editOccurrence(reminder.id, date, reminderDraftFromForm(form))
          finish(copy.toasts.occurrenceUpdated)
        }}
      />
    )
  }

  return (
    <EntityDialog
      key="reminder"
      open
      intent={recurring ? 'series' : 'edit'}
      title={recurring ? copy.form.seriesEdit : copy.form.reminderEdit}
      help={reminder.seriesDate ? copy.form.changedHelp(formatDay(reminder.seriesDate)) : undefined}
      initial={formFromReminder(reminder)}
      onOpenChange={(open) => (open ? undefined : onClose())}
      onSubmit={async (form: FormState) => {
        await duebell().reminders.update(reminder.id, reminderDraftFromForm(form))
        finish(copy.toasts.reminderUpdated)
      }}
    >
      {reminder.skippedDates.length > 0 ? <ChangedDays series={reminder} /> : null}
    </EntityDialog>
  )
}

// The days of a series that were changed or skipped, with a way to bring each one back.
function ChangedDays({ series }: { series: Reminder }): ReactElement | null {
  const [days, setDays] = useState(series.skippedDates)
  const [replacements, setReplacements] = useState<Reminder[]>([])
  const [restoring, setRestoring] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void duebell()
      .reminders.list()
      .then((all) => {
        if (active) setReplacements(all.filter((item) => item.seriesId === series.id))
      })
      .catch((caught: unknown) => toast.error(errorText(caught)))
    return () => {
      active = false
    }
  }, [series.id])

  async function restore(day: string): Promise<void> {
    try {
      const next = await duebell().reminders.restoreOccurrence(series.id, day)
      setDays(next.skippedDates)
      toast.success(copy.toasts.occurrenceRestored)
    } catch (caught) {
      toast.error(errorText(caught))
    }
  }

  if (days.length === 0) return null
  return (
    <section className="grid gap-2 rounded-md border px-3 py-2">
      <h3 className="text-sm font-medium">{copy.occurrence.changedTitle}</h3>
      <ul className="grid gap-1">
        {days.map((day) => {
          const replacement = replacements.find((item) => item.seriesDate === day)
          return (
            <li key={day} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                {replacement
                  ? copy.occurrence.changedDay(formatDay(day), formatStampOfEvent(replacement))
                  : copy.occurrence.skippedDay(formatDay(day))}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={copy.occurrence.restoreLabel(formatDay(day))}
                onClick={() => setRestoring(day)}
              >
                {copy.occurrence.restore}
              </Button>
            </li>
          )
        })}
      </ul>
      <ConfirmDialog
        open={restoring !== null}
        title={copy.confirm.restoreDayTitle}
        body={restoring ? copy.confirm.restoreDayBody(formatDay(restoring)) : ''}
        confirmLabel={copy.occurrence.restore}
        className="z-[70]"
        overlayClassName="z-[70]"
        onOpenChange={(open) => {
          if (!open) setRestoring(null)
        }}
        onConfirm={() => {
          const day = restoring
          setRestoring(null)
          if (day) void restore(day)
        }}
      />
    </section>
  )
}
