import type { BackupPreview, BackupSaveResult, DataCounts } from '../backup'
import type { PageResult } from '../paginate'
import type { ReminderFilter } from '../reminders'
import type { Reminder, ReminderDraft, Settings, Template, TemplateDraft } from '../types'

export interface DuebellApi {
  reminders: {
    list: () => Promise<Reminder[]>
    page: (query: { page: number; filter: ReminderFilter; query: string }) => Promise<PageResult<Reminder>>
    create: (draft: ReminderDraft) => Promise<Reminder>
    update: (id: string, draft: ReminderDraft) => Promise<Reminder>
    delete: (id: string) => Promise<void>
    setPaused: (id: string, paused: boolean) => Promise<Reminder>
    onChanged: (callback: () => void) => () => void
    onNotificationFailed: (callback: (name: string) => void) => () => void
  }
  templates: {
    list: () => Promise<Template[]>
    page: (query: { page: number }) => Promise<PageResult<Template>>
    create: (draft: TemplateDraft) => Promise<Template>
    update: (id: string, draft: TemplateDraft) => Promise<Template>
    delete: (id: string) => Promise<void>
    apply: (id: string) => Promise<Reminder>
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
