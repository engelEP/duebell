import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
if (process.platform !== 'darwin' || !electronPath.endsWith(`${path.sep}Electron`)) process.exit(0)

const plistPath = path.join(path.dirname(electronPath), '..', 'Info.plist')
const plist = readFileSync(plistPath, 'utf8')
const renamed = plist.replace(
  /(<key>CFBundle(?:Display)?Name<\/key>\s*<string>)Electron(<\/string>)/g,
  '$1duebell$2'
)
if (renamed !== plist) writeFileSync(plistPath, renamed)
