import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { occurrenceKey } from '../shared/dates'
import { reminderVisibleStatus } from '../shared/reminders'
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

  it('stays quiet on a holiday and announces the event on its new day', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    let now = new Date(2026, 11, 21, 12, 0, 0, 0)
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    const series = db.listReminders().find((item) => item.name === 'Transferencias')!
    db.editOccurrence(series.id, '2026-12-25', {
      ...series,
      recurrence: { kind: 'none', date: '2026-12-24' }
    })
    const sent: string[] = []
    for (const day of [24, 25, 26]) {
      now = new Date(2026, 11, day, 8, 0, 0, 0)
      runScheduler(db, now, (reminder, occurrence, markShown) => {
        if (reminder.name === 'Transferencias') sent.push(occurrenceKey(occurrence))
        markShown()
      })
    }
    now = new Date(2027, 0, 1, 8, 0, 0, 0)
    runScheduler(db, now, (reminder, occurrence) => {
      if (reminder.name === 'Transferencias') sent.push(occurrenceKey(occurrence))
    })
    expect(sent).toEqual(['2026-12-24T09:00', '2027-01-01T09:00'])
  })

  it('does not repeat an earlier event after the next one is announced and skipped', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    let now = new Date(2026, 10, 5, 10, 0, 0, 0)
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    for (const item of db.listReminders()) db.deleteReminder(item.id)
    const series = db.createReminder({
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
    now = new Date(2026, 10, 8, 9, 0, 0, 0)
    tick()
    now = new Date(2026, 10, 9, 9, 1, 0, 0)
    tick()
    db.skipOccurrence(series.id, '2026-11-10')
    tick()
    expect(sent).toEqual(['2026-11-09T09:00', '2026-11-10T09:00'])
    expect(reminderVisibleStatus(db.listReminders()[0]!, now)).toBe('passed')
  })

  describe('an event that was already announced', () => {
    function start(
      weekdays: number[],
      leadHours: number
    ): {
      database: AppDatabase
      id: string
      rename: (date: string) => void
      announce: (day: number, hours: number, minutes?: number) => string[]
    } {
      const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
      let now = new Date(2026, 10, 5, 10, 0, 0, 0)
      const database = openDatabase(path.join(directory, 'duebell.sqlite'), {
        now: () => new Date(now.getTime())
      })
      db = database
      for (const item of database.listReminders()) database.deleteReminder(item.id)
      const series = database.createReminder({
        name: 'Serie',
        note: null,
        timeLocal: '09:00',
        leadHours,
        repeatMinutes: 0,
        paused: false,
        recurrence: { kind: 'weekly', weekdays }
      })
      return {
        database,
        id: series.id,
        rename: (date) => {
          database.editOccurrence(series.id, date, {
            ...series,
            name: 'Otro nombre',
            recurrence: { kind: 'none', date }
          })
        },
        announce: (day, hours, minutes = 0) => {
          now = new Date(2026, 10, day, hours, minutes, 0, 0)
          const sent: string[] = []
          for (let tick = 0; tick < 3; tick += 1) {
            runScheduler(database, now, (_reminder, occurrence, markShown) => {
              sent.push(occurrenceKey(occurrence))
              markShown()
            })
          }
          return sent
        }
      }
    }

    it('stays quiet when it is renamed after the next one was announced', () => {
      const { rename, announce } = start([1, 2], 24)
      expect(announce(8, 9)).toEqual(['2026-11-09T09:00'])
      expect(announce(9, 9, 1)).toEqual(['2026-11-10T09:00'])
      rename('2026-11-09')
      expect(announce(9, 12)).toEqual([])
    })

    it('stays quiet when it is restored after its replacement was announced', () => {
      const { database, id, rename, announce } = start([5], 1)
      rename('2026-11-13')
      expect(announce(13, 8)).toEqual(['2026-11-13T09:00'])
      database.restoreOccurrence(id, '2026-11-13')
      expect(announce(13, 12)).toEqual([])
      expect(announce(20, 8)).toEqual(['2026-11-20T09:00'])
    })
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
