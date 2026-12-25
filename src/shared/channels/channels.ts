export const channels = {
  remindersList: 'reminders:list',
  remindersPage: 'reminders:page',
  remindersCreate: 'reminders:create',
  remindersUpdate: 'reminders:update',
  remindersDelete: 'reminders:delete',
  remindersSetPaused: 'reminders:setPaused',
  remindersChanged: 'reminders:changed',
  notificationsFailed: 'notifications:failed',
  settingsGet: 'settings:get',
  settingsSetOpenAtLogin: 'settings:setOpenAtLogin',
  settingsBackup: 'settings:backup',
  settingsPrepareRestore: 'settings:prepareRestore',
  settingsApplyRestore: 'settings:applyRestore',
  settingsCancelRestore: 'settings:cancelRestore',
  settingsResetData: 'settings:resetData'
} as const
