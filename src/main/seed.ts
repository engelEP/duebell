import type { DatabaseSync } from 'node:sqlite'
import { reminderStatus, type Recurrence } from '../shared/types'

export interface SeedItem {
  reminderId: string
  templateId: string
  name: string
  note: string | null
  timeLocal: string
  paused: boolean
  recurrence: Recurrence
}

// Base configuration for the first launch: real use cases, ready to use. It is not a limit on what can be stored.
export const seedItems: SeedItem[] = [
  {
    reminderId: 'seed-income-close',
    templateId: 'seed-tpl-income-close',
    name: 'Cierre de ingresos y egresos',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [5] }
  },
  {
    reminderId: 'seed-books',
    templateId: 'seed-tpl-books',
    name: 'Registros contables',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [10] }
  },
  {
    reminderId: 'seed-phone-internet',
    templateId: 'seed-tpl-phone-internet',
    name: 'Internet y teléfono',
    note: null,
    timeLocal: '16:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [10] }
  },
  {
    reminderId: 'seed-state-tax',
    templateId: 'seed-tpl-state-tax',
    name: 'Pagos estatales',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [12] }
  },
  {
    reminderId: 'seed-federal-tax',
    templateId: 'seed-tpl-federal-tax',
    name: 'Pagos federales e IMSS',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [17] }
  },
  {
    reminderId: 'seed-statements',
    templateId: 'seed-tpl-statements',
    name: 'Estados de cuenta al día',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [20] }
  },
  {
    reminderId: 'seed-payroll',
    templateId: 'seed-tpl-payroll',
    name: 'Nómina',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'monthly', daysOfMonth: [15, 31] }
  },
  {
    reminderId: 'seed-transfers',
    templateId: 'seed-tpl-transfers',
    name: 'Transferencias',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'weekly', weekdays: [5] }
  },
  {
    reminderId: 'seed-bank-review',
    templateId: 'seed-tpl-bank-review',
    name: 'Revisar la cuenta bancaria',
    note: null,
    timeLocal: '09:00',
    paused: false,
    recurrence: { kind: 'weekly', weekdays: [1] }
  },
  {
    reminderId: 'seed-power',
    templateId: 'seed-tpl-power',
    name: 'Luz',
    note: 'Define el día y el mes de inicio antes de activar este recordatorio.',
    timeLocal: '09:00',
    paused: true,
    recurrence: { kind: 'everyNMonths', intervalMonths: 2, anchorMonth: 1, dayOfMonth: 1 }
  }
]

export function insertSeed(db: DatabaseSync, timestamp: string, manageTransaction = true): void {
  const insertTemplate = db.prepare(`
    INSERT INTO templates (
      id, name, note, time_local, lead_hours, repeat_minutes,
      recurrence_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 1, 15, ?, ?, ?)
  `)
  const insertReminder = db.prepare(`
    INSERT INTO reminders (
      id, name, note, time_local, lead_hours, repeat_minutes,
      recurrence_json, paused, status, notified_occurrence, notified_slot, completed_through, template_id,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, 1, 15, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?)
  `)

  const write = (): void => {
    for (const item of seedItems) {
      const recurrence = JSON.stringify(item.recurrence)
      insertTemplate.run(
        item.templateId,
        item.name,
        item.note,
        item.timeLocal,
        recurrence,
        timestamp,
        timestamp
      )
      insertReminder.run(
        item.reminderId,
        item.name,
        item.note,
        item.timeLocal,
        recurrence,
        item.paused ? 1 : 0,
        reminderStatus.pending,
        item.templateId,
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
