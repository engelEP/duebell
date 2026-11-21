import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { parseBackup, serializeBackup } from '../shared/backup'
import { ValidationError } from '../shared/errors'
import { PAGE_SIZE } from '../shared/paginate'
import { orderedReminders } from '../shared/reminders'
import { reminderStatus, type ReminderDraft, type TemplateDraft } from '../shared/types'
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

  it('seeds reminders and templates once', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const file = path.join(directory, 'duebell.sqlite')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(seedItems.length)
    expect(db.listTemplates()).toHaveLength(seedItems.length)
    const power = db.listReminders().find((item) => item.name === 'Luz')
    expect(power?.paused).toBe(true)
    expect(power?.note).toContain('Define el día')
    expect(db.listReminders().find((item) => item.name === 'Internet y teléfono')?.timeLocal).toBe('16:00')
    expect(db.listReminders().find((item) => item.name === 'Registros contables')?.timeLocal).toBe('09:00')
    db.close()
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(seedItems.length)
  })

  it('keeps an existing reminder when its template changes', () => {
    const database = open()
    const template = database.listTemplates().find((item) => item.name === 'Nómina')
    const reminder = database.listReminders().find((item) => item.templateId === template?.id)
    if (!template || !reminder) throw new Error('Missing payroll seed.')
    database.updateTemplate(template.id, { ...template, name: 'Nómina editada' })
    expect(database.listReminders().find((item) => item.id === reminder.id)?.name).toBe('Nómina')
    const created = database.applyTemplate(template.id)
    expect(created.name).toBe('Nómina editada')
    expect(created.templateId).toBe(template.id)
    expect(created.id).not.toBe(reminder.id)
    database.updateTemplate(template.id, { ...template, name: 'Otro nombre' })
    expect(database.listReminders().find((item) => item.id === created.id)?.name).toBe('Nómina editada')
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

  it('pages templates with limit and offset', () => {
    const database = open()
    const extra: TemplateDraft = {
      name: 'ZZZ extra',
      note: null,
      timeLocal: '09:00',
      leadHours: 0,
      repeatMinutes: 15,
      recurrence: { kind: 'monthly', daysOfMonth: [1] }
    }
    database.createTemplate(extra)
    const ordered = database.listTemplates().map((item) => item.id)
    const first = database.pageTemplates(1)
    const second = database.pageTemplates(2)
    expect(first.total).toBe(seedItems.length + 1)
    expect(first.pageSize).toBe(PAGE_SIZE)
    expect(first.items.map((item) => item.id)).toEqual(ordered.slice(0, PAGE_SIZE))
    expect(second.page).toBe(2)
    expect(second.items.map((item) => item.id)).toEqual(ordered.slice(PAGE_SIZE))
    expect(first.items.some((item) => second.items.some((next) => next.id === item.id))).toBe(false)
    expect(database.pageTemplates(9).items.map((item) => item.id)).toEqual(second.items.map((item) => item.id))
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
    expect(first.items.map((item) => item.id)).toEqual(ordered.slice(0, PAGE_SIZE).map((item) => item.id))
    expect(second.items.map((item) => item.id)).toEqual(ordered.slice(PAGE_SIZE).map((item) => item.id))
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
    expect(database.pageReminders(1, 'paused', 'activar').items.map((item) => item.name)).toEqual(['Luz'])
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

    const template = db.createTemplate({
      name: 'Alfa',
      note: null,
      timeLocal: '09:00',
      leadHours: 0,
      repeatMinutes: 0,
      recurrence: { kind: 'monthly', daysOfMonth: [1] }
    })
    expect(template.createdAt).toBe(template.updatedAt)
    expect(db.pageTemplates(1).items[0]?.id).toBe(template.id)

    now = new Date(2026, 10, 12, 14, 0, 0, 0)
    const editedReminder = db.updateReminder(reminder.id, { ...reminder, name: 'Alfa editado' })
    expect(editedReminder.createdAt).toBe(reminder.createdAt)
    expect(editedReminder.updatedAt > reminder.updatedAt).toBe(true)
    expect(db.pageReminders(1, 'all', '').items[0]?.id).toBe(reminder.id)

    const editedTemplate = db.updateTemplate(template.id, { ...template, name: 'Alfa editada' })
    expect(editedTemplate.createdAt).toBe(template.createdAt)
    expect(editedTemplate.updatedAt > template.updatedAt).toBe(true)
    expect(db.pageTemplates(1).items[0]?.id).toBe(template.id)
  })

  it('deletes a template without deleting reminders created from it', () => {
    const database = open()
    const template = database.listTemplates().find((item) => item.name === 'Transferencias')
    if (!template) throw new Error('Missing transfers template.')
    const created = database.applyTemplate(template.id)
    database.deleteTemplate(template.id)
    expect(database.listTemplates().find((item) => item.id === template.id)).toBeUndefined()
    expect(database.listReminders().find((item) => item.id === created.id)?.name).toBe('Transferencias')
  })

  it('folds stored lead days into hours', () => {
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
    raw.prepare(`
      INSERT INTO reminders (
        id, name, note, amount_cents, currency, time_local, lead_days, lead_hours, recurrence_json,
        paused, status, notified_occurrence, completed_through, template_id, created_at, updated_at
      ) VALUES (?, ?, NULL, NULL, NULL, '09:00', ?, ?, ?, 0, ?, NULL, NULL, NULL, ?, ?)
    `).run('old-hours', 'Con horas', 2, 3, JSON.stringify({ kind: 'monthly', daysOfMonth: [1] }), reminderStatus.pending, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
    raw.prepare(`
      INSERT INTO reminders (
        id, name, note, amount_cents, currency, time_local, lead_days, lead_hours, recurrence_json,
        paused, status, notified_occurrence, completed_through, template_id, created_at, updated_at
      ) VALUES (?, ?, NULL, NULL, NULL, '09:00', ?, ?, ?, 0, ?, NULL, NULL, NULL, ?, ?)
    `).run('old-cap', 'Al tope', 40, 0, JSON.stringify({ kind: 'monthly', daysOfMonth: [1] }), reminderStatus.pending, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
    raw.prepare(`
      INSERT INTO templates (
        id, name, note, amount_cents, currency, time_local, lead_days, lead_hours, recurrence_json, created_at, updated_at
      ) VALUES (?, ?, NULL, NULL, NULL, '09:00', ?, ?, ?, ?, ?)
    `).run('old-template', 'Plantilla', 1, 1, JSON.stringify({ kind: 'weekly', weekdays: [1] }), '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
    raw.close()

    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders().find((item) => item.id === 'old-hours')?.leadHours).toBe(51)
    expect(db.listReminders().find((item) => item.id === 'old-cap')?.leadHours).toBe(720)
    expect(db.listTemplates().find((item) => item.id === 'old-template')?.leadHours).toBe(25)
    db.close()
    const stored = new DatabaseSync(file)
    const columns = (stored.prepare('PRAGMA table_info(reminders)').all() as { name: string }[]).map((row) => row.name)
    stored.close()
    expect(columns).not.toContain('amount_cents')
    expect(columns).not.toContain('currency')
    expect(columns).not.toContain('lead_days')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(2)
    expect(db.listReminders().find((item) => item.id === 'old-hours')?.leadHours).toBe(51)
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
    expect(parseBackup(serializeBackup(snapshot)).reminders.some((item) => item.id === created.id)).toBe(true)

    expect(db.resetToSeed()).toEqual({ reminderCount: seedItems.length, templateCount: seedItems.length })
    expect(db.getSettings().openAtLogin).toBe(true)
    expect(db.listReminders().some((item) => item.id === created.id)).toBe(false)

    expect(db.replaceFromBackup(snapshot)).toEqual({
      reminderCount: seedItems.length + 1,
      templateCount: seedItems.length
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
    expect(db.listTemplates()).toHaveLength(0)
    expect(db.getSettings().openAtLogin).toBe(true)
  })

  it('reloads the examples when both lists were emptied by hand', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'duebell-'))
    const file = path.join(directory, 'duebell.sqlite')
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    for (const item of db.listReminders()) db.deleteReminder(item.id)
    for (const item of db.listTemplates()) db.deleteTemplate(item.id)
    db.close()
    db = openDatabase(file, { now: () => new Date(clock.getTime()) })
    expect(db.listReminders()).toHaveLength(seedItems.length)
    expect(db.listTemplates()).toHaveLength(seedItems.length)
  })

  it('backs up a reminder whose template was deleted', () => {
    const database = open()
    const template = database.listTemplates()[0]
    if (!template) throw new Error('Missing template.')
    const created = database.applyTemplate(template.id)
    database.deleteTemplate(template.id)
    const snapshot = database.exportSnapshot()
    database.replaceFromBackup(snapshot)
    expect(database.listTemplates().some((item) => item.id === template.id)).toBe(false)
    expect(database.listReminders().find((item) => item.id === created.id)?.templateId).toBe(template.id)
  })
})
