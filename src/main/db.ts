import { DatabaseSync } from 'node:sqlite'
import {
  cycleOccurrence,
  notificationTarget,
  occurrenceKey,
  recurrenceKey,
  scheduleOf,
  seriesRecurrence
} from '../shared/dates'
import { errorCodes, ValidationError } from '../shared/errors'
import { PAGE_SIZE, paginate, type PageResult } from '../shared/paginate'
import { orderedReminders, type ReminderFilter } from '../shared/reminders'
import { parseRecurrence } from '../shared/validate'
import { createBackup, parseBackup, type BackupDocument, type DataCounts } from '../shared/backup'
import {
  isReminderStatus,
  reminderStatus,
  type Reminder,
  type ReminderDraft,
  type ReminderStatus,
  type Settings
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
  created_at: string
  updated_at: string
}

export interface AppDatabase {
  listReminders: () => Reminder[]
  pageReminders: (page: number, filter: ReminderFilter, query: string) => PageResult<Reminder>
  createReminder: (draft: ReminderDraft) => Reminder
  updateReminder: (id: string, draft: ReminderDraft) => Reminder
  deleteReminder: (id: string) => void
  settleElapsed: (at?: Date) => number
  markNotified: (id: string, key: string, slot: string) => void
  setPaused: (id: string, paused: boolean) => Reminder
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
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function hasColumn(db: DatabaseSync, column: string): boolean {
  const rows = db.prepare('PRAGMA table_info(reminders)').all() as { name: string }[]
  return rows.some((row) => row.name === column)
}

function addColumn(db: DatabaseSync, column: string, definition: string): void {
  if (hasColumn(db, column)) return
  db.exec(`ALTER TABLE reminders ADD COLUMN ${definition}`)
}

function retireLeadDays(db: DatabaseSync): void {
  if (!hasColumn(db, 'lead_days')) return
  db.exec('UPDATE reminders SET lead_hours = MIN(720, lead_hours + lead_days * 24)')
  db.exec('ALTER TABLE reminders DROP COLUMN lead_days')
}

function dropColumn(db: DatabaseSync, column: string): void {
  if (!hasColumn(db, column)) return
  db.exec(`ALTER TABLE reminders DROP COLUMN ${column}`)
}

function retireTemplates(db: DatabaseSync): void {
  dropColumn(db, 'template_id')
  const table = db
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'templates'`)
    .get()
  if (!table) return
  // Templates used to keep an emptied reminder list from loading the examples again.
  db.exec(`
    INSERT INTO settings (key, value)
    SELECT 'keepEmpty', '1'
    WHERE EXISTS (SELECT 1 FROM templates) AND NOT EXISTS (SELECT 1 FROM reminders)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `)
  db.exec('DROP TABLE templates')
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
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('openAtLogin', '0') ON CONFLICT(key) DO NOTHING`
  ).run()
  addColumn(db, 'repeat_minutes', 'repeat_minutes INTEGER NOT NULL DEFAULT 0')
  addColumn(db, 'notified_slot', 'notified_slot TEXT')
  retireLeadDays(db)
  dropColumn(db, 'amount_cents')
  dropColumn(db, 'currency')
  retireTemplates(db)

  const reminderCount = db.prepare('SELECT COUNT(*) AS count FROM reminders').get() as {
    count: number
  }
  const keepEmpty = db.prepare(`SELECT value FROM settings WHERE key = 'keepEmpty'`).get() as
    { value: string } | undefined
  // An empty database loads the base configuration again, unless the user restored an empty backup.
  if (Number(reminderCount.count) === 0 && keepEmpty?.value !== '1') {
    insertSeed(db, clock().toISOString())
  }

  const listReminderStmt = db.prepare('SELECT * FROM reminders ORDER BY name COLLATE NOCASE')
  const getReminderStmt = db.prepare('SELECT * FROM reminders WHERE id = ?')
  const countRemindersStmt = db.prepare('SELECT COUNT(*) AS count FROM reminders')
  const insertReminderRow = db.prepare(`
    INSERT INTO reminders (
      id, name, note, time_local, lead_hours, repeat_minutes,
      recurrence_json, paused, status, notified_occurrence, notified_slot, completed_through,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  function allReminders(): Reminder[] {
    return (listReminderStmt.all() as unknown as ReminderRow[]).map(mapReminder)
  }

  function counts(): DataCounts {
    return {
      reminderCount: Number((countRemindersStmt.get() as { count: number }).count)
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

  function createReminder(draft: ReminderDraft): Reminder {
    rememberEmptyRestore(false)
    const id = crypto.randomUUID()
    const timestamp = clock().toISOString()
    db.prepare(
      `
      INSERT INTO reminders (
        id, name, note, time_local, lead_hours, repeat_minutes,
        recurrence_json, paused, status, notified_occurrence, notified_slot, completed_through,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)
    `
    ).run(
      id,
      draft.name,
      draft.note,
      draft.timeLocal,
      draft.leadHours,
      draft.repeatMinutes,
      JSON.stringify(draft.recurrence),
      draft.paused ? 1 : 0,
      reminderStatus.pending,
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
      db.prepare(
        `
        UPDATE reminders SET
          name = ?, note = ?, time_local = ?,
          lead_hours = ?, repeat_minutes = ?, recurrence_json = ?, paused = ?,
          status = ?, notified_occurrence = ?, notified_slot = ?, completed_through = ?, updated_at = ?
        WHERE id = ?
      `
      ).run(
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
          mark.run(
            reminderStatus.done,
            occurrenceKey(cycle),
            clock().toISOString(),
            reminder.id,
            reminderStatus.done
          ).changes
        )
      }
      return changed
    },
    markNotified: (id, key, slot) => {
      const result = db
        .prepare(
          `UPDATE reminders SET status = ?, notified_occurrence = ?, notified_slot = ?, updated_at = ? WHERE id = ?`
        )
        .run(reminderStatus.notified, key, slot, clock().toISOString(), id)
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
    getSettings: () => {
      const row = db.prepare(`SELECT value FROM settings WHERE key = 'openAtLogin'`).get() as
        { value: string } | undefined
      return { openAtLogin: row?.value === '1' }
    },
    setOpenAtLogin: (openAtLogin) => {
      db.prepare(
        `INSERT INTO settings (key, value) VALUES ('openAtLogin', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run(openAtLogin ? '1' : '0')
      return { openAtLogin }
    },
    exportSnapshot: () => createBackup(allReminders(), clock().toISOString()),
    replaceFromBackup: (input) => {
      const document = acceptedBackup(input)
      withTransaction(() => {
        db.exec('DELETE FROM reminders')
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
            item.createdAt,
            item.updatedAt
          )
        }
        rememberEmptyRestore(document.reminders.length === 0)
      })
      return counts()
    },
    resetToSeed: () => {
      withTransaction(() => {
        db.exec('DELETE FROM reminders')
        rememberEmptyRestore(false)
        insertSeed(db, clock().toISOString(), false)
      })
      return counts()
    },
    close: () => db.close()
  }
}
