export const reminderStatus = {
  pending: 'pending',
  notified: 'notified',
  done: 'done'
} as const

export type ReminderStatus = (typeof reminderStatus)[keyof typeof reminderStatus]
export type DerivedStatus = ReminderStatus | 'passed'

export function isReminderStatus(value: string): value is ReminderStatus {
  return (
    value === reminderStatus.pending ||
    value === reminderStatus.notified ||
    value === reminderStatus.done
  )
}

export type Recurrence =
  | { kind: 'none'; date: string }
  | { kind: 'monthly'; daysOfMonth: number[] }
  | {
      kind: 'everyNMonths'
      intervalMonths: number
      anchorMonth: number
      anchorYear?: number
      dayOfMonth: number
    }
  | { kind: 'weekly'; weekdays: number[] }

export interface ReminderDraft {
  name: string
  note: string | null
  timeLocal: string
  leadHours: number
  repeatMinutes: number
  recurrence: Recurrence
  paused: boolean
}

export interface Reminder extends ReminderDraft {
  id: string
  status: ReminderStatus
  notifiedOccurrence: string | null
  notifiedSlot: string | null
  completedThrough: string | null
  // Days (YYYY-MM-DD) a recurring series leaves out because they were changed or skipped.
  skippedDates: string[]
  // Set on a one-off that replaces one day of a series.
  seriesId: string | null
  seriesDate: string | null
  createdAt: string
  updatedAt: string
}

export interface Settings {
  openAtLogin: boolean
}
