import { isRealDate, parseTimeLocal } from '../dates'
import { errorCodes, ValidationError } from '../errors'
import { isReminderStatus, type Reminder, type ReminderStatus, type Template, type TemplateDraft } from '../types'
import { parseId, parseReminderDraft, parseTemplateDraft } from '../validate'

export const BACKUP_FORMAT = 'duebell-backup' as const
export const BACKUP_VERSION = 2 as const
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024
export const MAX_BACKUP_RECORDS = 20_000

const TIMESTAMP = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):(\d{2})(?:\.\d{1,3})?Z$/
const OCCURRENCE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/
const TEMPLATE_KEYS = [
  'id',
  'name',
  'note',
  'timeLocal',
  'leadHours',
  'repeatMinutes',
  'recurrence',
  'createdAt',
  'updatedAt'
] as const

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
  'templateId',
  'createdAt',
  'updatedAt'
] as const

const LEGACY_MONEY_KEYS = ['amountCents', 'currency'] as const

const ROOT_KEYS = ['format', 'version', 'exportedAt', 'reminders', 'templates'] as const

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
  templates: Template[]
}

export interface DataCounts {
  reminderCount: number
  templateCount: number
}

export type BackupSaveResult = { status: 'cancelled' } | { status: 'saved'; fileName: string }

export type BackupPreview =
  | { status: 'cancelled' }
  | { status: 'ready'; reminderCount: number; templateCount: number; exportedAt: string }

export function assertBackupSize(bytes: number): void {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new ValidationError(errorCodes.invalid_backup)
  if (bytes > MAX_BACKUP_BYTES) throw new ValidationError(errorCodes.invalid_backup_size)
}

export function createBackup(reminders: Reminder[], templates: Template[], exportedAt: string): BackupDocument {
  if (reminders.length > MAX_BACKUP_RECORDS || templates.length > MAX_BACKUP_RECORDS) {
    throw new ValidationError(errorCodes.invalid_backup_size)
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    reminders: reminders.map(reminderRecord),
    templates: templates.map(templateRecord)
  }
}

export function serializeBackup(document: BackupDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`
}

export function parseBackup(text: string): BackupDocument {
  if (typeof text !== 'string') throw new ValidationError(errorCodes.invalid_backup)
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) throw new ValidationError(errorCodes.invalid_backup_size)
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
    templateId: reminder.templateId,
    createdAt: reminder.createdAt,
    updatedAt: reminder.updatedAt
  }
}

function templateRecord(template: Template): Template {
  return {
    id: template.id,
    name: template.name,
    note: template.note,
    timeLocal: template.timeLocal,
    leadHours: template.leadHours,
    repeatMinutes: template.repeatMinutes,
    recurrence: template.recurrence,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt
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
  if (typeof value !== 'string' || !isReminderStatus(value)) throw new ValidationError(errorCodes.invalid_backup)
  return value
}

function assertRecurrence(value: unknown): void {
  if (!isRecord(value) || typeof value.kind !== 'string') throw new ValidationError(errorCodes.invalid_backup)
  if (value.kind === 'everyNMonths') {
    const keys = Object.keys(value)
    const allowed = new Set(['kind', 'intervalMonths', 'anchorMonth', 'dayOfMonth', 'anchorYear'])
    const required = ['kind', 'intervalMonths', 'anchorMonth', 'dayOfMonth']
    if (keys.some((key) => !allowed.has(key)) || required.some((key) => !Object.hasOwn(value, key))) {
      throw new ValidationError(errorCodes.invalid_backup)
    }
    return
  }
  const keys = RECURRENCE_KEYS[value.kind]
  if (!keys) throw new ValidationError(errorCodes.invalid_backup)
  assertKeys(value, keys)
}

function withoutLegacyMoney(value: Record<string, unknown>, version: number): Record<string, unknown> {
  if (version !== 1) return value
  if (!LEGACY_MONEY_KEYS.every((key) => Object.hasOwn(value, key))) throw new ValidationError(errorCodes.invalid_backup)
  const next = { ...value }
  for (const key of LEGACY_MONEY_KEYS) delete next[key]
  return next
}

function contentOf(value: Record<string, unknown>): TemplateDraft {
  assertRecurrence(value.recurrence)
  const draft = parseTemplateDraft(value)
  if (value.name !== draft.name || value.note !== draft.note || value.timeLocal !== draft.timeLocal) {
    throw new ValidationError(errorCodes.invalid_backup)
  }
  if (value.leadHours !== draft.leadHours || value.repeatMinutes !== draft.repeatMinutes) {
    throw new ValidationError(errorCodes.invalid_backup)
  }
  return draft
}

function uniqueIds(ids: string[]): void {
  if (new Set(ids).size !== ids.length) throw new ValidationError(errorCodes.invalid_backup)
}

function parseDocument(value: unknown): BackupDocument {
  if (!isRecord(value)) throw new ValidationError(errorCodes.invalid_backup)
  assertKeys(value, ROOT_KEYS)
  if (value.format !== BACKUP_FORMAT) throw new ValidationError(errorCodes.invalid_backup)
  if (value.version !== 1 && value.version !== BACKUP_VERSION) throw new ValidationError(errorCodes.unsupported_backup)
  const version = value.version === 1 ? 1 : BACKUP_VERSION
  if (!Array.isArray(value.reminders) || !Array.isArray(value.templates)) throw new ValidationError(errorCodes.invalid_backup)
  if (value.reminders.length > MAX_BACKUP_RECORDS || value.templates.length > MAX_BACKUP_RECORDS) {
    throw new ValidationError(errorCodes.invalid_backup_size)
  }

  const templates = value.templates.map((item) => parseTemplate(item, version))
  const reminders = value.reminders.map((item) => parseReminder(item, version))
  uniqueIds(templates.map((item) => item.id))
  uniqueIds(reminders.map((item) => item.id))

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: parseTimestamp(value.exportedAt),
    reminders,
    templates
  }
}

function parseTemplate(value: unknown, version: number): Template {
  if (!isRecord(value)) throw new ValidationError(errorCodes.invalid_backup)
  const record = withoutLegacyMoney(value, version)
  assertKeys(record, TEMPLATE_KEYS)
  const draft = contentOf(record)
  return {
    ...draft,
    id: parseId(record.id),
    createdAt: parseTimestamp(record.createdAt),
    updatedAt: parseTimestamp(record.updatedAt)
  }
}

function parseReminder(value: unknown, version: number): Reminder {
  if (!isRecord(value)) throw new ValidationError(errorCodes.invalid_backup)
  const record = withoutLegacyMoney(value, version)
  assertKeys(record, REMINDER_KEYS)
  const draft = parseReminderDraft({ ...contentOf(record), paused: record.paused })
  if (typeof record.paused !== 'boolean' || draft.paused !== record.paused) throw new ValidationError(errorCodes.invalid_backup)
  const templateId = record.templateId === null ? null : parseId(record.templateId)
  return {
    ...draft,
    id: parseId(record.id),
    status: parseStatus(record.status),
    notifiedOccurrence: parseOccurrence(record.notifiedOccurrence),
    notifiedSlot: parseOccurrence(record.notifiedSlot),
    completedThrough: parseOccurrence(record.completedThrough),
    templateId,
    createdAt: parseTimestamp(record.createdAt),
    updatedAt: parseTimestamp(record.updatedAt)
  }
}
