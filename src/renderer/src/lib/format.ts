import { cycleOccurrence, pad2, scheduleOf } from '@shared/dates'
import { reminderVisibleStatus } from '@shared/reminders'
import type { DerivedStatus, Recurrence, Reminder } from '@shared/types'
import { copy } from '@/copy'

export function formatLead(hours: number): string {
  if (hours <= 0) return copy.recurrence.atTime
  return copy.recurrence.hour(hours)
}

export function formatRepeat(minutes: number): string {
  if (minutes <= 0) return copy.recurrence.repeatOnce
  if (minutes % 60 === 0) return copy.recurrence.repeatHours(minutes / 60)
  return copy.recurrence.repeatMinutes(minutes)
}

export function formatRecurrence(recurrence: Recurrence): string {
  switch (recurrence.kind) {
    case 'none':
      return copy.recurrence.none(formatDay(recurrence.date))
    case 'monthly':
      return copy.recurrence.monthly(recurrence.daysOfMonth.join(', '))
    case 'everyNMonths':
      return copy.recurrence.everyNMonths(
        recurrence.intervalMonths,
        recurrence.dayOfMonth,
        copy.months[recurrence.anchorMonth - 1] ?? '',
        recurrence.anchorYear
      )
    case 'weekly': {
      const names = [...recurrence.weekdays]
        .sort((left, right) => (left === 0 ? 7 : left) - (right === 0 ? 7 : right))
        .map((day) => copy.weekdays.find((item) => item.value === day)?.long ?? String(day))
      return copy.recurrence.weekly(names.join(', '))
    }
  }
}

export function formatDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return `${day} de ${copy.months[month - 1]} de ${year}`
}

export function formatStampOfEvent(reminder: Reminder): string {
  const { recurrence, timeLocal } = reminder
  return recurrence.kind === 'none' ? `${formatDay(recurrence.date)} · ${timeLocal}` : timeLocal
}

export function formatStamp(iso: string): string {
  const date = new Date(iso)
  const month = copy.months[date.getMonth()] ?? ''
  return `${date.getDate()} de ${month} · ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function formatNext(reminder: Reminder, now: Date): string {
  const cycle = cycleOccurrence(scheduleOf(reminder), now)
  if (!cycle) return copy.recurrence.noneDate
  const time = `${pad2(cycle.getHours())}:${pad2(cycle.getMinutes())}`
  return `${cycle.getDate()} de ${copy.months[cycle.getMonth()]} · ${time}`
}

export function monthTitle(year: number, month: number): string {
  const name = copy.months[month - 1] ?? ''
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`
}

export function visibleStatus(reminder: Reminder, now: Date): DerivedStatus | 'paused' {
  return reminderVisibleStatus(reminder, now)
}
