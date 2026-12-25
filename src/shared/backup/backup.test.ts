import { describe, expect, it } from 'vitest'
import type { Reminder } from '../types'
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

function reminder(id = 'rem-nomina'): Reminder {
  return {
    id,
    name: 'Nómina',
    note: null,
    timeLocal: '09:00',
    leadHours: 1,
    repeatMinutes: 15,
    recurrence: { kind: 'monthly', daysOfMonth: [31, 15] },
    paused: false,
    status: 'notified',
    notifiedOccurrence: '2026-11-13T09:00',
    notifiedSlot: '2026-11-13T08:00',
    completedThrough: null,
    skippedDates: [],
    seriesId: null,
    seriesDate: null,
    createdAt: exportedAt,
    updatedAt: exportedAt
  }
}

function raw(): Record<string, unknown> {
  return JSON.parse(serializeBackup(createBackup([reminder()], exportedAt))) as Record<
    string,
    unknown
  >
}

function rawVersion3(): Record<string, unknown> {
  const value = raw()
  value.version = 3
  for (const item of value.reminders as Record<string, unknown>[]) {
    delete item.skippedDates
    delete item.seriesId
    delete item.seriesDate
  }
  return value
}

function rawVersion2(): Record<string, unknown> {
  const value = rawVersion3()
  value.version = 2
  for (const item of value.reminders as Record<string, unknown>[]) item.templateId = 'tpl-nomina'
  value.templates = [{ id: 'tpl-nomina', name: 'Nómina' }]
  return value
}

function expectCode(mutate: (value: Record<string, unknown>) => void, code: ErrorCode): void {
  const value = raw()
  mutate(value)
  expect(() => parseBackup(JSON.stringify(value))).toThrow(new ValidationError(code))
}

describe('backup', () => {
  it('round-trips a backup and canonicalizes the month days', () => {
    const parsed = parseBackup(serializeBackup(createBackup([reminder()], exportedAt)))
    expect(parsed.format).toBe('duebell-backup')
    expect(parsed.version).toBe(4)
    expect(parsed.reminders[0]?.recurrence).toEqual({ kind: 'monthly', daysOfMonth: [15, 31] })
    expect(parsed.reminders[0]).toMatchObject({
      id: 'rem-nomina',
      name: 'Nómina',
      status: 'notified',
      notifiedSlot: '2026-11-13T08:00'
    })
  })

  it('accepts an empty backup from an earlier version', () => {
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
  })

  it('accepts a byte-order mark and rejects text that is not a backup', () => {
    const text = serializeBackup(createBackup([reminder()], exportedAt))
    expect(parseBackup(`\uFEFF${text}`).reminders).toHaveLength(1)
    expect(() => parseBackup('{')).toThrow(new ValidationError('invalid_backup'))
    expect(() => parseBackup('   ')).toThrow(new ValidationError('invalid_backup'))
    expect(() => parseBackup('[]')).toThrow(new ValidationError('invalid_backup'))
  })

  it('reads a version 3 backup, which has no changed days', () => {
    expect(parseBackup(JSON.stringify(rawVersion3()))).toEqual(parseBackup(JSON.stringify(raw())))
  })

  it('keeps the changed days of a series and rejects broken ones', () => {
    const series = { ...reminder(), skippedDates: ['2026-12-31', '2026-12-15'] }
    const changed: Reminder = {
      ...reminder('rem-changed'),
      recurrence: { kind: 'none', date: '2026-12-14' },
      seriesId: series.id,
      seriesDate: '2026-12-15'
    }
    const parsed = parseBackup(serializeBackup(createBackup([series, changed], exportedAt)))
    expect(parsed.reminders[0]?.skippedDates).toEqual(['2026-12-15', '2026-12-31'])
    expect(parsed.reminders[1]).toMatchObject({ seriesId: series.id, seriesDate: '2026-12-15' })
    const broken: Partial<Reminder>[] = [
      { skippedDates: ['2026-02-31'] },
      { skippedDates: ['2026-12-15', '2026-12-15'] },
      { seriesId: 'other', seriesDate: null },
      { seriesId: 'other', seriesDate: '2026-12-15' },
      { recurrence: { kind: 'none', date: '2026-12-14' }, skippedDates: ['2026-12-15'] }
    ]
    for (const fields of broken) {
      const text = serializeBackup(createBackup([{ ...reminder(), ...fields }], exportedAt))
      expect(() => parseBackup(text)).toThrow(new ValidationError('invalid_backup'))
    }
  })

  it('reads a version 2 backup and drops the templates', () => {
    const parsed = parseBackup(JSON.stringify(rawVersion2()))
    expect(parsed).toEqual(parseBackup(JSON.stringify(raw())))
    expect(parsed).not.toHaveProperty('templates')
    expect(parsed.reminders[0]).not.toHaveProperty('templateId')
  })

  it('reads a version 1 backup and drops the amount', () => {
    const value = rawVersion2()
    value.version = 1
    for (const item of value.reminders as Record<string, unknown>[]) {
      item.amountCents = 150000
      item.currency = 'mxn'
    }
    expect(parseBackup(JSON.stringify(value))).toEqual(parseBackup(JSON.stringify(raw())))
  })

  it('rejects a different version, extra fields, duplicate ids, and invalid values', () => {
    expectCode((value) => {
      value.version = 5
    }, 'unsupported_backup')
    expectCode((value) => {
      value.version = 3
    }, 'invalid_backup')
    expectCode((value) => {
      value.version = 1
    }, 'invalid_backup')
    expectCode((value) => {
      value.version = 2
    }, 'invalid_backup')
    expectCode((value) => {
      value.templates = []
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
    expect(() => assertBackupSize(MAX_BACKUP_BYTES + 1)).toThrow(
      new ValidationError('invalid_backup_size')
    )
    expect(() => assertBackupSize(MAX_BACKUP_BYTES)).not.toThrow()
  })
})
