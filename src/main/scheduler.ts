import {
  dueReminderSlot,
  notificationTarget,
  occurrenceKey,
  parseOccurrenceKey,
  scheduleOf
} from '../shared/dates'
import type { Reminder } from '../shared/types'
import type { AppDatabase } from './db'

export function runScheduler(
  db: AppDatabase,
  now: Date,
  deliver: (reminder: Reminder, occurrence: Date, markShown: () => void) => void
): number {
  let sent = 0
  for (const reminder of db.listReminders()) {
    const tracked = {
      ...scheduleOf(reminder),
      paused: reminder.paused,
      status: reminder.status,
      notifiedOccurrence: reminder.notifiedOccurrence,
      notifiedSlot: reminder.notifiedSlot,
      repeatMinutes: reminder.repeatMinutes
    }
    const target = notificationTarget(tracked, now)
    if (!target) continue
    const sameCycle = reminder.notifiedOccurrence === occurrenceKey(target)
    const lastNotifiedAt =
      sameCycle && reminder.notifiedSlot ? parseOccurrenceKey(reminder.notifiedSlot) : null
    const slot = dueReminderSlot(
      target,
      reminder.leadHours,
      reminder.repeatMinutes,
      lastNotifiedAt,
      now
    )
    if (!slot) continue
    try {
      deliver(reminder, target, () => {
        db.markNotified(reminder.id, occurrenceKey(target), occurrenceKey(slot))
        sent += 1
      })
    } catch (error) {
      console.error('Failed to deliver a reminder notification.', reminder.id, error)
    }
  }
  return sent
}

export function startScheduler(tick: () => void, intervalMs = 30_000): () => void {
  tick()
  const timer = setInterval(tick, intervalMs)
  return () => clearInterval(timer)
}
