import { DatabaseSync } from 'node:sqlite'
import {
  cycleOccurrence,
  notificationTarget,
  occurrenceKey,
  recurrenceKey,
  scheduleOf,
  seriesOccurrence,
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
  skipped_json: string
  series_id: string | null
  series_date: string | null
  created_at: string
  updated_at: string
}

export interface AppDatabase {
  listReminders: () => Reminder[]
  pageReminders: (page: number, filter: ReminderFilter, query: string) => PageResult<Reminder>
  createReminder: (draft: ReminderDraft) => Reminder
  updateReminder: (id: string, draft: ReminderDraft) => Reminder
  deleteReminder: (id: string) => void
  editOccurrence: (id: string, date: string, draft: ReminderDraft) => Reminder
  skipOccurrence: (id: string, date: string) => Reminder
  restoreOccurrence: (id: string, date: string) => Reminder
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
    skippedDates: JSON.parse(row.skipped_json) as string[],
    seriesId: row.series_id,
    seriesDate: row.series_date,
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
      skipped_json TEXT NOT NULL DEFAULT '[]',
      series_id TEXT,
      series_date TEXT,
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
  addColumn(db, 'skipped_json', `skipped_json TEXT NOT NULL DEFAULT '[]'`)
  addColumn(db, 'series_id', 'series_id TEXT')
  addColumn(db, 'series_date', 'series_date TEXT')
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
      skipped_json, series_id, series_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    insertReminderRow.run(
      id,
      draft.name,
      draft.note,
      draft.timeLocal,
      draft.leadHours,
      draft.repeatMinutes,
      JSON.stringify(draft.recurrence),
      draft.paused ? 1 : 0,
      reminderStatus.pending,
      null,
      null,
      null,
      '[]',
      null,
      null,
      timestamp,
      timestamp
    )
    return requiredReminder(id)
  }

  function saveSkippedDates(id: string, dates: string[]): void {
    db.prepare('UPDATE reminders SET skipped_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify([...dates].sort()),
      clock().toISOString(),
      id
    )
  }

  function requiredOccurrence(series: Reminder, date: string): Date {
    const occurrence = seriesOccurrence(scheduleOf(series), date)
    if (!occurrence) throw new ValidationError(errorCodes.not_found)
    return occurrence
  }

  return {
    listReminders: allReminders,
    pageReminders: (page, filter, query) =>
      paginate(orderedReminders(allReminders(), filter, clock(), query), page, PAGE_SIZE),
    createReminder,
    updateReminder: (id, draft) => {
      const current = requiredReminder(id)
      const recurring = draft.recurrence.kind !== 'none'
      const sameSchedule =
        current.timeLocal === draft.timeLocal &&
        current.leadHours === draft.leadHours &&
        recurrenceKey(seriesRecurrence(current.recurrence, new Date(current.createdAt))) ===
          recurrenceKey(seriesRecurrence(draft.recurrence, new Date(current.createdAt)))
      withTransaction(() => {
        db.prepare(
          `
        UPDATE reminders SET
          name = ?, note = ?, time_local = ?,
          lead_hours = ?, repeat_minutes = ?, recurrence_json = ?, paused = ?,
          status = ?, notified_occurrence = ?, notified_slot = ?, completed_through = ?,
          skipped_json = ?, series_id = ?, series_date = ?, updated_at = ?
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
          JSON.stringify(recurring ? current.skippedDates : []),
          recurring ? null : current.seriesId,
          recurring ? null : current.seriesDate,
          clock().toISOString(),
          id
        )
        // A one-off has no days to leave out, so the days changed on their own stand alone.
        if (!recurring)
          db.prepare(
            'UPDATE reminders SET series_id = NULL, series_date = NULL WHERE series_id = ?'
          ).run(id)
      })
      return requiredReminder(id)
    },
    deleteReminder: (id) => {
      requiredReminder(id)
      // Deleting a series also deletes the days that were changed on their own.
      db.prepare('DELETE FROM reminders WHERE id = ? OR series_id = ?').run(id, id)
    },
    // The day leaves the series and a linked one-off takes its place.
    editOccurrence: (id, date, draft) => {
      const series = requiredReminder(id)
      const occurrence = requiredOccurrence(series, date)
      if (draft.recurrence.kind !== 'none') throw new ValidationError(errorCodes.invalid_recurrence)
      // Renaming an occurrence that was already announced must not announce it again.
      const key = occurrenceKey(occurrence)
      const announced =
        series.notifiedOccurrence !== null &&
        series.notifiedOccurrence >= key &&
        draft.recurrence.date === date &&
        draft.timeLocal === series.timeLocal &&
        draft.leadHours === series.leadHours
      let created: Reminder | undefined
      withTransaction(() => {
        saveSkippedDates(id, [...series.skippedDates, date])
        created = createReminder(draft)
        db.prepare(
          `UPDATE reminders SET series_id = ?, series_date = ?, status = ?,
             notified_occurrence = ?, notified_slot = ? WHERE id = ?`
        ).run(
          id,
          date,
          announced ? reminderStatus.notified : reminderStatus.pending,
          announced ? key : null,
          announced && series.notifiedOccurrence === key ? series.notifiedSlot : null,
          created.id
        )
      })
      return requiredReminder(created!.id)
    },
    skipOccurrence: (id, date) => {
      const series = requiredReminder(id)
      requiredOccurrence(series, date)
      saveSkippedDates(id, [...series.skippedDates, date])
      return requiredReminder(id)
    },
    restoreOccurrence: (id, date) => {
      const series = requiredReminder(id)
      if (!series.skippedDates.includes(date)) throw new ValidationError(errorCodes.not_found)
      const replacement = allReminders().find(
        (item) => item.seriesId === id && item.seriesDate === date
      )
      const key = `${date}T${series.timeLocal}`
      // The replacement may have announced this same event already.
      const announced =
        replacement?.notifiedOccurrence === key &&
        (series.notifiedOccurrence === null || series.notifiedOccurrence < key)
      withTransaction(() => {
        if (announced)
          db.prepare(
            'UPDATE reminders SET status = ?, notified_occurrence = ?, notified_slot = ? WHERE id = ?'
          ).run(reminderStatus.notified, key, replacement.notifiedSlot, id)
        db.prepare('DELETE FROM reminders WHERE series_id = ? AND series_date = ?').run(id, date)
        saveSkippedDates(
          id,
          series.skippedDates.filter((item) => item !== date)
        )
      })
      return requiredReminder(id)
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
            JSON.stringify(item.skippedDates),
            item.seriesId,
            item.seriesDate,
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
