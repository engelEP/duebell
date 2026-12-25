import type { BackupPreview, BackupSaveResult, DataCounts } from '../backup'
import type { PageResult } from '../paginate'
import type { ReminderFilter } from '../reminders'
import type { Reminder, ReminderDraft, Settings } from '../types'

export interface DuebellApi {
  reminders: {
    list: () => Promise<Reminder[]>
    page: (query: {
      page: number
      filter: ReminderFilter
      query: string
    }) => Promise<PageResult<Reminder>>
    create: (draft: ReminderDraft) => Promise<Reminder>
    update: (id: string, draft: ReminderDraft) => Promise<Reminder>
    delete: (id: string) => Promise<void>
    setPaused: (id: string, paused: boolean) => Promise<Reminder>
    editOccurrence: (id: string, date: string, draft: ReminderDraft) => Promise<Reminder>
    skipOccurrence: (id: string, date: string) => Promise<Reminder>
    restoreOccurrence: (id: string, date: string) => Promise<Reminder>
    onChanged: (callback: () => void) => () => void
    onNotificationFailed: (callback: (name: string) => void) => () => void
  }
  settings: {
    get: () => Promise<Settings>
    setOpenAtLogin: (openAtLogin: boolean) => Promise<Settings>
    backup: () => Promise<BackupSaveResult>
    prepareRestore: () => Promise<BackupPreview>
    applyRestore: () => Promise<DataCounts>
    cancelRestore: () => Promise<void>
    resetData: () => Promise<DataCounts>
  }
}
