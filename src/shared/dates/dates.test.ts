import { describe, expect, it } from 'vitest'
import {
  addMonthsClamped,
  cycleOccurrence,
  deriveStatus,
  nextOccurrence,
  notificationTarget,
  occurrenceKey,
  occurrenceOnDay,
  occurrencesInMonth,
  dueReminderSlot,
  remindAt,
  type Schedule
} from './dates'
import type { Recurrence } from '../types'

const payroll: Recurrence = { kind: 'monthly', daysOfMonth: [15, 31] }

function schedule(overrides: Partial<Schedule> & Pick<Schedule, 'recurrence'>): Schedule {
  return {
    timeLocal: '09:00',
    leadHours: 1,
    createdAt: new Date(2026, 0, 1, 0, 0, 0, 0),
    completedThrough: null,
    ...overrides
  }
}

describe('remindAt', () => {
  const occurrence = new Date(2026, 10, 17, 9, 0, 0, 0)

  it('stays on the occurrence when the lead is zero', () => {
    expect(remindAt(occurrence, 0).getTime()).toBe(occurrence.getTime())
  })

  it('moves back by hours, including across midnight', () => {
    expect(occurrenceKey(remindAt(occurrence, 10))).toBe('2026-11-16T23:00')
    expect(occurrenceKey(remindAt(occurrence, 24))).toBe('2026-11-16T09:00')
    expect(occurrenceKey(remindAt(new Date(2026, 2, 1, 9, 0, 0, 0), 24))).toBe('2026-02-28T09:00')
  })
})

describe('dueReminderSlot', () => {
  const occurrence = new Date(2026, 10, 17, 9, 0, 0, 0)

  it('starts one hour before and steps every 15 minutes until the event', () => {
    expect(dueReminderSlot(occurrence, 1, 15, null, new Date(2026, 10, 17, 7, 59, 0, 0))).toBeNull()
    expect(
      occurrenceKey(dueReminderSlot(occurrence, 1, 15, null, new Date(2026, 10, 17, 8, 10, 0, 0))!)
    ).toBe('2026-11-17T08:00')
    expect(
      dueReminderSlot(
        occurrence,
        1,
        15,
        new Date(2026, 10, 17, 8, 0, 0, 0),
        new Date(2026, 10, 17, 8, 10, 0, 0)
      )
    ).toBeNull()
    expect(
      occurrenceKey(
        dueReminderSlot(
          occurrence,
          1,
          15,
          new Date(2026, 10, 17, 8, 0, 0, 0),
          new Date(2026, 10, 17, 8, 16, 0, 0)
        )!
      )
    ).toBe('2026-11-17T08:15')
    expect(
      occurrenceKey(dueReminderSlot(occurrence, 1, 15, null, new Date(2026, 10, 17, 10, 0, 0, 0))!)
    ).toBe('2026-11-17T08:45')
    expect(
      dueReminderSlot(
        occurrence,
        1,
        15,
        new Date(2026, 10, 17, 8, 45, 0, 0),
        new Date(2026, 10, 17, 10, 0, 0, 0)
      )
    ).toBeNull()
  })

  it('uses an hourly step when the interval is one hour', () => {
    expect(
      occurrenceKey(dueReminderSlot(occurrence, 2, 60, null, new Date(2026, 10, 17, 8, 30, 0, 0))!)
    ).toBe('2026-11-17T08:00')
    expect(
      dueReminderSlot(
        occurrence,
        2,
        60,
        new Date(2026, 10, 17, 8, 0, 0, 0),
        new Date(2026, 10, 17, 8, 30, 0, 0)
      )
    ).toBeNull()
  })
})

describe('addMonthsClamped', () => {
  it('clamps the 31st onto the last day of February', () => {
    expect(addMonthsClamped(2026, 1, 31, 1)).toEqual({ year: 2026, month: 2, day: 28 })
    expect(addMonthsClamped(2024, 1, 31, 1)).toEqual({ year: 2024, month: 2, day: 29 })
  })

  it('crosses a year boundary without clamping a valid day', () => {
    expect(addMonthsClamped(2026, 12, 31, 1)).toEqual({ year: 2027, month: 1, day: 31 })
  })
})

describe('monthly occurrences', () => {
  it('keeps the 15th and clamps the 31st in February', () => {
    expect(occurrencesInMonth(payroll, '09:00', 2026, 2).map(occurrenceKey)).toEqual([
      '2026-02-15T09:00',
      '2026-02-28T09:00'
    ])
  })

  it('keeps both payroll days in a 31-day month', () => {
    expect(occurrencesInMonth(payroll, '09:00', 2026, 1).map(occurrenceKey)).toEqual([
      '2026-01-15T09:00',
      '2026-01-31T09:00'
    ])
  })

  it('collapses two configured days that clamp onto the same date', () => {
    expect(
      occurrencesInMonth({ kind: 'monthly', daysOfMonth: [30, 31] }, '09:00', 2026, 2).map(
        occurrenceKey
      )
    ).toEqual(['2026-02-28T09:00'])
  })
})

describe('weekly and every-n-months', () => {
  it('finds the next Friday after a Thursday', () => {
    const after = new Date(2026, 10, 12, 9, 0, 0, 0)
    expect(
      occurrenceKey(occurrenceOnDay({ kind: 'weekly', weekdays: [5] }, '09:00', 2026, 11, 13)!)
    ).toBe('2026-11-13T09:00')
    expect(occurrenceKey(nextOccurrence({ kind: 'weekly', weekdays: [5] }, '09:00', after)!)).toBe(
      '2026-11-13T09:00'
    )
    expect(
      occurrenceKey(
        nextOccurrence(
          { kind: 'weekly', weekdays: [5] },
          '09:00',
          new Date(2026, 10, 13, 9, 0, 0, 0)
        )!
      )
    ).toBe('2026-11-20T09:00')
  })

  it('lands on the anchor month and every second month after it', () => {
    const recurrence: Recurrence = {
      kind: 'everyNMonths',
      intervalMonths: 2,
      anchorMonth: 1,
      dayOfMonth: 1
    }
    expect(occurrencesInMonth(recurrence, '09:00', 2026, 1)).toHaveLength(1)
    expect(occurrencesInMonth(recurrence, '09:00', 2026, 2)).toHaveLength(0)
    expect(occurrencesInMonth(recurrence, '09:00', 2026, 3)).toHaveLength(1)
    expect(occurrencesInMonth(recurrence, '09:00', 2026, 11)).toHaveLength(1)
    expect(occurrencesInMonth(recurrence, '09:00', 2026, 12)).toHaveLength(0)
  })
})

describe('notification cycle', () => {
  it('announces a missed event only on its own day', () => {
    const tracked = {
      ...schedule({ recurrence: { kind: 'monthly', daysOfMonth: [17] } }),
      paused: false,
      status: 'pending' as const,
      notifiedOccurrence: null
    }
    const target = (now: Date): string | null => {
      const found = notificationTarget(tracked, now)
      return found && occurrenceKey(found)
    }
    expect(target(new Date(2026, 3, 17, 12, 0, 0, 0))).toBe('2026-04-17T09:00')
    expect(target(new Date(2026, 3, 17, 23, 59, 0, 0))).toBe('2026-04-17T09:00')
    expect(target(new Date(2026, 3, 18, 0, 0, 0, 0))).toBeNull()
    expect(target(new Date(2026, 3, 20, 12, 0, 0, 0))).toBeNull()
    expect(target(new Date(2026, 4, 17, 8, 0, 0, 0))).toBe('2026-05-17T09:00')
  })

  it('announces an event of the next day inside its lead time', () => {
    const base = schedule({ recurrence: { kind: 'monthly', daysOfMonth: [17] }, leadHours: 12 })
    const target = notificationTarget(
      { ...base, paused: false, status: 'pending', notifiedOccurrence: null },
      new Date(2026, 3, 16, 22, 0, 0, 0)
    )
    expect(occurrenceKey(target!)).toBe('2026-04-17T09:00')
  })

  it('does not notify an occurrence that was already sent', () => {
    const base = schedule({
      recurrence: { kind: 'monthly', daysOfMonth: [17] },
      createdAt: new Date(2026, 0, 1, 0, 0, 0, 0)
    })
    expect(
      notificationTarget(
        { ...base, paused: false, status: 'notified', notifiedOccurrence: '2026-04-17T09:00' },
        new Date(2026, 3, 17, 12, 0, 0, 0)
      )
    ).toBeNull()
  })

  it('moves a completed monthly cycle to the following occurrence', () => {
    const base = schedule({
      recurrence: payroll,
      createdAt: new Date(2026, 10, 12, 12, 30, 0, 0),
      completedThrough: '2026-11-15T09:00'
    })
    const later = new Date(2026, 10, 20, 12, 0, 0, 0)
    expect(occurrenceKey(cycleOccurrence(base, later)!)).toBe('2026-11-30T09:00')
    expect(
      notificationTarget(
        { ...base, paused: false, status: 'pending', notifiedOccurrence: null },
        later
      )
    ).toBeNull()
  })

  it('stays notified during the reminder window and passed once the hour arrives', () => {
    const base = schedule({
      recurrence: { kind: 'weekly', weekdays: [5] },
      leadHours: 1,
      createdAt: new Date(2026, 10, 1, 0, 0, 0, 0)
    })
    const tracked = {
      ...base,
      paused: false,
      status: 'notified' as const,
      notifiedOccurrence: '2026-11-13T09:00'
    }
    expect(deriveStatus(tracked, new Date(2026, 10, 13, 8, 10, 0, 0))).toBe('notified')
    expect(deriveStatus(tracked, new Date(2026, 10, 13, 9, 0, 0, 0))).toBe('passed')
    expect(deriveStatus(tracked, new Date(2026, 10, 14, 12, 0, 0, 0))).toBe('passed')
    expect(deriveStatus(tracked, new Date(2026, 10, 20, 8, 0, 0, 0))).toBe('pending')
  })

  it('marks a one-shot done once its hour arrives', () => {
    const base = schedule({
      recurrence: { kind: 'none', date: '2026-11-13' },
      leadHours: 1,
      createdAt: new Date(2026, 10, 1, 0, 0, 0, 0)
    })
    const tracked = {
      ...base,
      paused: false,
      status: 'notified' as const,
      notifiedOccurrence: '2026-11-13T09:00'
    }
    expect(deriveStatus(tracked, new Date(2026, 10, 13, 8, 30, 0, 0))).toBe('notified')
    expect(deriveStatus(tracked, new Date(2026, 10, 13, 9, 0, 0, 0))).toBe('done')
    expect(deriveStatus(tracked, new Date(2026, 10, 14, 9, 0, 0, 0))).toBe('done')
  })

  it('ignores recurring occurrences from before the reminder existed', () => {
    const base = schedule({
      recurrence: { kind: 'monthly', daysOfMonth: [10] },
      createdAt: new Date(2026, 10, 12, 12, 30, 0, 0)
    })
    expect(occurrenceKey(cycleOccurrence(base, new Date(2026, 10, 12, 12, 30, 0, 0))!)).toBe(
      '2026-12-10T09:00'
    )
  })

  it('keeps the starting day when the reminder is created after that hour', () => {
    const created = new Date(2026, 10, 13, 9, 18, 0, 0)
    const base = schedule({
      recurrence: { kind: 'everyNMonths', intervalMonths: 2, anchorMonth: 11, dayOfMonth: 13 },
      createdAt: created
    })
    expect(occurrenceKey(cycleOccurrence(base, created)!)).toBe('2026-11-13T09:00')
  })
})

describe('same calendar day, different times', () => {
  it('keeps both clock times', () => {
    expect(
      occurrenceKey(occurrenceOnDay({ kind: 'monthly', daysOfMonth: [10] }, '09:00', 2026, 11, 10)!)
    ).toBe('2026-11-10T09:00')
    expect(
      occurrenceKey(occurrenceOnDay({ kind: 'monthly', daysOfMonth: [10] }, '16:00', 2026, 11, 10)!)
    ).toBe('2026-11-10T16:00')
  })
})
