import { BrowserWindow, Menu, nativeImage, type Event } from 'electron'
import { allowsNavigation } from './navigation'
import { copy } from './copy'

export function createMainWindow(preloadPath: string, iconPath: string): BrowserWindow {
  const icon = nativeImage.createFromPath(iconPath)
  const win = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'duebell',
    backgroundColor: '#f6f4f0',
    icon: icon.isEmpty() ? undefined : icon,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => {
    win.show()
  })
  return win
}

export function guardNavigation(win: BrowserWindow, devUrl: string | undefined): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })
  const stop = (event: Event, url: string): void => {
    if (!allowsNavigation(devUrl, url)) event.preventDefault()
  }
  win.webContents.on('will-navigate', stop)
  win.webContents.on('will-redirect', stop)
}

export function installAppMenu(quit: () => void): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'duebell',
        submenu: [
          { label: copy.menu.about, role: 'about' },
          { type: 'separator' },
          { label: copy.menu.quit, role: 'quit', click: () => quit() }
        ]
      },
      {
        label: copy.menu.edit,
        submenu: [
          { label: copy.menu.undo, role: 'undo' },
          { label: copy.menu.redo, role: 'redo' },
          { type: 'separator' },
          { label: copy.menu.cut, role: 'cut' },
          { label: copy.menu.copy, role: 'copy' },
          { label: copy.menu.paste, role: 'paste' },
          { label: copy.menu.selectAll, role: 'selectAll' }
        ]
      },
      {
        label: copy.menu.window,
        submenu: [
          { label: copy.menu.minimize, role: 'minimize' },
          { label: copy.menu.close, role: 'close' }
        ]
      }
    ])
  )
}
