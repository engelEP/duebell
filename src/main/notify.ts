import { Notification } from 'electron'
import type { Reminder } from '../shared/types'
import { describeWhen } from './copy'

const pending = new Set<string>()
const reportedFailures = new Set<string>()
const DELIVERY_TIMEOUT_MS = 15_000

function reportFailure(reminder: Reminder, onFailed: (name: string) => void): void {
  if (reportedFailures.has(reminder.id)) return
  reportedFailures.add(reminder.id)
  onFailed(reminder.name)
}

// markShown runs only after the operating system reports that the notification
// is visible. Unsupported systems and the "failed" event leave the reminder
// pending so the next tick can try again.
export function showReminderNotification(
  reminder: Reminder,
  occurrence: Date,
  now: Date,
  showWindow: () => void,
  markShown: () => void,
  onFailed: (name: string) => void
): void {
  if (pending.has(reminder.id)) return
  if (!Notification.isSupported()) {
    console.error('Notifications are not supported on this system.', reminder.id)
    reportFailure(reminder, onFailed)
    return
  }

  pending.add(reminder.id)
  let settled = false
  let rejected = false
  const release = (): void => {
    if (settled) return
    settled = true
    pending.delete(reminder.id)
  }
  const timer = setTimeout(release, DELIVERY_TIMEOUT_MS)

  const when = describeWhen(occurrence, now)
  const notification = new Notification({
    title: reminder.name,
    body: reminder.note ? `${reminder.note} · ${when}` : when
  })
  notification.on('click', () => showWindow())
  notification.once('failed', (_event, error) => {
    rejected = true
    clearTimeout(timer)
    release()
    console.error('Failed to show a reminder notification.', reminder.id, error)
    reportFailure(reminder, onFailed)
  })
  notification.once('show', () => {
    clearTimeout(timer)
    if (rejected) {
      release()
      return
    }
    reportedFailures.delete(reminder.id)
    try {
      markShown()
    } catch (error) {
      console.error('Failed to record a delivered reminder.', reminder.id, error)
    } finally {
      release()
    }
  })
  notification.show()
}
