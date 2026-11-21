import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDatabase, type AppDatabase } from './db'
import { runScheduler } from './scheduler'

describe('runScheduler', () => {
  let db: AppDatabase | undefined

  afterEach(() => {
    db?.close()
  })

  it('repeats a due reminder every 15 minutes until the event and skips paused ones', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const now = new Date(2026, 10, 13, 8, 10, 0, 0)
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    const sent: string[] = []
    expect(
      runScheduler(db, now, (reminder, _occurrence, markShown) => {
        sent.push(reminder.name)
        markShown()
      })
    ).toBe(1)
    expect(sent).toEqual(['Transferencias'])
    const transfers = db.listReminders().find((item) => item.name === 'Transferencias')
    expect(transfers?.status).toBe('notified')
    expect(transfers?.notifiedOccurrence).toBe('2026-11-13T09:00')
    expect(transfers?.notifiedSlot).toBe('2026-11-13T08:00')
    expect(runScheduler(db, now, (reminder, _occurrence, markShown) => {
      sent.push(reminder.name)
      markShown()
    })).toBe(0)
    now.setMinutes(16)
    expect(
      runScheduler(db, now, (reminder, _occurrence, markShown) => {
        sent.push(reminder.name)
        markShown()
      })
    ).toBe(1)
    expect(db.listReminders().find((item) => item.name === 'Transferencias')?.notifiedSlot).toBe('2026-11-13T08:15')
    expect(db.listReminders().find((item) => item.name === 'Luz')?.status).toBe('pending')
  })

  it('leaves the reminder pending when delivery does not confirm it was shown', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const now = new Date(2026, 10, 13, 8, 10, 0, 0)
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    expect(runScheduler(db, now, () => {})).toBe(0)
    expect(db.listReminders().find((item) => item.name === 'Transferencias')?.status).toBe('pending')
  })
})
