import { contextBridge, ipcRenderer } from 'electron'
import type { DuebellApi } from '../shared/api'
import { channels } from '../shared/channels'

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as Result<T>
  if (!result.ok) throw new Error(result.error)
  return result.data
}

const api: DuebellApi = {
  reminders: {
    list: () => invoke(channels.remindersList),
    page: (query) => invoke(channels.remindersPage, query),
    create: (draft) => invoke(channels.remindersCreate, draft),
    update: (id, draft) => invoke(channels.remindersUpdate, id, draft),
    delete: (id) => invoke(channels.remindersDelete, id),
    setPaused: (id, paused) => invoke(channels.remindersSetPaused, id, paused),
    editOccurrence: (id, date, draft) => invoke(channels.remindersEditOccurrence, id, date, draft),
    skipOccurrence: (id, date) => invoke(channels.remindersSkipOccurrence, id, date),
    restoreOccurrence: (id, date) => invoke(channels.remindersRestoreOccurrence, id, date),
    onChanged: (callback) => {
      const listener = (): void => callback()
      ipcRenderer.on(channels.remindersChanged, listener)
      return () => ipcRenderer.removeListener(channels.remindersChanged, listener)
    },
    onNotificationFailed: (callback) => {
      const listener = (_event: unknown, name: unknown): void => {
        if (typeof name === 'string' && name.trim()) callback(name)
      }
      ipcRenderer.on(channels.notificationsFailed, listener)
      return () => ipcRenderer.removeListener(channels.notificationsFailed, listener)
    }
  },
  settings: {
    get: () => invoke(channels.settingsGet),
    setOpenAtLogin: (openAtLogin) => invoke(channels.settingsSetOpenAtLogin, openAtLogin),
    backup: () => invoke(channels.settingsBackup),
    prepareRestore: () => invoke(channels.settingsPrepareRestore),
    applyRestore: () => invoke(channels.settingsApplyRestore),
    cancelRestore: () => invoke(channels.settingsCancelRestore),
    resetData: () => invoke(channels.settingsResetData)
  }
}

contextBridge.exposeInMainWorld('duebell', api)
