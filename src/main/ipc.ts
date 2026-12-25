import { ipcMain } from 'electron'
import { channels } from '../shared/channels'
import { errorCodes, ValidationError } from '../shared/errors'
import { parseId, parseReminderDraft, parseReminderPageQuery } from '../shared/validate'
import { applyRestore, cancelRestore, prepareRestore, saveBackup } from './data-files'
import type { AppDatabase } from './db'

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

function handle<T>(channel: string, fn: (...args: unknown[]) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<Result<T>> => {
    try {
      return { ok: true, data: await fn(...args) }
    } catch (error) {
      const code = error instanceof ValidationError ? error.code : errorCodes.internal
      if (code === errorCodes.internal) console.error(channel, error)
      return { ok: false, error: code }
    }
  })
}

export function registerIpc(
  db: AppDatabase,
  emitChanged: () => void,
  applyOpenAtLogin: (openAtLogin: boolean) => void
): void {
  handle(channels.remindersList, () => db.listReminders())
  handle(channels.remindersPage, (input) => {
    const query = parseReminderPageQuery(input)
    return db.pageReminders(query.page, query.filter, query.query)
  })
  handle(channels.remindersCreate, (input) => {
    const created = db.createReminder(parseReminderDraft(input))
    emitChanged()
    return created
  })
  handle(channels.remindersUpdate, (id, input) => {
    const updated = db.updateReminder(parseId(id), parseReminderDraft(input))
    emitChanged()
    return updated
  })
  handle(channels.remindersDelete, (id) => {
    db.deleteReminder(parseId(id))
    emitChanged()
  })
  handle(channels.remindersSetPaused, (id, paused) => {
    if (typeof paused !== 'boolean') throw new ValidationError(errorCodes.invalid_paused)
    const updated = db.setPaused(parseId(id), paused)
    emitChanged()
    return updated
  })

  handle(channels.settingsGet, () => db.getSettings())
  handle(channels.settingsSetOpenAtLogin, (value) => {
    if (typeof value !== 'boolean') throw new ValidationError(errorCodes.invalid_settings)
    const settings = db.setOpenAtLogin(value)
    applyOpenAtLogin(value)
    return settings
  })
  handle(channels.settingsBackup, () => saveBackup(db))
  handle(channels.settingsPrepareRestore, () => prepareRestore())
  handle(channels.settingsApplyRestore, () => {
    const restored = applyRestore(db)
    emitChanged()
    return restored
  })
  handle(channels.settingsCancelRestore, () => {
    cancelRestore()
  })
  handle(channels.settingsResetData, () => {
    const reset = db.resetToSeed()
    emitChanged()
    return reset
  })
}
