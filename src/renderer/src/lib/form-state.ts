import { todayISO } from '@shared/dates'
import type { Recurrence, Reminder, ReminderDraft } from '@shared/types'
import { parseReminderDraft } from '@shared/validate'

export interface FormState {
  name: string
  note: string
  timeLocal: string
  leadHours: string
  repeatEvery: string
  repeatUnit: 'minutes' | 'hours'
  kind: Recurrence['kind']
  date: string
  daysOfMonth: number[]
  intervalMonths: string
  anchorMonth: string
  anchorYear: string
  dayOfMonth: string
  weekdays: number[]
  paused: boolean
}

export function blankForm(date: string): FormState {
  const [year, month, day] = date.split('-').map(Number)
  const weekday = new Date(year, (month ?? 1) - 1, day ?? 1).getDay()
  return {
    name: '',
    note: '',
    timeLocal: '09:00',
    leadHours: '1',
    repeatEvery: '15',
    repeatUnit: 'minutes',
    kind: 'none',
    date,
    daysOfMonth: [day ?? 1],
    intervalMonths: '2',
    anchorMonth: String(month ?? 1),
    anchorYear: String(year ?? new Date().getFullYear()),
    dayOfMonth: String(day ?? 1),
    weekdays: [weekday],
    paused: false
  }
}

export function formFromReminder(reminder: Reminder, fallbackDate = todayISO()): FormState {
  const base = blankForm(
    reminder.recurrence.kind === 'none' ? reminder.recurrence.date : fallbackDate
  )
  const next: FormState = {
    ...base,
    name: reminder.name,
    note: reminder.note ?? '',
    timeLocal: reminder.timeLocal,
    leadHours: String(reminder.leadHours),
    ...repeatFields(reminder.repeatMinutes),
    kind: reminder.recurrence.kind,
    paused: reminder.paused
  }
  if (reminder.recurrence.kind === 'none') next.date = reminder.recurrence.date
  if (reminder.recurrence.kind === 'monthly')
    next.daysOfMonth = [...reminder.recurrence.daysOfMonth]
  if (reminder.recurrence.kind === 'weekly') next.weekdays = [...reminder.recurrence.weekdays]
  if (reminder.recurrence.kind === 'everyNMonths') {
    next.intervalMonths = String(reminder.recurrence.intervalMonths)
    next.anchorMonth = String(reminder.recurrence.anchorMonth)
    next.anchorYear = String(
      reminder.recurrence.anchorYear ?? new Date(reminder.createdAt).getFullYear()
    )
    next.dayOfMonth = String(reminder.recurrence.dayOfMonth)
  }
  return next
}

// The form for one day of a series: a one-off that starts with the values of the series.
export function formFromOccurrence(series: Reminder, date: string): FormState {
  return { ...formFromReminder(series), kind: 'none', date, paused: false }
}

function whole(value: string): number {
  const trimmed = value.trim()
  if (!trimmed) return 0
  if (!/^\d+$/.test(trimmed)) return Number.NaN
  return Number(trimmed)
}

function repeatFields(minutes: number): Pick<FormState, 'repeatEvery' | 'repeatUnit'> {
  if (minutes > 0 && minutes % 60 === 0)
    return { repeatEvery: String(minutes / 60), repeatUnit: 'hours' }
  return { repeatEvery: String(minutes), repeatUnit: 'minutes' }
}

function repeatMinutesFromForm(form: FormState): number {
  const count = whole(form.repeatEvery)
  return form.repeatUnit === 'hours' ? count * 60 : count
}

function recurrenceFromForm(form: FormState): Recurrence {
  if (form.kind === 'none') return { kind: 'none', date: form.date }
  if (form.kind === 'monthly') return { kind: 'monthly', daysOfMonth: form.daysOfMonth }
  if (form.kind === 'weekly') return { kind: 'weekly', weekdays: form.weekdays }
  return {
    kind: 'everyNMonths',
    intervalMonths: Number(form.intervalMonths),
    anchorMonth: Number(form.anchorMonth),
    anchorYear: Number(form.anchorYear),
    dayOfMonth: Number(form.dayOfMonth)
  }
}

export function reminderDraftFromForm(form: FormState): ReminderDraft {
  return parseReminderDraft({
    name: form.name,
    note: form.note,
    timeLocal: form.timeLocal,
    leadHours: whole(form.leadHours),
    repeatMinutes: repeatMinutesFromForm(form),
    recurrence: recurrenceFromForm(form),
    paused: form.paused
  })
}
