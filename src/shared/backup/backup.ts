import { isRealDate, parseTimeLocal } from '../dates'
import { errorCodes, ValidationError } from '../errors'
import { isReminderStatus, type Reminder, type ReminderDraft, type ReminderStatus } from '../types'
import { parseDate, parseId, parseReminderDraft } from '../validate'

export const BACKUP_FORMAT = 'duebell-backup' as const
export const BACKUP_VERSION = 4 as const
type BackupVersion = 1 | 2 | 3 | typeof BACKUP_VERSION
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024
export const MAX_BACKUP_RECORDS = 20_000

const TIMESTAMP = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):(\d{2})(?:\.\d{1,3})?Z$/
const OCCURRENCE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/

const REMINDER_KEYS = [
  'id',
  'name',
  'note',
  'timeLocal',
  'leadHours',
  'repeatMinutes',
  'recurrence',
  'paused',
  'status',
  'notifiedOccurrence',
  'notifiedSlot',
  'completedThrough',
  'skippedDates',
  'seriesId',
  'seriesDate',
  'createdAt',
  'updatedAt'
] as const

// Fields that older versions wrote and duebell no longer keeps.
const RETIRED_REMINDER_KEYS: Record<BackupVersion, readonly string[]> = {
  1: ['amountCents', 'currency', 'templateId'],
  2: ['templateId'],
  3: [],
  4: []
}

// Fields that versions 1 to 3 did not have.
const ADDED_REMINDER_FIELDS = { skippedDates: [], seriesId: null, seriesDate: null }

const ROOT_KEYS = ['format', 'version', 'exportedAt', 'reminders'] as const

const RECURRENCE_KEYS: Record<string, readonly string[]> = {
  none: ['kind', 'date'],
  monthly: ['kind', 'daysOfMonth'],
  weekly: ['kind', 'weekdays'],
  everyNMonths: ['kind', 'intervalMonths', 'anchorMonth', 'dayOfMonth']
}

export interface BackupDocument {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  reminders: Reminder[]
}

export interface DataCounts {
  reminderCount: number
}

export type BackupSaveResult = { status: 'cancelled' } | { status: 'saved'; fileName: string }

export type BackupPreview =
  { status: 'cancelled' } | { status: 'ready'; reminderCount: number; exportedAt: string }

export function assertBackupSize(bytes: number): void {
  if (!Number.isSafeInteger(bytes) || bytes <= 0)
    throw new ValidationError(errorCodes.invalid_backup)
  if (bytes > MAX_BACKUP_BYTES) throw new ValidationError(errorCodes.invalid_backup_size)
}

export function createBackup(reminders: Reminder[], exportedAt: string): BackupDocument {
  if (reminders.length > MAX_BACKUP_RECORDS) {
    throw new ValidationError(errorCodes.invalid_backup_size)
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    reminders: reminders.map(reminderRecord)
  }
}

export function serializeBackup(document: BackupDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`
}

export function parseBackup(text: string): BackupDocument {
  if (typeof text !== 'string') throw new ValidationError(errorCodes.invalid_backup)
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES)
    throw new ValidationError(errorCodes.invalid_backup_size)
  const payload = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  if (payload.trim().length === 0) throw new ValidationError(errorCodes.invalid_backup)
  let value: unknown
  try {
    value = JSON.parse(payload) as unknown
  } catch {
    throw new ValidationError(errorCodes.invalid_backup)
  }
  try {
    return parseDocument(value)
  } catch (error) {
    if (
      error instanceof ValidationError &&
      (error.code === errorCodes.invalid_backup ||
        error.code === errorCodes.invalid_backup_size ||
        error.code === errorCodes.unsupported_backup)
    ) {
      throw error
    }
    throw new ValidationError(errorCodes.invalid_backup)
  }
}

function reminderRecord(reminder: Reminder): Reminder {
  return {
    id: reminder.id,
    name: reminder.name,
    note: reminder.note,
    timeLocal: reminder.timeLocal,
    leadHours: reminder.leadHours,
    repeatMinutes: reminder.repeatMinutes,
    recurrence: reminder.recurrence,
    paused: reminder.paused,
    status: reminder.status,
    notifiedOccurrence: reminder.notifiedOccurrence,
    notifiedSlot: reminder.notifiedSlot,
    completedThrough: reminder.completedThrough,
    skippedDates: reminder.skippedDates,
    seriesId: reminder.seriesId,
    seriesDate: reminder.seriesDate,
    createdAt: reminder.createdAt,
    updatedAt: reminder.updatedAt
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertKeys(value: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
    throw new ValidationError(errorCodes.invalid_backup)
  }
}

function parseTimestamp(value: unknown): string {
  if (typeof value !== 'string') throw new ValidationError(errorCodes.invalid_backup)
  const match = TIMESTAMP.exec(value)
  if (!match || !isRealDate(match[1])) throw new ValidationError(errorCodes.invalid_backup)
  parseTimeLocal(match[2])
  if (Number(match[3]) > 59) throw new ValidationError(errorCodes.invalid_backup)
  return value
}

function parseOccurrence(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string') throw new ValidationError(errorCodes.invalid_backup)
  const match = OCCURRENCE.exec(value)
  if (!match || !isRealDate(match[1])) throw new ValidationError(errorCodes.invalid_backup)
  parseTimeLocal(match[2])
  return value
}

function parseStatus(value: unknown): ReminderStatus {
  if (typeof value !== 'string' || !isReminderStatus(value))
    throw new ValidationError(errorCodes.invalid_backup)
  return value
}

function assertRecurrence(value: unknown): void {
  if (!isRecord(value) || typeof value.kind !== 'string')
    throw new ValidationError(errorCodes.invalid_backup)
  if (value.kind === 'everyNMonths') {
    const keys = Object.keys(value)
    const allowed = new Set(['kind', 'intervalMonths', 'anchorMonth', 'dayOfMonth', 'anchorYear'])
    const required = ['kind', 'intervalMonths', 'anchorMonth', 'dayOfMonth']
    if (
      keys.some((key) => !allowed.has(key)) ||
      required.some((key) => !Object.hasOwn(value, key))
    ) {
      throw new ValidationError(errorCodes.invalid_backup)
    }
    return
  }
  const keys = RECURRENCE_KEYS[value.kind]
  if (!keys) throw new ValidationError(errorCodes.invalid_backup)
  assertKeys(value, keys)
}

function isBackupVersion(value: unknown): value is BackupVersion {
  return value === 1 || value === 2 || value === 3 || value === BACKUP_VERSION
}

function currentFields(
  value: Record<string, unknown>,
  version: BackupVersion
): Record<string, unknown> {
  const retired = RETIRED_REMINDER_KEYS[version]
  if (!retired.every((key) => Object.hasOwn(value, key)))
    throw new ValidationError(errorCodes.invalid_backup)
  const next = { ...value }
  for (const key of retired) delete next[key]
  if (version === BACKUP_VERSION) return next
  if (Object.keys(ADDED_REMINDER_FIELDS).some((key) => Object.hasOwn(next, key)))
    throw new ValidationError(errorCodes.invalid_backup)
  return { ...next, ...ADDED_REMINDER_FIELDS }
}

function draftOf(value: Record<string, unknown>): ReminderDraft {
  assertRecurrence(value.recurrence)
  const draft = parseReminderDraft(value)
  if (
    value.name !== draft.name ||
    value.note !== draft.note ||
    value.timeLocal !== draft.timeLocal
  ) {
    throw new ValidationError(errorCodes.invalid_backup)
  }
  if (value.leadHours !== draft.leadHours || value.repeatMinutes !== draft.repeatMinutes) {
    throw new ValidationError(errorCodes.invalid_backup)
  }
  return draft
}

function parseSkippedDates(value: unknown, recurring: boolean): string[] {
  if (!Array.isArray(value)) throw new ValidationError(errorCodes.invalid_backup)
  const dates = value.map(parseDate)
  if (new Set(dates).size !== dates.length || (dates.length > 0 && !recurring))
    throw new ValidationError(errorCodes.invalid_backup)
  return dates.sort()
}

function parseSeriesLink(
  value: Record<string, unknown>,
  recurring: boolean
): Pick<Reminder, 'seriesId' | 'seriesDate'> {
  if (value.seriesId === null && value.seriesDate === null)
    return { seriesId: null, seriesDate: null }
  if (recurring) throw new ValidationError(errorCodes.invalid_backup)
  return { seriesId: parseId(value.seriesId), seriesDate: parseDate(value.seriesDate) }
}

function uniqueIds(ids: string[]): void {
  if (new Set(ids).size !== ids.length) throw new ValidationError(errorCodes.invalid_backup)
}

function parseDocument(value: unknown): BackupDocument {
  if (!isRecord(value)) throw new ValidationError(errorCodes.invalid_backup)
  if (value.format !== BACKUP_FORMAT) throw new ValidationError(errorCodes.invalid_backup)
  const { version } = value
  if (!isBackupVersion(version)) throw new ValidationError(errorCodes.unsupported_backup)
  // Versions 1 and 2 also carried templates. The list has to be there, but its contents are ignored.
  const legacy = version < 3
  assertKeys(value, legacy ? [...ROOT_KEYS, 'templates'] : ROOT_KEYS)
  if (!Array.isArray(value.reminders)) throw new ValidationError(errorCodes.invalid_backup)
  if (legacy && !Array.isArray(value.templates))
    throw new ValidationError(errorCodes.invalid_backup)
  if (value.reminders.length > MAX_BACKUP_RECORDS)
    throw new ValidationError(errorCodes.invalid_backup_size)

  const reminders = value.reminders.map((item) => parseReminder(item, version))
  uniqueIds(reminders.map((item) => item.id))

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: parseTimestamp(value.exportedAt),
    reminders
  }
}

function parseReminder(value: unknown, version: BackupVersion): Reminder {
  if (!isRecord(value)) throw new ValidationError(errorCodes.invalid_backup)
  const record = currentFields(value, version)
  assertKeys(record, REMINDER_KEYS)
  const draft = draftOf(record)
  const recurring = draft.recurrence.kind !== 'none'
  return {
    ...draft,
    id: parseId(record.id),
    status: parseStatus(record.status),
    notifiedOccurrence: parseOccurrence(record.notifiedOccurrence),
    notifiedSlot: parseOccurrence(record.notifiedSlot),
    completedThrough: parseOccurrence(record.completedThrough),
    skippedDates: parseSkippedDates(record.skippedDates, recurring),
    ...parseSeriesLink(record, recurring),
    createdAt: parseTimestamp(record.createdAt),
    updatedAt: parseTimestamp(record.updatedAt)
  }
}
