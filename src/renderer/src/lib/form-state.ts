import { todayISO } from '@shared/dates'
import type { Recurrence, Reminder, ReminderContent, ReminderDraft, Template, TemplateDraft } from '@shared/types'
import { parseReminderDraft, parseTemplateDraft } from '@shared/validate'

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

function formFromContent(content: ReminderContent, fallbackDate: string, paused: boolean): FormState {
  const base = blankForm(content.recurrence.kind === 'none' ? content.recurrence.date : fallbackDate)
  const next: FormState = {
    ...base,
    name: content.name,
    note: content.note ?? '',
    timeLocal: content.timeLocal,
    leadHours: String(content.leadHours),
    ...repeatFields(content.repeatMinutes),
    kind: content.recurrence.kind,
    paused
  }
  if (content.recurrence.kind === 'none') next.date = content.recurrence.date
  if (content.recurrence.kind === 'monthly') next.daysOfMonth = [...content.recurrence.daysOfMonth]
  if (content.recurrence.kind === 'weekly') next.weekdays = [...content.recurrence.weekdays]
  if (content.recurrence.kind === 'everyNMonths') {
    next.intervalMonths = String(content.recurrence.intervalMonths)
    next.anchorMonth = String(content.recurrence.anchorMonth)
    next.anchorYear = String(content.recurrence.anchorYear ?? next.anchorYear)
    next.dayOfMonth = String(content.recurrence.dayOfMonth)
  }
  return next
}

export function formFromReminder(reminder: Reminder, fallbackDate = todayISO()): FormState {
  const form = formFromContent(reminder, fallbackDate, reminder.paused)
  if (reminder.recurrence.kind === 'everyNMonths' && reminder.recurrence.anchorYear == null) {
    form.anchorYear = String(new Date(reminder.createdAt).getFullYear())
  }
  return form
}

export function formFromTemplate(template: Template, fallbackDate = todayISO()): FormState {
  const form = formFromContent(template, fallbackDate, false)
  if (template.recurrence.kind === 'everyNMonths' && template.recurrence.anchorYear == null) {
    form.anchorYear = String(new Date(template.createdAt).getFullYear())
  }
  return form
}

function whole(value: string): number {
  const trimmed = value.trim()
  if (!trimmed) return 0
  if (!/^\d+$/.test(trimmed)) return Number.NaN
  return Number(trimmed)
}

function repeatFields(minutes: number): Pick<FormState, 'repeatEvery' | 'repeatUnit'> {
  if (minutes > 0 && minutes % 60 === 0) return { repeatEvery: String(minutes / 60), repeatUnit: 'hours' }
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

function payload(form: FormState, paused: boolean): unknown {
  return {
    name: form.name,
    note: form.note,
    timeLocal: form.timeLocal,
    leadHours: whole(form.leadHours),
    repeatMinutes: repeatMinutesFromForm(form),
    recurrence: recurrenceFromForm(form),
    paused
  }
}

export function reminderDraftFromForm(form: FormState): ReminderDraft {
  return parseReminderDraft(payload(form, form.paused))
}

export function templateDraftFromForm(form: FormState): TemplateDraft {
  return parseTemplateDraft(payload(form, false))
}
