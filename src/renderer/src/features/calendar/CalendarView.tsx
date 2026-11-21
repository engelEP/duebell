import { buildMonthEntries } from '@shared/calendar'
import { todayISO } from '@shared/dates'
import type { Reminder } from '@shared/types'
import { useMemo, useState, type ReactElement } from 'react'
import { MonthCalendar } from '@/components/MonthCalendar'
import { toast } from '@/components/toast'
import { copy } from '@/copy'
import { duebell } from '@/lib/duebell'
import { blankForm, formFromReminder, reminderDraftFromForm, type FormState } from '@/lib/form-state'
import { EntityDialog } from '@/features/form/EntityDialog'

export function CalendarView({
  reminders,
  onError
}: {
  reminders: Reminder[]
  onError: (message: string | null) => void
}): ReactElement {
  const today = todayISO()
  const [cursor, setCursor] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  })
  const [session, setSession] = useState<{ key: string; title: string; initial: FormState; id?: string } | null>(null)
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
    const draft = reminderDraftFromForm(form)
    const editing = session?.id
    if (editing) await duebell().reminders.update(editing, draft)
    else await duebell().reminders.create(draft)
    onError(null)
    toast.success(editing ? copy.toasts.reminderUpdated : copy.toasts.reminderCreated)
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
        onDayClick={(iso) =>
          setSession({
            key: `day-${iso}-${Date.now()}`,
            title: copy.form.reminderCreate,
            initial: blankForm(iso)
          })
        }
        onEntryClick={(id) => {
          const reminder = reminders.find((item) => item.id === id)
          if (!reminder) return
          setSession({
            key: `edit-${id}-${Date.now()}`,
            title: copy.form.reminderEdit,
            initial: formFromReminder(reminder, today),
            id
          })
        }}
      />
      {session ? (
        <EntityDialog
          key={session.key}
          open
          mode="reminder"
          intent={session.id ? 'edit' : 'create'}
          title={session.title}
          initial={session.initial}
          onOpenChange={(open) => {
            if (!open) setSession(null)
          }}
          onSubmit={save}
        />
      ) : null}
    </>
  )
}
