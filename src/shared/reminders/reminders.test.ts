import { describe, expect, it } from 'vitest'
import { orderedReminders } from './reminders'
import type { Reminder } from '../types'

const now = new Date(2026, 10, 12, 12, 30, 0, 0)

function reminder(overrides: Pick<Reminder, 'id' | 'name'> & Partial<Reminder>): Reminder {
  return {
    note: null,
    timeLocal: '09:00',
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
    recurrence: { kind: 'monthly', daysOfMonth: [12] },
    ...overrides
  }
}

const items = [
  reminder({ id: 'payroll', name: 'Nómina' }),
  reminder({ id: 'power', name: 'Luz', note: 'Revisar medidor', paused: true }),
  reminder({ id: 'dentist', name: 'Dentista', note: 'Luz de la sala de espera' })
]

describe('orderedReminders', () => {
  it('matches a name without accents and a note without case', () => {
    expect(orderedReminders(items, 'all', now, 'nomina').map((item) => item.id)).toEqual([
      'payroll'
    ])
    expect(orderedReminders(items, 'all', now, 'MEDIDOR').map((item) => item.id)).toEqual(['power'])
  })

  it('returns nothing when the text is absent and keeps every row for a blank query', () => {
    expect(orderedReminders(items, 'all', now, 'zzz')).toEqual([])
    expect(orderedReminders(items, 'all', now, '   ')).toHaveLength(3)
  })

  it('keeps the status tab and the text together', () => {
    expect(orderedReminders(items, 'pending', now, 'luz').map((item) => item.id)).toEqual([
      'dentist'
    ])
    expect(orderedReminders(items, 'paused', now, 'luz').map((item) => item.id)).toEqual(['power'])
  })

  it('keeps only today in the pending tab', () => {
    const today = reminder({ id: 'today', name: 'Hoy' })
    const later = reminder({
      id: 'later',
      name: 'Luego',
      recurrence: { kind: 'monthly', daysOfMonth: [20] }
    })
    expect(orderedReminders([today, later], 'pending', now, '').map((item) => item.id)).toEqual([
      'today'
    ])
    expect(orderedReminders([today, later], 'all', now, '').map((item) => item.id)).toEqual([
      'today'
    ])
  })

  it('keeps only today in the notified tab', () => {
    const today = reminder({
      id: 'soon',
      name: 'Pronto',
      timeLocal: '18:00',
      status: 'notified',
      notifiedOccurrence: '2026-11-12T18:00'
    })
    const later = reminder({
      id: 'next',
      name: 'Siguiente',
      timeLocal: '18:00',
      status: 'notified',
      notifiedOccurrence: '2026-11-20T18:00',
      recurrence: { kind: 'monthly', daysOfMonth: [20] }
    })
    expect(orderedReminders([today, later], 'notified', now, '').map((item) => item.id)).toEqual([
      'soon'
    ])
    expect(orderedReminders([today, later], 'all', now, '').map((item) => item.id)).toEqual([
      'soon'
    ])
  })

  it('keeps a notified occurrence from today in the pasado filter', () => {
    const passed = reminder({
      id: 'rent',
      name: 'Renta',
      status: 'notified',
      notifiedOccurrence: '2026-11-12T09:00'
    })
    const earlier = reminder({
      id: 'old-rent',
      name: 'Renta vieja',
      status: 'notified',
      notifiedOccurrence: '2026-11-05T09:00',
      recurrence: { kind: 'monthly', daysOfMonth: [5] }
    })
    expect(
      orderedReminders([earlier, passed, ...items], 'passed', now, '').map((item) => item.id)
    ).toEqual(['rent'])
  })

  it('keeps only today in the done tab and every paused reminder', () => {
    const doneToday = reminder({
      id: 'paid',
      name: 'Pagado',
      status: 'done',
      completedThrough: '2026-11-12T09:00',
      recurrence: { kind: 'none', date: '2026-11-12' }
    })
    const doneEarlier = reminder({
      id: 'old',
      name: 'Viejo',
      status: 'done',
      completedThrough: '2026-11-10T09:00',
      recurrence: { kind: 'none', date: '2026-11-10' }
    })
    const pausedToday = reminder({ id: 'hold', name: 'Espera', paused: true })
    const pausedLater = reminder({
      id: 'later-hold',
      name: 'Después',
      paused: true,
      recurrence: { kind: 'monthly', daysOfMonth: [20] }
    })
    expect(
      orderedReminders([doneToday, doneEarlier], 'done', now, '').map((item) => item.id)
    ).toEqual(['paid'])
    expect(
      orderedReminders([pausedToday, pausedLater], 'paused', now, '').map((item) => item.id)
    ).toEqual(['later-hold', 'hold'])
  })

  it('puts the latest update first and breaks a tie by name', () => {
    const older = reminder({ id: 'older', name: 'Zeta', updatedAt: '2026-11-02T00:00:00.000Z' })
    const newer = reminder({ id: 'newer', name: 'Alfa', updatedAt: '2026-11-03T00:00:00.000Z' })
    const tieLower = reminder({ id: 'alfa', name: 'alfa', updatedAt: '2026-11-01T00:00:00.000Z' })
    const tieUpper = reminder({ id: 'beta', name: 'Beta', updatedAt: '2026-11-01T00:00:00.000Z' })
    expect(
      orderedReminders([older, tieUpper, newer, tieLower], 'all', now, '').map((item) => item.id)
    ).toEqual(['newer', 'older', 'alfa', 'beta'])
  })
})
