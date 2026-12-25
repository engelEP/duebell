import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { occurrenceKey } from '../shared/dates'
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
    expect(
      runScheduler(db, now, (reminder, _occurrence, markShown) => {
        sent.push(reminder.name)
        markShown()
      })
    ).toBe(0)
    now.setMinutes(16)
    expect(
      runScheduler(db, now, (reminder, _occurrence, markShown) => {
        sent.push(reminder.name)
        markShown()
      })
    ).toBe(1)
    expect(db.listReminders().find((item) => item.name === 'Transferencias')?.notifiedSlot).toBe(
      '2026-11-13T08:15'
    )
    expect(db.listReminders().find((item) => item.name === 'Luz')?.status).toBe('pending')
  })

  it('after a month closed, announces only what was due today', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    let now = new Date(2026, 10, 2, 20, 0, 0, 0)
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    const missed = db.createReminder({
      name: 'Pago único',
      note: null,
      timeLocal: '09:00',
      leadHours: 1,
      repeatMinutes: 15,
      paused: false,
      recurrence: { kind: 'none', date: '2026-11-20' }
    })
    now = new Date(2026, 11, 4, 12, 0, 0, 0)
    const sent: string[] = []
    const tick = (): number =>
      runScheduler(db!, now, (reminder, _occurrence, markShown) => {
        sent.push(reminder.name)
        markShown()
      })
    expect(tick()).toBe(1)
    expect(sent).toEqual(['Transferencias'])
    expect(tick()).toBe(0)
    expect(db.settleElapsed(now)).toBe(1)
    expect(db.listReminders().find((item) => item.id === missed.id)?.status).toBe('done')
  })

  it("announces today's missed event before the next one when their windows overlap", () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    let now = new Date(2026, 10, 5, 10, 0, 0, 0)
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    for (const item of db.listReminders()) db.deleteReminder(item.id)
    db.createReminder({
      name: 'Lunes y martes',
      note: null,
      timeLocal: '09:00',
      leadHours: 24,
      repeatMinutes: 0,
      paused: false,
      recurrence: { kind: 'weekly', weekdays: [1, 2] }
    })
    const sent: string[] = []
    const tick = (): void => {
      runScheduler(db!, now, (_reminder, occurrence, markShown) => {
        sent.push(occurrenceKey(occurrence))
        markShown()
      })
    }
    now = new Date(2026, 10, 9, 12, 0, 0, 0)
    tick()
    tick()
    tick()
    expect(sent).toEqual(['2026-11-09T09:00', '2026-11-10T09:00'])
    now = new Date(2026, 10, 10, 12, 0, 0, 0)
    tick()
    expect(sent).toHaveLength(2)
  })

  it('leaves the reminder pending when delivery does not confirm it was shown', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const now = new Date(2026, 10, 13, 8, 10, 0, 0)
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    expect(runScheduler(db, now, () => {})).toBe(0)
    expect(db.listReminders().find((item) => item.name === 'Transferencias')?.status).toBe(
      'pending'
    )
  })
})
