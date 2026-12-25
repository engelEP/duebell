import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { parseBackup, serializeBackup } from '../shared/backup'
import { ValidationError } from '../shared/errors'
import { PAGE_SIZE } from '../shared/paginate'
import { orderedReminders } from '../shared/reminders'
import { reminderStatus, type Reminder, type ReminderDraft } from '../shared/types'
import { openDatabase, type AppDatabase } from './db'
import { seedItems } from './seed'

const clock = new Date(2026, 10, 12, 12, 30, 0, 0)

describe('database', () => {
  let db: AppDatabase | undefined

  afterEach(() => {
    db?.close()
    db = undefined
  })

  function open(): AppDatabase {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(clock.getTime())
    })
    return db
  }

  it('seeds the example reminders once', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const file = path.join(directory, 'duebell.sqlite')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(seedItems.length)
    const power = db.listReminders().find((item) => item.name === 'Luz')
    expect(power?.paused).toBe(true)
    expect(power?.note).toContain('Define el día')
    expect(db.listReminders().find((item) => item.name === 'Internet y teléfono')?.timeLocal).toBe(
      '16:00'
    )
    expect(db.listReminders().find((item) => item.name === 'Registros contables')?.timeLocal).toBe(
      '09:00'
    )
    db.close()
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(seedItems.length)
  })

  it('marks a one-shot done after its hour and leaves recurring reminders open', () => {
    const database = open()
    const created = database.createReminder({
      name: 'Pago único',
      note: null,
      timeLocal: '09:00',
      leadHours: 1,
      repeatMinutes: 0,
      paused: false,
      recurrence: { kind: 'none', date: '2026-11-13' }
    })
    expect(database.settleElapsed(new Date(2026, 10, 13, 8, 30, 0, 0))).toBe(0)
    expect(database.settleElapsed(new Date(2026, 10, 13, 9, 0, 0, 0))).toBe(0)
    expect(database.listReminders().find((item) => item.id === created.id)?.status).toBe('pending')
    database.markNotified(created.id, '2026-11-13T09:00', '2026-11-13T08:00')
    expect(database.settleElapsed(new Date(2026, 10, 13, 9, 0, 0, 0))).toBe(1)
    const done = database.listReminders().find((item) => item.id === created.id)
    expect(done?.status).toBe('done')
    expect(done?.completedThrough).toBe('2026-11-13T09:00')
    expect(database.settleElapsed(new Date(2026, 10, 13, 10, 0, 0, 0))).toBe(0)
    const payroll = database.listReminders().find((item) => item.name === 'Nómina')
    expect(database.settleElapsed(new Date(2026, 10, 20, 12, 0, 0, 0))).toBe(0)
    expect(database.listReminders().find((item) => item.id === payroll?.id)?.status).toBe('pending')
  })

  it('pages reminders without dropping the full list', () => {
    const database = open()
    const extra: ReminderDraft = {
      name: 'ZZZ extra',
      note: null,
      timeLocal: '09:00',
      leadHours: 0,
      repeatMinutes: 15,
      paused: false,
      recurrence: { kind: 'monthly', daysOfMonth: [1] }
    }
    database.createReminder(extra)
    for (let index = 0; index < PAGE_SIZE; index += 1) {
      database.createReminder({
        ...extra,
        name: `Extra ${String(index).padStart(2, '0')}`,
        recurrence: { kind: 'monthly', daysOfMonth: [12] }
      })
    }
    const ordered = orderedReminders(database.listReminders(), 'all', clock, '')
    const first = database.pageReminders(1, 'all', '')
    const second = database.pageReminders(2, 'all', '')
    expect(database.listReminders()).toHaveLength(seedItems.length + 1 + PAGE_SIZE)
    expect(ordered.length).toBeGreaterThan(PAGE_SIZE)
    expect(first.items.map((item) => item.id)).toEqual(
      ordered.slice(0, PAGE_SIZE).map((item) => item.id)
    )
    expect(second.items.map((item) => item.id)).toEqual(
      ordered.slice(PAGE_SIZE).map((item) => item.id)
    )
    expect(first.items.some((item) => second.items.some((next) => next.id === item.id))).toBe(false)
    database.createReminder({
      ...extra,
      name: 'Pausa de hoy',
      paused: true,
      recurrence: { kind: 'monthly', daysOfMonth: [12] }
    })
    const paused = database.pageReminders(1, 'paused', '')
    expect(paused.items.map((item) => item.name)).toEqual(['Luz', 'Pausa de hoy'])
    const byName = database.pageReminders(1, 'all', 'estatales')
    expect(byName.total).toBe(1)
    expect(byName.items[0]?.name).toBe('Pagos estatales')
    expect(database.pageReminders(1, 'all', 'nomina').total).toBe(0)
    expect(database.pageReminders(1, 'paused', 'activar').items.map((item) => item.name)).toEqual([
      'Luz'
    ])
    expect(database.pageReminders(1, 'pending', 'luz').total).toBe(0)
    const pending = orderedReminders(database.listReminders(), 'pending', clock, '')
    expect(pending.map((item) => item.name)).toContain('Pagos estatales')
    expect(pending.map((item) => item.name)).not.toContain('Nómina')
  })

  it('puts a created or edited record first and keeps createdAt', () => {
    let now = new Date(2026, 10, 12, 12, 30, 0, 0)
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    db = openDatabase(path.join(directory, 'duebell.sqlite'), {
      now: () => new Date(now.getTime())
    })
    now = new Date(2026, 10, 12, 13, 0, 0, 0)
    const reminder = db.createReminder({
      name: 'Alfa',
      note: null,
      timeLocal: '09:00',
      leadHours: 0,
      repeatMinutes: 0,
      paused: false,
      recurrence: { kind: 'monthly', daysOfMonth: [12] }
    })
    expect(reminder.createdAt).toBe(reminder.updatedAt)
    expect(db.pageReminders(1, 'all', '').items[0]?.id).toBe(reminder.id)

    now = new Date(2026, 10, 12, 14, 0, 0, 0)
    const editedReminder = db.updateReminder(reminder.id, { ...reminder, name: 'Alfa editado' })
    expect(editedReminder.createdAt).toBe(reminder.createdAt)
    expect(editedReminder.updatedAt > reminder.updatedAt).toBe(true)
    expect(db.pageReminders(1, 'all', '').items[0]?.id).toBe(reminder.id)
  })

  describe('one day of a series', () => {
    const day = '2026-11-20'

    function series(database: AppDatabase): Reminder {
      const found = database.listReminders().find((item) => item.name === 'Transferencias')
      if (!found) throw new Error('Missing transfers seed.')
      return found
    }

    function move(database: AppDatabase, fields: Partial<ReminderDraft> = {}): Reminder {
      const base = series(database)
      return database.editOccurrence(base.id, day, {
        ...base,
        recurrence: { kind: 'none', date: '2026-11-19' },
        ...fields
      })
    }

    it('changes one day and leaves the series alone', () => {
      const database = open()
      const before = series(database)
      const moved = move(database, { name: 'Transferencias (feriado)', timeLocal: '11:00' })
      expect(moved).toMatchObject({
        name: 'Transferencias (feriado)',
        timeLocal: '11:00',
        recurrence: { kind: 'none', date: '2026-11-19' },
        seriesId: before.id,
        seriesDate: day
      })
      expect(series(database)).toMatchObject({
        timeLocal: '09:00',
        recurrence: before.recurrence,
        skippedDates: [day]
      })
    })

    it('skips and restores a day, and drops the event that replaced it', () => {
      const database = open()
      const { id } = series(database)
      expect(database.skipOccurrence(id, day).skippedDates).toEqual([day])
      expect(() => database.skipOccurrence(id, day)).toThrow(new ValidationError('not_found'))
      expect(database.restoreOccurrence(id, day).skippedDates).toEqual([])
      const moved = move(database)
      database.restoreOccurrence(id, day)
      expect(database.listReminders().some((item) => item.id === moved.id)).toBe(false)
      expect(() => database.restoreOccurrence(id, day)).toThrow(new ValidationError('not_found'))
    })

    it('rejects a day outside the series and a repeating replacement', () => {
      const database = open()
      const base = series(database)
      expect(() => database.skipOccurrence(base.id, '2026-11-19')).toThrow(
        new ValidationError('not_found')
      )
      expect(() => database.editOccurrence(base.id, day, base)).toThrow(
        new ValidationError('invalid_recurrence')
      )
      expect(series(database).skippedDates).toEqual([])
      expect(database.listReminders()).toHaveLength(seedItems.length)
    })

    it('does not announce an event again when only its name changes', () => {
      const database = open()
      const { id } = series(database)
      database.markNotified(id, `${day}T09:00`, `${day}T08:00`)
      const renamed = move(database, { name: 'Otro', recurrence: { kind: 'none', date: day } })
      expect(renamed).toMatchObject({ status: 'notified', notifiedSlot: `${day}T08:00` })
    })

    it('keeps changed days when the series is edited and backed up', () => {
      const database = open()
      const moved = move(database)
      const base = series(database)
      database.updateReminder(base.id, { ...base, timeLocal: '10:00' })
      database.replaceFromBackup(database.exportSnapshot())
      expect(series(database)).toMatchObject({ timeLocal: '10:00', skippedDates: [day] })
      expect(database.listReminders().find((item) => item.id === moved.id)?.seriesId).toBe(base.id)
    })

    it('deletes the changed days with the series', () => {
      const database = open()
      move(database)
      database.deleteReminder(series(database).id)
      expect(database.listReminders()).toHaveLength(seedItems.length - 1)
    })

    it('lets the changed days stand alone once the series stops repeating', () => {
      const database = open()
      const moved = move(database, { name: 'Cambiado' })
      const base = series(database)
      const once = database.updateReminder(base.id, {
        ...base,
        recurrence: { kind: 'none', date: day }
      })
      expect(once.skippedDates).toEqual([])
      expect(database.listReminders().find((item) => item.id === moved.id)).toMatchObject({
        seriesId: null,
        seriesDate: null
      })
    })
  })

  it('migrates stored lead days, money, and templates', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const file = path.join(directory, 'duebell.sqlite')
    const raw = new DatabaseSync(file)
    raw.exec(`
      CREATE TABLE reminders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        note TEXT,
        amount_cents INTEGER,
        currency TEXT,
        time_local TEXT NOT NULL,
        lead_days INTEGER NOT NULL,
        lead_hours INTEGER NOT NULL,
        recurrence_json TEXT NOT NULL,
        paused INTEGER NOT NULL,
        status TEXT NOT NULL,
        notified_occurrence TEXT,
        completed_through TEXT,
        template_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        note TEXT,
        amount_cents INTEGER,
        currency TEXT,
        time_local TEXT NOT NULL,
        lead_days INTEGER NOT NULL,
        lead_hours INTEGER NOT NULL,
        recurrence_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `)
    raw
      .prepare(
        `
      INSERT INTO reminders (
        id, name, note, amount_cents, currency, time_local, lead_days, lead_hours, recurrence_json,
        paused, status, notified_occurrence, completed_through, template_id, created_at, updated_at
      ) VALUES (?, ?, NULL, NULL, NULL, '09:00', ?, ?, ?, 0, ?, NULL, NULL, NULL, ?, ?)
    `
      )
      .run(
        'old-hours',
        'Con horas',
        2,
        3,
        JSON.stringify({ kind: 'monthly', daysOfMonth: [1] }),
        reminderStatus.pending,
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z'
      )
    raw
      .prepare(
        `
      INSERT INTO reminders (
        id, name, note, amount_cents, currency, time_local, lead_days, lead_hours, recurrence_json,
        paused, status, notified_occurrence, completed_through, template_id, created_at, updated_at
      ) VALUES (?, ?, NULL, NULL, NULL, '09:00', ?, ?, ?, 0, ?, NULL, NULL, NULL, ?, ?)
    `
      )
      .run(
        'old-cap',
        'Al tope',
        40,
        0,
        JSON.stringify({ kind: 'monthly', daysOfMonth: [1] }),
        reminderStatus.pending,
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z'
      )
    raw
      .prepare(
        `
      INSERT INTO templates (
        id, name, note, amount_cents, currency, time_local, lead_days, lead_hours, recurrence_json, created_at, updated_at
      ) VALUES (?, ?, NULL, NULL, NULL, '09:00', ?, ?, ?, ?, ?)
    `
      )
      .run(
        'old-template',
        'Plantilla',
        1,
        1,
        JSON.stringify({ kind: 'weekly', weekdays: [1] }),
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z'
      )
    raw.close()

    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders().find((item) => item.id === 'old-hours')?.leadHours).toBe(51)
    expect(db.listReminders().find((item) => item.id === 'old-cap')?.leadHours).toBe(720)
    db.close()
    const stored = new DatabaseSync(file)
    const columns = (
      stored.prepare('PRAGMA table_info(reminders)').all() as { name: string }[]
    ).map((row) => row.name)
    const templates = stored
      .prepare(`SELECT name FROM sqlite_master WHERE name = 'templates'`)
      .get()
    stored.close()
    expect(templates).toBeUndefined()
    expect(columns).not.toContain('template_id')
    expect(columns).not.toContain('amount_cents')
    expect(columns).not.toContain('currency')
    expect(columns).not.toContain('lead_days')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(2)
    expect(db.listReminders().find((item) => item.id === 'old-hours')?.leadHours).toBe(51)
  })

  it('keeps an emptied reminder list empty when it retires the templates', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const file = path.join(directory, 'duebell.sqlite')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    for (const item of db.listReminders()) db.deleteReminder(item.id)
    db.close()
    const raw = new DatabaseSync(file)
    raw.exec(`CREATE TABLE templates (id TEXT PRIMARY KEY); INSERT INTO templates VALUES ('old')`)
    raw.close()
    for (let launch = 0; launch < 2; launch += 1) {
      db = openDatabase(file, { now: () => new Date(clock.getTime()) })
      expect(db.listReminders()).toHaveLength(0)
      db.close()
    }
    db = undefined
  })

  it('resets to the examples, restores a validated backup, and keeps an empty restore', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const file = path.join(directory, 'duebell.sqlite')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    db.setOpenAtLogin(true)
    const created = db.createReminder({
      name: 'Pago único',
      note: 'Con nota',
      timeLocal: '09:00',
      leadHours: 1,
      repeatMinutes: 15,
      paused: false,
      recurrence: { kind: 'none', date: '2026-11-13' }
    })
    db.markNotified(created.id, '2026-11-13T09:00', '2026-11-13T08:00')
    const snapshot = db.exportSnapshot()
    expect(
      parseBackup(serializeBackup(snapshot)).reminders.some((item) => item.id === created.id)
    ).toBe(true)

    expect(db.resetToSeed()).toEqual({ reminderCount: seedItems.length })
    expect(db.getSettings().openAtLogin).toBe(true)
    expect(db.listReminders().some((item) => item.id === created.id)).toBe(false)

    expect(db.replaceFromBackup(snapshot)).toEqual({
      reminderCount: seedItems.length + 1
    })
    const restored = db.listReminders().find((item) => item.id === created.id)
    expect(restored?.status).toBe('notified')
    expect(restored?.notifiedSlot).toBe('2026-11-13T08:00')
    expect(restored?.note).toBe('Con nota')
    expect(db.getSettings().openAtLogin).toBe(true)

    const current = db
    expect(() => current.replaceFromBackup({ format: 'duebell-backup', version: 1 })).toThrow(
      new ValidationError('invalid_backup')
    )
    expect(db.listReminders().some((item) => item.id === created.id)).toBe(true)

    db.replaceFromBackup({
      format: 'duebell-backup',
      version: 1,
      exportedAt: '2026-11-12T18:30:00.000Z',
      reminders: [],
      templates: []
    })
    db.close()
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(0)
    expect(db.getSettings().openAtLogin).toBe(true)
  })

  it('reloads the examples when the list was emptied by hand', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const file = path.join(directory, 'duebell.sqlite')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    for (const item of db.listReminders()) db.deleteReminder(item.id)
    db.close()
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(seedItems.length)
  })
})
