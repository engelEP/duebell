import { app, BrowserWindow, dialog, nativeImage } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { channels } from '../shared/channels'
import { copy } from './copy'
import { openDatabase, type AppDatabase } from './db'
import { registerIpc } from './ipc'
import { showReminderNotification } from './notify'
import { runScheduler, startScheduler } from './scheduler'
import { rendererDevUrl } from './navigation'
import { createTray, loadTrayImage } from './tray'
import { createMainWindow, guardNavigation, installAppMenu } from './window'

app.setName('duebell')
app.setAppUserModelId('com.duebell.app')

const dirname = path.dirname(fileURLToPath(import.meta.url))
let mainWindow: BrowserWindow | null = null
let quitting = false

function resourcePath(name: string): string {
  if (app.isPackaged) return path.join(process.resourcesPath, name)
  return path.join(app.getAppPath(), 'resources', name)
}

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function emitChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channels.remindersChanged)
  }
}

function emitNotificationFailed(name: string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channels.notificationsFailed, name)
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
  app.on('window-all-closed', () => {
    // Closing the window hides it. The tray process stays up.
  })
  app.on('activate', () => showWindow())

  void app.whenReady().then(() => {
    let db: AppDatabase
    try {
      db = openDatabase(path.join(app.getPath('userData'), 'duebell.sqlite'))
    } catch (error) {
      console.error(error)
      dialog.showErrorBox(copy.errors.databaseTitle, copy.errors.databaseBody)
      app.quit()
      return
    }

    const applyOpenAtLogin = (openAtLogin: boolean): void => {
      if (!app.isPackaged) return
      app.setLoginItemSettings({ openAtLogin })
    }
    applyOpenAtLogin(db.getSettings().openAtLogin)
    registerIpc(db, emitChanged, applyOpenAtLogin)

    installAppMenu(() => app.quit())
    const iconPath = resourcePath('icon.png')
    if (process.platform === 'darwin' && !app.isPackaged) {
      const dockIcon = nativeImage.createFromPath(iconPath)
      if (!dockIcon.isEmpty()) app.dock?.setIcon(dockIcon)
    }
    mainWindow = createMainWindow(path.join(dirname, '../preload/index.js'), iconPath)
    mainWindow.on('close', (event) => {
      if (!quitting) {
        event.preventDefault()
        mainWindow?.hide()
      }
    })

    const devUrl = rendererDevUrl(app.isPackaged, process.env['ELECTRON_RENDERER_URL'])
    guardNavigation(mainWindow, devUrl)
    if (devUrl) void mainWindow.loadURL(devUrl)
    else void mainWindow.loadFile(path.join(dirname, '../renderer/index.html'))

    try {
      createTray(loadTrayImage(resourcePath('trayTemplate.png')), showWindow, () => app.quit())
    } catch (error) {
      console.error('Failed to create the tray icon.', error)
    }

    const stopScheduler = startScheduler(() => {
      const now = new Date()
      runScheduler(db, now, (reminder, occurrence, markShown) => {
        showReminderNotification(
          reminder,
          occurrence,
          now,
          showWindow,
          () => {
            markShown()
            emitChanged()
          },
          emitNotificationFailed
        )
      })
      if (db.settleElapsed(now) > 0) emitChanged()
    })

    app.on('before-quit', () => {
      quitting = true
      stopScheduler()
      db.close()
    })
  })
}
