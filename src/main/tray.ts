import { Menu, Tray, nativeImage, type NativeImage } from 'electron'
import { copy } from './copy'

export function loadTrayImage(filePath: string): NativeImage {
  const image = nativeImage.createFromPath(filePath)
  const resized = image.resize({ width: 18, height: 18 })
  if (process.platform === 'darwin') resized.setTemplateImage(true)
  return resized
}

export function createTray(icon: NativeImage, show: () => void, quit: () => void): Tray {
  const tray = new Tray(icon)
  tray.setToolTip(copy.tray.tooltip)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: copy.tray.show, click: () => show() },
      { type: 'separator' },
      { label: copy.tray.quit, click: () => quit() }
    ])
  )
  tray.on('double-click', () => show())
  return tray
}
