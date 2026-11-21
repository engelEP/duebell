export const reminderStatus = {
  pending: 'pending',
  notified: 'notified',
  done: 'done'
} as const

export type ReminderStatus = (typeof reminderStatus)[keyof typeof reminderStatus]
export type DerivedStatus = ReminderStatus | 'passed'

export function isReminderStatus(value: string): value is ReminderStatus {
  return value === reminderStatus.pending || value === reminderStatus.notified || value === reminderStatus.done
}

export type Recurrence =
  | { kind: 'none'; date: string }
  | { kind: 'monthly'; daysOfMonth: number[] }
  | { kind: 'everyNMonths'; intervalMonths: number; anchorMonth: number; anchorYear?: number; dayOfMonth: number }
  | { kind: 'weekly'; weekdays: number[] }

export interface ReminderContent {
  name: string
  note: string | null
  timeLocal: string
  leadHours: number
  repeatMinutes: number
  recurrence: Recurrence
}

export interface ReminderDraft extends ReminderContent {
  paused: boolean
}

export type TemplateDraft = ReminderContent

export interface Reminder extends ReminderDraft {
  id: string
  status: ReminderStatus
  notifiedOccurrence: string | null
  notifiedSlot: string | null
  completedThrough: string | null
  templateId: string | null
  createdAt: string
  updatedAt: string
}

export interface Template extends TemplateDraft {
  id: string
  createdAt: string
  updatedAt: string
}

export interface Settings {
  openAtLogin: boolean
}
