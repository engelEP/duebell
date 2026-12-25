import { errorCodes, ValidationError } from '../errors'
import type { DerivedStatus, Recurrence, ReminderStatus } from '../types'

const SEARCH_DAYS = 366 * 5

// Calendar math uses the local timezone. Occurrence keys are local YYYY-MM-DDTHH:mm values.

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function parseTimeLocal(timeLocal: string): { hours: number; minutes: number } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeLocal)
  if (!match) throw new ValidationError(errorCodes.invalid_time)
  return { hours: Number(match[1]), minutes: Number(match[2]) }
}

export function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return false
  const probe = new Date(year, month - 1, day)
  return probe.getFullYear() === year && probe.getMonth() === month - 1 && probe.getDate() === day
}

export function todayISO(now = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

export function sameCalendarDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

export function clampDay(year: number, month: number, day: number): number {
  return Math.min(day, daysInMonth(year, month))
}

export function addMonthsClamped(
  year: number,
  month: number,
  day: number,
  monthsToAdd: number
): { year: number; month: number; day: number } {
  const zeroBased = month - 1 + monthsToAdd
  const nextYear = year + Math.floor(zeroBased / 12)
  const nextMonthIndex = ((zeroBased % 12) + 12) % 12
  const nextMonth = nextMonthIndex + 1
  return {
    year: nextYear,
    month: nextMonth,
    day: Math.min(day, daysInMonth(nextYear, nextMonth))
  }
}

export function atLocalTime(year: number, month: number, day: number, timeLocal: string): Date {
  const { hours, minutes } = parseTimeLocal(timeLocal)
  return new Date(year, month - 1, day, hours, minutes, 0, 0)
}

export function occurrenceKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function parseOccurrenceKey(key: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(key)
  if (!match) throw new ValidationError(errorCodes.invalid_date)
  return atLocalTime(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    `${match[4]}:${match[5]}`
  )
}

export function remindAt(occurrence: Date, leadHours: number): Date {
  return new Date(occurrence.getTime() - leadHours * 60 * 60 * 1000)
}

// The first slot is the lead time. Later slots step forward until, but not past, the event.
export function dueReminderSlot(
  occurrence: Date,
  leadHours: number,
  repeatMinutes: number,
  lastNotifiedAt: Date | null,
  now: Date
): Date | null {
  const startMs = remindAt(occurrence, leadHours).getTime()
  const nowMs = now.getTime()
  if (nowMs < startMs) return null
  const endMs = occurrence.getTime()
  const step = repeatMinutes > 0 ? repeatMinutes * 60 * 1000 : 0
  let due = startMs
  if (step > 0 && startMs < endMs) {
    const latest = Math.min(nowMs, endMs - 1)
    due = startMs + Math.floor((latest - startMs) / step) * step
  }
  if (lastNotifiedAt && due <= lastNotifiedAt.getTime()) return null
  return new Date(due)
}

function legacyMonthInPhase(
  year: number,
  month: number,
  anchorMonth: number,
  intervalMonths: number
): boolean {
  const diff = year * 12 + (month - 1) - (anchorMonth - 1)
  return diff % intervalMonths === 0
}

// The series starts at anchorYear/anchorMonth and then steps forward by the interval.
// A month before that start is not part of the series.
function monthInPhase(
  year: number,
  month: number,
  anchorYear: number,
  anchorMonth: number,
  intervalMonths: number
): boolean {
  const diff = year * 12 + (month - 1) - (anchorYear * 12 + (anchorMonth - 1))
  return diff >= 0 && diff % intervalMonths === 0
}

export function seriesRecurrence(recurrence: Recurrence, createdAt: Date): Recurrence {
  if (recurrence.kind !== 'everyNMonths' || recurrence.anchorYear != null) return recurrence
  return { ...recurrence, anchorYear: createdAt.getFullYear() }
}

export function occurrenceOnDay(
  recurrence: Recurrence,
  timeLocal: string,
  year: number,
  month: number,
  day: number
): Date | null {
  if (recurrence.kind === 'none') {
    const [eventYear, eventMonth, eventDay] = recurrence.date.split('-').map(Number)
    if (eventYear !== year || eventMonth !== month || eventDay !== day) return null
    return atLocalTime(year, month, day, timeLocal)
  }
  if (recurrence.kind === 'weekly') {
    const occurrence = atLocalTime(year, month, day, timeLocal)
    return recurrence.weekdays.includes(occurrence.getDay()) ? occurrence : null
  }
  if (recurrence.kind === 'everyNMonths') {
    const inPhase =
      recurrence.anchorYear == null
        ? legacyMonthInPhase(year, month, recurrence.anchorMonth, recurrence.intervalMonths)
        : monthInPhase(
            year,
            month,
            recurrence.anchorYear,
            recurrence.anchorMonth,
            recurrence.intervalMonths
          )
    if (!inPhase) return null
    if (clampDay(year, month, recurrence.dayOfMonth) !== day) return null
    return atLocalTime(year, month, day, timeLocal)
  }
  const actualDays = new Set(
    recurrence.daysOfMonth.map((configured) => clampDay(year, month, configured))
  )
  if (!actualDays.has(day)) return null
  return atLocalTime(year, month, day, timeLocal)
}

export function occurrencesInMonth(
  recurrence: Recurrence,
  timeLocal: string,
  year: number,
  month: number
): Date[] {
  const found: Date[] = []
  const total = daysInMonth(year, month)
  for (let day = 1; day <= total; day += 1) {
    const hit = occurrenceOnDay(recurrence, timeLocal, year, month, day)
    if (hit) found.push(hit)
  }
  return found
}

export function nextOccurrence(
  recurrence: Recurrence,
  timeLocal: string,
  after: Date
): Date | null {
  const start = new Date(after.getFullYear(), after.getMonth(), after.getDate())
  for (let index = 0; index < SEARCH_DAYS; index += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    const hit = occurrenceOnDay(
      recurrence,
      timeLocal,
      day.getFullYear(),
      day.getMonth() + 1,
      day.getDate()
    )
    if (hit && hit.getTime() > after.getTime()) return hit
  }
  return null
}

export interface Schedule {
  recurrence: Recurrence
  timeLocal: string
  leadHours: number
  createdAt: Date
  completedThrough: string | null
  skippedDates?: readonly string[]
}

export function scheduleOf(reminder: {
  recurrence: Recurrence
  timeLocal: string
  leadHours: number
  createdAt: string
  completedThrough: string | null
  skippedDates: readonly string[]
}): Schedule {
  return {
    recurrence: seriesRecurrence(reminder.recurrence, new Date(reminder.createdAt)),
    timeLocal: reminder.timeLocal,
    leadHours: reminder.leadHours,
    createdAt: new Date(reminder.createdAt),
    completedThrough: reminder.completedThrough,
    skippedDates: reminder.skippedDates
  }
}

// Recurring dates on earlier calendar days are not part of the schedule.
// The creation day counts even when the event hour has already passed.
// Neither are the days that were changed or skipped on their own.
// A one-shot still counts, including when its date is already in the past.
export function occurrenceCounts(schedule: Schedule, occurrence: Date): boolean {
  if (schedule.recurrence.kind === 'none') return true
  if (schedule.skippedDates?.includes(todayISO(occurrence))) return false
  const created = schedule.createdAt
  const startOfCreationDay = new Date(created.getFullYear(), created.getMonth(), created.getDate())
  return occurrence.getTime() >= startOfCreationDay.getTime()
}

function isOpen(occurrence: Date, schedule: Schedule): boolean {
  if (
    schedule.completedThrough &&
    occurrence.getTime() <= parseOccurrenceKey(schedule.completedThrough).getTime()
  ) {
    return false
  }
  return occurrenceCounts(schedule, occurrence)
}

function searchStart(schedule: Schedule): Date {
  if (schedule.recurrence.kind === 'none') {
    const [year, month, day] = schedule.recurrence.date.split('-').map(Number)
    return new Date(year, month - 1, day)
  }
  const bound = schedule.completedThrough
    ? parseOccurrenceKey(schedule.completedThrough)
    : schedule.createdAt
  return new Date(bound.getFullYear(), bound.getMonth(), bound.getDate())
}

export function cycleOccurrence(schedule: Schedule, now: Date): Date | null {
  const start = searchStart(schedule)
  let latestDue: Date | null = null
  for (let index = 0; index < SEARCH_DAYS; index += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    const occurrence = occurrenceOnDay(
      schedule.recurrence,
      schedule.timeLocal,
      day.getFullYear(),
      day.getMonth() + 1,
      day.getDate()
    )
    if (!occurrence || !isOpen(occurrence, schedule)) continue
    if (remindAt(occurrence, schedule.leadHours).getTime() <= now.getTime()) {
      latestDue = occurrence
      continue
    }
    return latestDue ?? occurrence
  }
  return latestDue
}

// The occurrence a series has on a local day, or null when that day is not part of it.
export function seriesOccurrence(schedule: Schedule, date: string): Date | null {
  if (schedule.recurrence.kind === 'none' || !isRealDate(date)) return null
  const [year, month, day] = date.split('-').map(Number)
  const occurrence = occurrenceOnDay(schedule.recurrence, schedule.timeLocal, year, month, day)
  return occurrence && occurrenceCounts(schedule, occurrence) ? occurrence : null
}

export interface TrackedSchedule extends Schedule {
  paused: boolean
  status: ReminderStatus
  notifiedOccurrence: string | null
  notifiedSlot?: string | null
  repeatMinutes?: number
}

// With a long lead, the reminder window of the next event can open before today's event was announced.
function missedToday(reminder: TrackedSchedule, cycle: Date, now: Date): Date | null {
  const today = occurrenceOnDay(
    reminder.recurrence,
    reminder.timeLocal,
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate()
  )
  if (!today || today.getTime() > now.getTime() || today.getTime() >= cycle.getTime()) return null
  if (!isOpen(today, reminder)) return null
  if (reminder.notifiedOccurrence && reminder.notifiedOccurrence >= occurrenceKey(today))
    return null
  return today
}

// An event that already passed is only announced on its own day. Older ones are skipped.
export function notificationTarget(reminder: TrackedSchedule, now: Date): Date | null {
  if (reminder.paused || reminder.status === 'done') return null
  const cycle = cycleOccurrence(reminder, now)
  if (!cycle) return null
  if (cycle.getTime() < now.getTime() && !sameCalendarDay(cycle, now)) return null
  const missed = missedToday(reminder, cycle, now)
  if (missed) return missed
  const key = occurrenceKey(cycle)
  // Skipping an announced day brings back the event before it, which was announced already.
  if (reminder.notifiedOccurrence && reminder.notifiedOccurrence > key) return null
  if (reminder.notifiedOccurrence === key && !reminder.notifiedSlot) return null
  const lastNotifiedAt =
    reminder.notifiedOccurrence === key && reminder.notifiedSlot
      ? parseOccurrenceKey(reminder.notifiedSlot)
      : null
  const slot = dueReminderSlot(
    cycle,
    reminder.leadHours,
    reminder.repeatMinutes ?? 0,
    lastNotifiedAt,
    now
  )
  return slot ? cycle : null
}

export function deriveStatus(reminder: TrackedSchedule, now: Date): DerivedStatus {
  if (reminder.status === 'done') return 'done'
  const cycle = cycleOccurrence(reminder, now)
  if (reminder.recurrence.kind === 'none' && cycle && now.getTime() >= cycle.getTime())
    return 'done'
  if (cycle && reminder.notifiedOccurrence && reminder.notifiedOccurrence >= occurrenceKey(cycle)) {
    return now.getTime() >= cycle.getTime() ? 'passed' : 'notified'
  }
  return 'pending'
}

export function recurrenceKey(recurrence: Recurrence): string {
  switch (recurrence.kind) {
    case 'none':
      return `none:${recurrence.date}`
    case 'monthly':
      return `monthly:${[...recurrence.daysOfMonth].sort((left, right) => left - right).join(',')}`
    case 'weekly':
      return `weekly:${[...recurrence.weekdays].sort((left, right) => left - right).join(',')}`
    case 'everyNMonths':
      return `every:${recurrence.intervalMonths}:${recurrence.anchorYear ?? 0}:${recurrence.anchorMonth}:${recurrence.dayOfMonth}`
  }
}
