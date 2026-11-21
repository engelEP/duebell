import { describe, expect, it } from 'vitest'
import type { Reminder, Template } from '../types'
import { ValidationError, type ErrorCode } from '../errors'
import {
  MAX_BACKUP_BYTES,
  MAX_BACKUP_RECORDS,
  assertBackupSize,
  createBackup,
  parseBackup,
  serializeBackup
} from './backup'

const exportedAt = '2026-11-12T18:30:00.000Z'

function template(id = 'tpl-nomina'): Template {
  return {
    id,
    name: 'Nómina',
    note: null,
    timeLocal: '09:00',
    leadHours: 1,
    repeatMinutes: 15,
    recurrence: { kind: 'monthly', daysOfMonth: [31, 15] },
    createdAt: exportedAt,
    updatedAt: exportedAt
  }
}

function reminder(id = 'rem-nomina', templateId: string | null = 'tpl-nomina'): Reminder {
  return {
    ...template('ignored'),
    id,
    paused: false,
    status: 'notified',
    notifiedOccurrence: '2026-11-13T09:00',
    notifiedSlot: '2026-11-13T08:00',
    completedThrough: null,
    templateId
  }
}

function raw(): Record<string, unknown> {
  return JSON.parse(serializeBackup(createBackup([reminder()], [template()], exportedAt))) as Record<string, unknown>
}

function expectCode(mutate: (value: Record<string, unknown>) => void, code: ErrorCode): void {
  const value = raw()
  mutate(value)
  expect(() => parseBackup(JSON.stringify(value))).toThrow(new ValidationError(code))
}

describe('backup', () => {
  it('round-trips a backup and canonicalizes the month days', () => {
    const parsed = parseBackup(serializeBackup(createBackup([reminder()], [template()], exportedAt)))
    expect(parsed.format).toBe('duebell-backup')
    expect(parsed.version).toBe(2)
    expect(parsed.templates[0]?.recurrence).toEqual({ kind: 'monthly', daysOfMonth: [15, 31] })
    expect(parsed.reminders[0]).toMatchObject({
      id: 'rem-nomina',
      name: 'Nómina',
      status: 'notified',
      notifiedSlot: '2026-11-13T08:00',
      templateId: 'tpl-nomina'
    })
  })

  it('accepts an empty backup and a reminder whose template is absent', () => {
    const empty = parseBackup(
      JSON.stringify({
        format: 'duebell-backup',
        version: 1,
        exportedAt,
        reminders: [],
        templates: []
      })
    )
    expect(empty.reminders).toEqual([])
    expect(empty.templates).toEqual([])

    const value = raw()
    const reminders = value.reminders as Record<string, unknown>[]
    reminders[0]!.templateId = 'gone-template'
    expect(parseBackup(JSON.stringify(value)).reminders[0]?.templateId).toBe('gone-template')
  })

  it('accepts a byte-order mark and rejects text that is not a backup', () => {
    const text = serializeBackup(createBackup([reminder()], [template()], exportedAt))
    expect(parseBackup(`\uFEFF${text}`).reminders).toHaveLength(1)
    expect(() => parseBackup('{')).toThrow(new ValidationError('invalid_backup'))
    expect(() => parseBackup('   ')).toThrow(new ValidationError('invalid_backup'))
    expect(() => parseBackup('[]')).toThrow(new ValidationError('invalid_backup'))
  })

  it('reads a version 1 backup and drops the amount', () => {
    const value = raw()
    value.version = 1
    for (const key of ['reminders', 'templates'] as const) {
      for (const item of value[key] as Record<string, unknown>[]) {
        item.amountCents = 150000
        item.currency = 'mxn'
      }
    }
    const parsed = parseBackup(JSON.stringify(value))
    expect(parsed.version).toBe(2)
    expect(parsed.reminders[0]).not.toHaveProperty('amountCents')
    expect(parsed.reminders[0]?.name).toBe('Nómina')
    expect(parsed.templates[0]?.timeLocal).toBe('09:00')
  })

  it('rejects a different version, extra fields, duplicate ids, and invalid values', () => {
    expectCode((value) => {
      value.version = 3
    }, 'unsupported_backup')
    expectCode((value) => {
      value.version = 1
    }, 'invalid_backup')
    expectCode((value) => {
      value.format = 'sqlite'
    }, 'invalid_backup')
    expectCode((value) => {
      value.extra = true
    }, 'invalid_backup')
    expectCode((value) => {
      const reminders = value.reminders as unknown[]
      reminders.push(structuredClone(reminders[0]))
    }, 'invalid_backup')
    expectCode((value) => {
      const reminders = value.reminders as Record<string, unknown>[]
      reminders[0]!.status = 'late'
    }, 'invalid_backup')
    expectCode((value) => {
      const reminders = value.reminders as Record<string, unknown>[]
      reminders[0]!.notifiedOccurrence = '2026-02-31T09:00'
    }, 'invalid_backup')
    expectCode((value) => {
      const reminders = value.reminders as Record<string, unknown>[]
      reminders[0]!.name = ' Nómina'
    }, 'invalid_backup')
    expectCode((value) => {
      const reminders = value.reminders as Record<string, unknown>[]
      reminders[0]!.amountCents = 100
    }, 'invalid_backup')
    expectCode((value) => {
      const reminders = value.reminders as Record<string, unknown>[]
      const recurrence = reminders[0]!.recurrence as Record<string, unknown>
      recurrence.extra = true
    }, 'invalid_backup')
    expectCode((value) => {
      value.reminders = Array.from({ length: MAX_BACKUP_RECORDS + 1 }, () => ({}))
    }, 'invalid_backup_size')
  })

  it('checks the file size before the contents are trusted', () => {
    expect(() => assertBackupSize(0)).toThrow(new ValidationError('invalid_backup'))
    expect(() => assertBackupSize(MAX_BACKUP_BYTES + 1)).toThrow(new ValidationError('invalid_backup_size'))
    expect(() => assertBackupSize(MAX_BACKUP_BYTES)).not.toThrow()
  })
})
