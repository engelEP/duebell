import { app, BrowserWindow, dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFile, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pad2 } from '../shared/dates'
import {
  assertBackupSize,
  parseBackup,
  serializeBackup,
  type BackupDocument,
  type BackupPreview,
  type BackupSaveResult,
  type DataCounts
} from '../shared/backup'
import { errorCodes, ValidationError } from '../shared/errors'
import { copy } from './copy'
import type { AppDatabase } from './db'

let pendingRestore: BackupDocument | null = null

export function cancelRestore(): void {
  pendingRestore = null
}

export async function saveBackup(database: AppDatabase): Promise<BackupSaveResult> {
  const now = new Date()
  const suggested = `duebell-${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}.json`
  const parent = dialogParent()
  const options = {
    title: copy.backup.saveTitle,
    defaultPath: path.join(app.getPath('documents'), suggested),
    buttonLabel: copy.backup.saveButton,
    filters: [{ name: copy.backup.filter, extensions: ['json'] }],
    properties: ['createDirectory', 'showOverwriteConfirmation'] as ('createDirectory' | 'showOverwriteConfirmation')[]
  }
  const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return { status: 'cancelled' }

  const contents = serializeBackup(database.exportSnapshot())
  parseBackup(contents)
  await writeText(result.filePath, contents)
  return { status: 'saved', fileName: path.basename(result.filePath) }
}

export async function prepareRestore(): Promise<BackupPreview> {
  pendingRestore = null
  const parent = dialogParent()
  const options = {
    title: copy.backup.openTitle,
    buttonLabel: copy.backup.openButton,
    filters: [{ name: copy.backup.filter, extensions: ['json'] }],
    properties: ['openFile'] as 'openFile'[]
  }
  const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
  const filePath = result.filePaths[0]
  if (result.canceled || !filePath) return { status: 'cancelled' }

  const document = await readBackup(filePath)
  pendingRestore = document
  return {
    status: 'ready',
    reminderCount: document.reminders.length,
    templateCount: document.templates.length,
    exportedAt: document.exportedAt
  }
}

export function applyRestore(database: AppDatabase): DataCounts {
  const document = pendingRestore
  pendingRestore = null
  if (!document) throw new ValidationError(errorCodes.restore_missing)
  return database.replaceFromBackup(document)
}

function dialogParent(): BrowserWindow | undefined {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && !focused.isDestroyed()) return focused
  return BrowserWindow.getAllWindows().find((win) => !win.isDestroyed())
}

async function readBackup(filePath: string): Promise<BackupDocument> {
  try {
    const info = await stat(filePath)
    if (!info.isFile()) throw new ValidationError(errorCodes.invalid_backup)
    assertBackupSize(info.size)
    let text = await readFile(filePath, 'utf8')
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
    return parseBackup(text)
  } catch (error) {
    if (error instanceof ValidationError) throw error
    console.error('Failed to read the backup.', error)
    throw new ValidationError(errorCodes.invalid_backup)
  }
}

async function writeText(filePath: string, contents: string): Promise<void> {
  const temporary = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, contents, { encoding: 'utf8', flag: 'wx' })
    await moveIntoPlace(temporary, filePath)
  } catch (error) {
    await unlink(temporary).catch(() => undefined)
    if (error instanceof ValidationError) throw error
    console.error('Failed to save the backup.', error)
    throw new ValidationError(errorCodes.backup_failed)
  }
}

async function moveIntoPlace(temporary: string, filePath: string): Promise<void> {
  try {
    await rename(temporary, filePath)
  } catch (error) {
    try {
      await copyFile(temporary, filePath)
    } catch (copyError) {
      console.error('Failed to save the backup.', copyError)
      throw new ValidationError(errorCodes.backup_failed)
    }
    await unlink(temporary).catch((unlinkError: unknown) => {
      console.error('Failed to remove the temporary backup.', unlinkError)
    })
    console.error('Replaced the backup after rename failed.', error)
  }
}
