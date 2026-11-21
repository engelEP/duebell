import { cycleOccurrence, deriveStatus, scheduleOf } from '../dates'
import type { DerivedStatus, Reminder } from '../types'

export type ReminderFilter = 'all' | 'pending' | 'notified' | 'passed' | 'done' | 'paused'

export function reminderVisibleStatus(reminder: Reminder, now: Date): DerivedStatus | 'paused' {
  if (reminder.paused) return 'paused'
  return deriveStatus(
    {
      ...scheduleOf(reminder),
      paused: reminder.paused,
      status: reminder.status,
      notifiedOccurrence: reminder.notifiedOccurrence
    },
    now
  )
}

function sameCalendarDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

function occursToday(reminder: Reminder, now: Date): boolean {
  const schedule = scheduleOf(reminder)
  const cycle = cycleOccurrence(schedule, now)
  if (cycle) return sameCalendarDay(cycle, now)
  if (schedule.recurrence.kind !== 'none') return false
  const [year, month, day] = schedule.recurrence.date.split('-').map(Number)
  return year === now.getFullYear() && month === now.getMonth() + 1 && day === now.getDate()
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')
}

function matchesQuery(reminder: Reminder, query: string): boolean {
  const needle = fold(query.trim())
  if (!needle) return true
  return fold(reminder.name).includes(needle) || fold(reminder.note ?? '').includes(needle)
}

export function orderedReminders(
  reminders: readonly Reminder[],
  filter: ReminderFilter,
  now: Date,
  query: string
): Reminder[] {
  return reminders
    .filter((reminder) => {
      if (!matchesQuery(reminder, query)) return false
      if (filter === 'paused') return reminder.paused
      if (!occursToday(reminder, now)) return false
      if (filter === 'all') return true
      if (reminder.paused) return false
      return reminderVisibleStatus(reminder, now) === filter
    })
    .sort((left, right) => {
      const byUpdate = right.updatedAt.localeCompare(left.updatedAt)
      if (byUpdate !== 0) return byUpdate
      return left.name.localeCompare(right.name, 'es', { sensitivity: 'accent' })
    })
}
