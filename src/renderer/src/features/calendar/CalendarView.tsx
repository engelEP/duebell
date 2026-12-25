import { buildMonthEntries } from '@shared/calendar'
import type { Reminder } from '@shared/types'
import { useMemo, useState, type ReactElement } from 'react'
import { MonthCalendar } from '@/components/MonthCalendar'
import { toast } from '@/components/toast'
import { copy } from '@/copy'
import { duebell } from '@/lib/duebell'
import { blankForm, reminderDraftFromForm, type FormState } from '@/lib/form-state'
import { EntityDialog } from '@/features/form/EntityDialog'
import { ReminderEditor, type EditTarget } from '@/features/form/ReminderEditor'

export function CalendarView({
  reminders,
  onError
}: {
  reminders: Reminder[]
  onError: (message: string | null) => void
}): ReactElement {
  const [cursor, setCursor] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  })
  const [newDay, setNewDay] = useState<string | null>(null)
  const [target, setTarget] = useState<EditTarget | null>(null)
  const entries = useMemo(
    () => buildMonthEntries(reminders, cursor.year, cursor.month, new Date()),
    [reminders, cursor.year, cursor.month]
  )

  function shift(delta: number): void {
    setCursor((current) => {
      const next = new Date(current.year, current.month - 1 + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() + 1 }
    })
  }

  async function save(form: FormState): Promise<void> {
    await duebell().reminders.create(reminderDraftFromForm(form))
    onError(null)
    toast.success(copy.toasts.reminderCreated)
  }

  return (
    <>
      <MonthCalendar
        year={cursor.year}
        month={cursor.month}
        entries={entries}
        onPrevious={() => shift(-1)}
        onNext={() => shift(1)}
        onToday={() => {
          const now = new Date()
          setCursor({ year: now.getFullYear(), month: now.getMonth() + 1 })
        }}
        onDayClick={setNewDay}
        onEntryClick={(id, date) => {
          const reminder = reminders.find((item) => item.id === id)
          if (reminder) setTarget({ reminder, date })
        }}
      />
      {newDay ? (
        <EntityDialog
          open
          intent="create"
          title={copy.form.reminderCreate}
          initial={blankForm(newDay)}
          onOpenChange={(open) => {
            if (!open) setNewDay(null)
          }}
          onSubmit={save}
        />
      ) : null}
      {target ? (
        <ReminderEditor target={target} onClose={() => setTarget(null)} onError={onError} />
      ) : null}
    </>
  )
}
