import { describe, expect, it } from 'vitest'
import { buildMonthEntries } from './calendar'
import type { Reminder } from '../types'

function reminder(
  overrides: Pick<Reminder, 'id' | 'name' | 'timeLocal' | 'recurrence'> & Partial<Reminder>
): Reminder {
  return {
    note: null,
    leadHours: 1,
    repeatMinutes: 0,
    paused: false,
    status: 'pending',
    notifiedOccurrence: null,
    notifiedSlot: null,
    completedThrough: null,
    skippedDates: [],
    seriesId: null,
    seriesDate: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides
  }
}

describe('buildMonthEntries', () => {
  it('shows two reminders at different times on the same day', () => {
    const entries = buildMonthEntries(
      [
        reminder({
          id: 'books',
          name: 'Registros contables',
          timeLocal: '09:00',
          recurrence: { kind: 'monthly', daysOfMonth: [10] }
        }),
        reminder({
          id: 'phone',
          name: 'Internet y teléfono',
          timeLocal: '16:00',
          recurrence: { kind: 'monthly', daysOfMonth: [10] }
        })
      ],
      2026,
      11
    )
    expect(entries['2026-11-10']?.map((entry) => `${entry.time} ${entry.name}`)).toEqual([
      '09:00 Registros contables',
      '16:00 Internet y teléfono'
    ])
  })

  it('steps every six months from the start month, not five', () => {
    const item = reminder({
      id: 'test-2',
      name: 'test 2',
      timeLocal: '09:00',
      recurrence: { kind: 'everyNMonths', intervalMonths: 6, anchorMonth: 11, dayOfMonth: 13 },
      createdAt: '2026-11-13T15:21:28.841Z'
    })
    const now = new Date(2026, 10, 13, 9, 21, 0, 0)
    expect(buildMonthEntries([item], 2026, 11, now)['2026-11-13']?.[0]?.name).toBe('test 2')
    expect(buildMonthEntries([item], 2027, 4, now)['2027-04-13']).toBeUndefined()
    expect(buildMonthEntries([item], 2027, 5, now)['2027-05-13']?.[0]?.name).toBe('test 2')
    expect(buildMonthEntries([item], 2027, 11, now)['2027-11-13']?.[0]?.name).toBe('test 2')
  })

  it('keeps a five-month series on the months counted from its start', () => {
    const item = reminder({
      id: 'five',
      name: 'Cada cinco',
      timeLocal: '09:00',
      recurrence: { kind: 'everyNMonths', intervalMonths: 5, anchorMonth: 11, dayOfMonth: 13 },
      createdAt: '2026-11-13T15:21:28.841Z'
    })
    const now = new Date(2026, 10, 13, 9, 21, 0, 0)
    expect(buildMonthEntries([item], 2026, 11, now)['2026-11-13']?.[0]?.name).toBe('Cada cinco')
    expect(buildMonthEntries([item], 2027, 4, now)['2027-04-13']?.[0]?.name).toBe('Cada cinco')
    expect(buildMonthEntries([item], 2027, 5, now)['2027-05-13']).toBeUndefined()
    expect(buildMonthEntries([item], 2027, 9, now)['2027-09-13']?.[0]?.name).toBe('Cada cinco')
  })

  it('shows the starting month when the reminder is created later that day', () => {
    const created = new Date(2026, 10, 13, 9, 18, 0, 0)
    const item = reminder({
      id: 'test',
      name: 'test test',
      timeLocal: '09:00',
      recurrence: { kind: 'everyNMonths', intervalMonths: 2, anchorMonth: 11, dayOfMonth: 13 },
      createdAt: created.toISOString()
    })
    const start = buildMonthEntries([item], 2026, 11, created)
    const next = buildMonthEntries([item], 2027, 1, created)
    expect(start['2026-11-13']?.[0]?.name).toBe('test test')
    expect(next['2027-01-13']?.[0]?.name).toBe('test test')
  })

  it('omits a recurring occurrence from before the reminder existed', () => {
    const entries = buildMonthEntries(
      [
        reminder({
          id: 'books',
          name: 'Registros contables',
          timeLocal: '09:00',
          recurrence: { kind: 'monthly', daysOfMonth: [10] },
          createdAt: '2026-11-12T18:30:00.000Z'
        })
      ],
      2026,
      11
    )
    expect(entries['2026-11-10']).toBeUndefined()
  })

  it('omits a paused reminder and keeps an active one on the same day', () => {
    const entries = buildMonthEntries(
      [
        reminder({
          id: 'power',
          name: 'Luz',
          timeLocal: '09:00',
          recurrence: { kind: 'monthly', daysOfMonth: [10] },
          paused: true
        }),
        reminder({
          id: 'phone',
          name: 'Internet y teléfono',
          timeLocal: '16:00',
          recurrence: { kind: 'monthly', daysOfMonth: [10] }
        })
      ],
      2026,
      11
    )
    expect(entries['2026-11-10']?.map((entry) => entry.name)).toEqual(['Internet y teléfono'])
  })

  it('keeps a one-shot and a completed occurrence visible', () => {
    const entries = buildMonthEntries(
      [
        reminder({
          id: 'once',
          name: 'Pago único',
          timeLocal: '09:00',
          recurrence: { kind: 'none', date: '2026-11-10' },
          createdAt: '2026-11-12T18:30:00.000Z'
        }),
        reminder({
          id: 'done-books',
          name: 'Registros listos',
          timeLocal: '09:00',
          recurrence: { kind: 'monthly', daysOfMonth: [10] },
          completedThrough: '2026-11-10T09:00'
        })
      ],
      2026,
      11,
      new Date(2026, 10, 9, 12, 0, 0, 0)
    )
    expect(entries['2026-11-10']?.map((entry) => `${entry.tone} ${entry.name}`)).toEqual([
      'pending Pago único',
      'done Registros listos'
    ])
    const after = buildMonthEntries(
      [
        reminder({
          id: 'once',
          name: 'Pago único',
          timeLocal: '09:00',
          recurrence: { kind: 'none', date: '2026-11-10' },
          createdAt: '2026-11-01T00:00:00.000Z'
        })
      ],
      2026,
      11,
      new Date(2026, 10, 10, 9, 0, 0, 0)
    )
    expect(after['2026-11-10']?.[0]?.tone).toBe('done')
  })

  it('leaves out a skipped day and marks the event that replaces it', () => {
    const entries = buildMonthEntries(
      [
        reminder({
          id: 'friday',
          name: 'Transferencias',
          timeLocal: '09:00',
          recurrence: { kind: 'weekly', weekdays: [5] },
          skippedDates: ['2026-11-13']
        }),
        reminder({
          id: 'moved',
          name: 'Transferencias',
          timeLocal: '10:00',
          recurrence: { kind: 'none', date: '2026-11-12' },
          seriesId: 'friday',
          seriesDate: '2026-11-13'
        })
      ],
      2026,
      11,
      new Date(2026, 10, 9, 12, 0, 0, 0)
    )
    expect(entries['2026-11-13']).toBeUndefined()
    expect(entries['2026-11-12']?.[0]).toMatchObject({ id: 'moved', movedFrom: '2026-11-13' })
    expect(entries['2026-11-20']?.[0]).toMatchObject({ id: 'friday', movedFrom: null })
  })

  it('marks the current occurrence passed after its hour', () => {
    const entries = buildMonthEntries(
      [
        reminder({
          id: 'friday',
          name: 'Transferencias',
          timeLocal: '09:00',
          recurrence: { kind: 'weekly', weekdays: [5] },
          status: 'notified',
          notifiedOccurrence: '2026-11-13T09:00'
        })
      ],
      2026,
      11,
      new Date(2026, 10, 13, 9, 5, 0, 0)
    )
    expect(entries['2026-11-13']?.[0]?.tone).toBe('passed')
    expect(entries['2026-11-20']?.[0]?.tone).toBe('pending')
  })

  it('marks an earlier occurrence done once the next cycle has started', () => {
    const entries = buildMonthEntries(
      [
        reminder({
          id: 'friday',
          name: 'Transferencias',
          timeLocal: '09:00',
          leadHours: 1,
          recurrence: { kind: 'weekly', weekdays: [5] },
          status: 'notified',
          notifiedOccurrence: '2026-11-13T09:00',
          createdAt: '2026-11-01T00:00:00.000Z'
        })
      ],
      2026,
      11,
      new Date(2026, 10, 20, 8, 0, 0, 0)
    )
    expect(entries['2026-11-06']?.[0]?.tone).toBe('done')
    expect(entries['2026-11-13']?.[0]?.tone).toBe('done')
    expect(entries['2026-11-20']?.[0]?.tone).toBe('pending')
  })
})
