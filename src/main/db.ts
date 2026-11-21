import { DatabaseSync } from 'node:sqlite'
import { cycleOccurrence, notificationTarget, occurrenceKey, recurrenceKey, scheduleOf, seriesRecurrence } from '../shared/dates'
import { errorCodes, ValidationError } from '../shared/errors'
import { PAGE_SIZE, pageWindow, paginate, type PageResult } from '../shared/paginate'
import { orderedReminders, type ReminderFilter } from '../shared/reminders'
import { parseRecurrence } from '../shared/validate'
import { createBackup, parseBackup, type BackupDocument, type DataCounts } from '../shared/backup'
import {
  isReminderStatus,
  reminderStatus,
  type Reminder,
  type ReminderDraft,
  type ReminderStatus,
  type Settings,
  type Template,
  type TemplateDraft
} from '../shared/types'
import { insertSeed } from './seed'

interface ReminderRow {
  id: string
  name: string
  note: string | null
  time_local: string
  lead_hours: number
  repeat_minutes: number
  recurrence_json: string
  paused: number
  status: string
  notified_occurrence: string | null
  notified_slot: string | null
  completed_through: string | null
  template_id: string | null
  created_at: string
  updated_at: string
}

interface TemplateRow {
  id: string
  name: string
  note: string | null
  time_local: string
  lead_hours: number
  repeat_minutes: number
  recurrence_json: string
  created_at: string
  updated_at: string
}

export interface AppDatabase {
  listReminders: () => Reminder[]
  pageReminders: (page: number, filter: ReminderFilter, query: string) => PageResult<Reminder>
  createReminder: (draft: ReminderDraft, templateId?: string | null) => Reminder
  updateReminder: (id: string, draft: ReminderDraft) => Reminder
  deleteReminder: (id: string) => void
  settleElapsed: (at?: Date) => number
  markNotified: (id: string, key: string, slot: string) => void
  setPaused: (id: string, paused: boolean) => Reminder
  listTemplates: () => Template[]
  pageTemplates: (page: number) => PageResult<Template>
  createTemplate: (draft: TemplateDraft) => Template
  updateTemplate: (id: string, draft: TemplateDraft) => Template
  deleteTemplate: (id: string) => void
  applyTemplate: (id: string) => Reminder
  getSettings: () => Settings
  setOpenAtLogin: (openAtLogin: boolean) => Settings
  exportSnapshot: () => BackupDocument
  replaceFromBackup: (input: unknown) => DataCounts
  resetToSeed: () => DataCounts
  close: () => void
}

export interface DatabaseOptions {
  now?: () => Date
}

function acceptedBackup(input: unknown): BackupDocument {
  let text: string
  try {
    text = JSON.stringify(input)
  } catch {
    throw new ValidationError(errorCodes.invalid_backup)
  }
  if (typeof text !== 'string') throw new ValidationError(errorCodes.invalid_backup)
  return parseBackup(text)
}

function asStatus(value: string): ReminderStatus {
  if (isReminderStatus(value)) return value
  throw new Error(`Unexpected reminder status: ${value}`)
}

function mapReminder(row: ReminderRow): Reminder {
  return {
    id: row.id,
    name: row.name,
    note: row.note,
    timeLocal: row.time_local,
    leadHours: row.lead_hours,
    repeatMinutes: row.repeat_minutes,
    recurrence: parseRecurrence(JSON.parse(row.recurrence_json)),
    paused: row.paused === 1,
    status: asStatus(row.status),
    notifiedOccurrence: row.notified_occurrence,
    notifiedSlot: row.notified_slot,
    completedThrough: row.completed_through,
    templateId: row.template_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapTemplate(row: TemplateRow): Template {
  return {
    id: row.id,
    name: row.name,
    note: row.note,
    timeLocal: row.time_local,
    leadHours: row.lead_hours,
    repeatMinutes: row.repeat_minutes,
    recurrence: parseRecurrence(JSON.parse(row.recurrence_json)),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function addColumn(db: DatabaseSync, table: 'reminders' | 'templates', column: string, definition: string): void {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (rows.some((row) => row.name === column)) return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`)
}

function retireLeadDays(db: DatabaseSync, table: 'reminders' | 'templates'): void {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (!rows.some((row) => row.name === 'lead_days')) return
  db.exec(`UPDATE ${table} SET lead_hours = MIN(720, lead_hours + lead_days * 24)`)
  db.exec(`ALTER TABLE ${table} DROP COLUMN lead_days`)
}

function dropColumn(db: DatabaseSync, table: 'reminders' | 'templates', column: string): void {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (!rows.some((row) => row.name === column)) return
  db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`)
}

function dropMoney(db: DatabaseSync, table: 'reminders' | 'templates'): void {
  dropColumn(db, table, 'amount_cents')
  dropColumn(db, table, 'currency')
}

export function openDatabase(filePath: string, options: DatabaseOptions = {}): AppDatabase {
  const clock = options.now ?? ((): Date => new Date())
  const db = new DatabaseSync(filePath)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(`
    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      note TEXT,
      time_local TEXT NOT NULL,
      lead_hours INTEGER NOT NULL,
      repeat_minutes INTEGER NOT NULL DEFAULT 0,
      recurrence_json TEXT NOT NULL,
      paused INTEGER NOT NULL,
      status TEXT NOT NULL,
      notified_occurrence TEXT,
      notified_slot TEXT,
      completed_through TEXT,
      template_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      note TEXT,
      time_local TEXT NOT NULL,
      lead_hours INTEGER NOT NULL,
      repeat_minutes INTEGER NOT NULL DEFAULT 0,
      recurrence_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)
  db.prepare(`INSERT INTO settings (key, value) VALUES ('openAtLogin', '0') ON CONFLICT(key) DO NOTHING`).run()
  addColumn(db, 'reminders', 'repeat_minutes', 'repeat_minutes INTEGER NOT NULL DEFAULT 0')
  addColumn(db, 'reminders', 'notified_slot', 'notified_slot TEXT')
  addColumn(db, 'templates', 'repeat_minutes', 'repeat_minutes INTEGER NOT NULL DEFAULT 0')
  retireLeadDays(db, 'reminders')
  retireLeadDays(db, 'templates')
  dropMoney(db, 'reminders')
  dropMoney(db, 'templates')

  const reminderCount = db.prepare('SELECT COUNT(*) AS count FROM reminders').get() as { count: number }
  const templateCount = db.prepare('SELECT COUNT(*) AS count FROM templates').get() as { count: number }
  const keepEmpty = db.prepare(`SELECT value FROM settings WHERE key = 'keepEmpty'`).get() as { value: string } | undefined
  // An empty database loads the base configuration again, unless the user restored an empty backup.
  if (Number(reminderCount.count) === 0 && Number(templateCount.count) === 0 && keepEmpty?.value !== '1') {
    insertSeed(db, clock().toISOString())
  }

  const listReminderStmt = db.prepare('SELECT * FROM reminders ORDER BY name COLLATE NOCASE')
  const getReminderStmt = db.prepare('SELECT * FROM reminders WHERE id = ?')
  const listTemplateStmt = db.prepare(
    'SELECT * FROM templates ORDER BY updated_at DESC, name COLLATE NOCASE'
  )
  const countTemplateStmt = db.prepare('SELECT COUNT(*) AS count FROM templates')
  const pageTemplateStmt = db.prepare(
    'SELECT * FROM templates ORDER BY updated_at DESC, name COLLATE NOCASE LIMIT ? OFFSET ?'
  )
  const getTemplateStmt = db.prepare('SELECT * FROM templates WHERE id = ?')
  const countRemindersStmt = db.prepare('SELECT COUNT(*) AS count FROM reminders')
  const insertTemplateRow = db.prepare(`
    INSERT INTO templates (
      id, name, note, time_local, lead_hours, repeat_minutes,
      recurrence_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertReminderRow = db.prepare(`
    INSERT INTO reminders (
      id, name, note, time_local, lead_hours, repeat_minutes,
      recurrence_json, paused, status, notified_occurrence, notified_slot, completed_through, template_id,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  function allReminders(): Reminder[] {
    return (listReminderStmt.all() as unknown as ReminderRow[]).map(mapReminder)
  }

  function allTemplates(): Template[] {
    return (listTemplateStmt.all() as unknown as TemplateRow[]).map(mapTemplate)
  }

  function counts(): DataCounts {
    return {
      reminderCount: Number((countRemindersStmt.get() as { count: number }).count),
      templateCount: Number((countTemplateStmt.get() as { count: number }).count)
    }
  }

  function withTransaction(run: () => void): void {
    db.exec('BEGIN')
    try {
      run()
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function rememberEmptyRestore(keep: boolean): void {
    if (keep) {
      db.prepare(
        `INSERT INTO settings (key, value) VALUES ('keepEmpty', '1')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run()
      return
    }
    db.prepare(`DELETE FROM settings WHERE key = 'keepEmpty'`).run()
  }

  function requiredReminder(id: string): Reminder {
    const row = getReminderStmt.get(id) as ReminderRow | undefined
    if (!row) throw new ValidationError(errorCodes.not_found)
    return mapReminder(row)
  }

  function requiredTemplate(id: string): Template {
    const row = getTemplateStmt.get(id) as TemplateRow | undefined
    if (!row) throw new ValidationError(errorCodes.not_found)
    return mapTemplate(row)
  }

  function createReminder(draft: ReminderDraft, templateId: string | null = null): Reminder {
    rememberEmptyRestore(false)
    const id = crypto.randomUUID()
    const timestamp = clock().toISOString()
    db.prepare(`
      INSERT INTO reminders (
        id, name, note, time_local, lead_hours, repeat_minutes,
        recurrence_json, paused, status, notified_occurrence, notified_slot, completed_through, template_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?)
    `).run(
      id,
      draft.name,
      draft.note,
      draft.timeLocal,
      draft.leadHours,
      draft.repeatMinutes,
      JSON.stringify(draft.recurrence),
      draft.paused ? 1 : 0,
      reminderStatus.pending,
      templateId,
      timestamp,
      timestamp
    )
    return requiredReminder(id)
  }

  return {
    listReminders: allReminders,
    pageReminders: (page, filter, query) =>
      paginate(orderedReminders(allReminders(), filter, clock(), query), page, PAGE_SIZE),
    createReminder,
    updateReminder: (id, draft) => {
      const current = requiredReminder(id)
      const sameSchedule =
        current.timeLocal === draft.timeLocal &&
        current.leadHours === draft.leadHours &&
        recurrenceKey(seriesRecurrence(current.recurrence, new Date(current.createdAt))) ===
          recurrenceKey(seriesRecurrence(draft.recurrence, new Date(current.createdAt)))
      db.prepare(`
        UPDATE reminders SET
          name = ?, note = ?, time_local = ?,
          lead_hours = ?, repeat_minutes = ?, recurrence_json = ?, paused = ?,
          status = ?, notified_occurrence = ?, notified_slot = ?, completed_through = ?, updated_at = ?
        WHERE id = ?
      `).run(
        draft.name,
        draft.note,
        draft.timeLocal,
        draft.leadHours,
        draft.repeatMinutes,
        JSON.stringify(draft.recurrence),
        draft.paused ? 1 : 0,
        sameSchedule ? current.status : reminderStatus.pending,
        sameSchedule ? current.notifiedOccurrence : null,
        sameSchedule ? current.notifiedSlot : null,
        sameSchedule ? current.completedThrough : null,
        clock().toISOString(),
        id
      )
      return requiredReminder(id)
    },
    deleteReminder: (id) => {
      const result = db.prepare('DELETE FROM reminders WHERE id = ?').run(id)
      if (Number(result.changes) === 0) throw new ValidationError(errorCodes.not_found)
    },
    settleElapsed: (at = clock()) => {
      const mark = db.prepare(
        `UPDATE reminders SET status = ?, completed_through = ?, updated_at = ? WHERE id = ? AND status != ?`
      )
      let changed = 0
      for (const reminder of allReminders()) {
        if (reminder.recurrence.kind !== 'none' || reminder.status === reminderStatus.done) continue
        const schedule = scheduleOf(reminder)
        const cycle = cycleOccurrence(schedule, at)
        if (!cycle || at.getTime() < cycle.getTime()) continue
        const owed = notificationTarget(
          {
            ...schedule,
            paused: reminder.paused,
            status: reminder.status,
            notifiedOccurrence: reminder.notifiedOccurrence,
            notifiedSlot: reminder.notifiedSlot,
            repeatMinutes: reminder.repeatMinutes
          },
          at
        )
        if (owed) continue
        changed += Number(
          mark.run(reminderStatus.done, occurrenceKey(cycle), clock().toISOString(), reminder.id, reminderStatus.done).changes
        )
      }
      return changed
    },
    markNotified: (id, key, slot) => {
      const result = db.prepare(
        `UPDATE reminders SET status = ?, notified_occurrence = ?, notified_slot = ?, updated_at = ? WHERE id = ?`
      ).run(reminderStatus.notified, key, slot, clock().toISOString(), id)
      if (Number(result.changes) === 0) throw new ValidationError(errorCodes.not_found)
    },
    setPaused: (id, paused) => {
      requiredReminder(id)
      db.prepare('UPDATE reminders SET paused = ?, updated_at = ? WHERE id = ?').run(
        paused ? 1 : 0,
        clock().toISOString(),
        id
      )
      return requiredReminder(id)
    },
    listTemplates: allTemplates,
    pageTemplates: (page) => {
      const total = Number((countTemplateStmt.get() as { count: number }).count)
      const bounds = pageWindow(total, page, PAGE_SIZE)
      const items = (pageTemplateStmt.all(PAGE_SIZE, bounds.offset) as unknown as TemplateRow[]).map(mapTemplate)
      return { items, page: bounds.page, pageSize: PAGE_SIZE, total }
    },
    createTemplate: (draft) => {
      rememberEmptyRestore(false)
      const id = crypto.randomUUID()
      const timestamp = clock().toISOString()
      db.prepare(`
        INSERT INTO templates (
          id, name, note, time_local, lead_hours, repeat_minutes,
          recurrence_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        draft.name,
        draft.note,
        draft.timeLocal,
        draft.leadHours,
        draft.repeatMinutes,
        JSON.stringify(draft.recurrence),
        timestamp,
        timestamp
      )
      return requiredTemplate(id)
    },
    updateTemplate: (id, draft) => {
      requiredTemplate(id)
      db.prepare(`
        UPDATE templates SET
          name = ?, note = ?, time_local = ?,
          lead_hours = ?, repeat_minutes = ?, recurrence_json = ?, updated_at = ?
        WHERE id = ?
      `).run(
        draft.name,
        draft.note,
        draft.timeLocal,
        draft.leadHours,
        draft.repeatMinutes,
        JSON.stringify(draft.recurrence),
        clock().toISOString(),
        id
      )
      return requiredTemplate(id)
    },
    deleteTemplate: (id) => {
      const result = db.prepare('DELETE FROM templates WHERE id = ?').run(id)
      if (Number(result.changes) === 0) throw new ValidationError(errorCodes.not_found)
    },
    applyTemplate: (id) => {
      const template = requiredTemplate(id)
      return createReminder(
        {
          name: template.name,
          note: template.note,
          timeLocal: template.timeLocal,
          leadHours: template.leadHours,
          repeatMinutes: template.repeatMinutes,
          recurrence: template.recurrence,
          paused: false
        },
        template.id
      )
    },
    getSettings: () => {
      const row = db.prepare(`SELECT value FROM settings WHERE key = 'openAtLogin'`).get() as
        | { value: string }
        | undefined
      return { openAtLogin: row?.value === '1' }
    },
    setOpenAtLogin: (openAtLogin) => {
      db.prepare(
        `INSERT INTO settings (key, value) VALUES ('openAtLogin', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run(openAtLogin ? '1' : '0')
      return { openAtLogin }
    },
    exportSnapshot: () => createBackup(allReminders(), allTemplates(), clock().toISOString()),
    replaceFromBackup: (input) => {
      const document = acceptedBackup(input)
      withTransaction(() => {
        db.exec('DELETE FROM reminders')
        db.exec('DELETE FROM templates')
        for (const item of document.templates) {
          insertTemplateRow.run(
            item.id,
            item.name,
            item.note,
            item.timeLocal,
            item.leadHours,
            item.repeatMinutes,
            JSON.stringify(item.recurrence),
            item.createdAt,
            item.updatedAt
          )
        }
        for (const item of document.reminders) {
          insertReminderRow.run(
            item.id,
            item.name,
            item.note,
            item.timeLocal,
            item.leadHours,
            item.repeatMinutes,
            JSON.stringify(item.recurrence),
            item.paused ? 1 : 0,
            item.status,
            item.notifiedOccurrence,
            item.notifiedSlot,
            item.completedThrough,
            item.templateId,
            item.createdAt,
            item.updatedAt
          )
        }
        rememberEmptyRestore(document.reminders.length === 0 && document.templates.length === 0)
      })
      return counts()
    },
    resetToSeed: () => {
      withTransaction(() => {
        db.exec('DELETE FROM reminders')
        db.exec('DELETE FROM templates')
        rememberEmptyRestore(false)
        insertSeed(db, clock().toISOString(), false)
      })
      return counts()
    },
    close: () => db.close()
  }
}
