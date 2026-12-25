import {
  cycleOccurrence,
  daysInMonth,
  occurrenceCounts,
  occurrenceKey,
  occurrenceOnDay,
  pad2,
  parseOccurrenceKey,
  scheduleOf
} from '../dates'
import type { Reminder } from '../types'

export type EntryTone = 'pending' | 'notified' | 'passed' | 'done'

export interface MonthEntry {
  id: string
  name: string
  time: string
  tone: EntryTone
  // The day of the series this entry replaces, if any.
  movedFrom: string | null
}

export function entryTone(reminder: Reminder, key: string, now: Date): EntryTone {
  if (reminder.status === 'done') return 'done'
  if (reminder.completedThrough && key <= reminder.completedThrough) return 'done'
  const elapsed = now.getTime() >= parseOccurrenceKey(key).getTime()
  if (reminder.recurrence.kind === 'none') {
    if (elapsed) return 'done'
    return reminder.notifiedOccurrence === key ? 'notified' : 'pending'
  }
  if (elapsed) {
    const cycle = cycleOccurrence(scheduleOf(reminder), now)
    if (cycle && occurrenceKey(cycle) === key) return 'passed'
    return 'done'
  }
  if (reminder.notifiedOccurrence === key) return 'notified'
  return 'pending'
}

export function buildMonthEntries(
  reminders: Reminder[],
  year: number,
  month: number,
  now: Date = new Date()
): Record<string, MonthEntry[]> {
  const byDay: Record<string, MonthEntry[]> = {}
  const total = daysInMonth(year, month)
  for (const reminder of reminders) {
    if (reminder.paused) continue
    const schedule = scheduleOf(reminder)
    for (let day = 1; day <= total; day += 1) {
      const occurrence = occurrenceOnDay(schedule.recurrence, schedule.timeLocal, year, month, day)
      if (!occurrence || !occurrenceCounts(schedule, occurrence)) continue
      const key = occurrenceKey(occurrence)
      const iso = `${year}-${pad2(month)}-${pad2(day)}`
      const entry: MonthEntry = {
        id: reminder.id,
        name: reminder.name,
        time: reminder.timeLocal,
        tone: entryTone(reminder, key, now),
        movedFrom: reminder.seriesDate
      }
      byDay[iso] = [...(byDay[iso] ?? []), entry]
    }
  }
  for (const iso of Object.keys(byDay)) {
    byDay[iso]?.sort(
      (left, right) =>
        left.time.localeCompare(right.time) || left.name.localeCompare(right.name, 'es')
    )
  }
  return byDay
}
