import type { DatabaseSync } from 'node:sqlite'
import { reminderStatus, type Recurrence } from '../shared/types'

export interface SeedItem {
  id: string
  name: string
  note: string | null
  timeLocal: string
  paused: boolean
  recurrence: Recurrence
}

// Base configuration for the first launch: real use cases, ready to use. It is not a limit on what can be stored.
export const seedItems: SeedItem[] = [
  {
    id: 'seed-income-close',
    name: 'Cierre de ingresos y egresos',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [5] }
  },
  {
    id: 'seed-books',
    name: 'Registros contables',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [10] }
  },
  {
    id: 'seed-phone-internet',
    name: 'Internet y teléfono',
    note: null,
    timeLocal: '16:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [10] }
  },
  {
    id: 'seed-state-tax',
    name: 'Pagos estatales',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [12] }
  },
  {
    id: 'seed-federal-tax',
    name: 'Pagos federales e IMSS',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [17] }
  },
  {
    id: 'seed-statements',
    name: 'Estados de cuenta al día',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [20] }
  },
  {
    id: 'seed-payroll',
    name: 'Nómina',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [15, 31] }
  },
  {
    id: 'seed-transfers',
    name: 'Transferencias',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'weekly', weekdays: [5] }
  },
  {
    id: 'seed-bank-review',
    name: 'Revisar la cuenta bancaria',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'weekly', weekdays: [1] }
  },
  {
    id: 'seed-power',
    name: 'Luz',
    note: 'Define el día y el mes de inicio antes de activar este recordatorio.',
    timeLocal: '09:00',
    paused: true,
    recurrence: { kind: 'everyNMonths', intervalMonths: 2, anchorMonth: 1, dayOfMonth: 1 }
  }
]

export function insertSeed(db: DatabaseSync, timestamp: string, manageTransaction = true): void {
  const insertReminder = db.prepare(`
    INSERT INTO reminders (
      id, name, note, time_local, lead_hours, repeat_minutes,
      recurrence_json, paused, status, notified_occurrence, notified_slot, completed_through,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, 1, 15, ?, ?, ?, NULL, NULL, NULL, ?, ?)
  `)

  const write = (): void => {
    for (const item of seedItems) {
      insertReminder.run(
        item.id,
        item.name,
        item.note,
        item.timeLocal,
        JSON.stringify(item.recurrence),
        item.paused ? 1 : 0,
        reminderStatus.pending,
        timestamp,
        timestamp
      )
    }
  }

  if (!manageTransaction) {
    write()
    return
  }

  db.exec('BEGIN')
  try {
    write()
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
