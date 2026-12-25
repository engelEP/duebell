# duebell

Desktop reminders for payments and recurring tasks. You add a reminder, pick a date and time, and optionally make it repeat. The app keeps its own calendar, stores everything in a local SQLite file, and posts a native operating-system notification when a reminder is due.

There is no account, no email, and no SMS. Closing the window hides duebell in the tray. Quit from the tray menu.

## Local setup

Node 26 is pinned in `.nvmrc` (`engines` requires `>=26`). The package manager is pnpm 10.33.2 (`packageManager` in `package.json`). There is no environment file.

```bash
nvm use
corepack enable
pnpm install
pnpm dev
```

`pnpm dev` opens the Electron window. The first launch creates the database and seeds example reminders.

## Language

Visible interface copy is Spanish and lives in `src/renderer/src/copy.ts`. Tray labels and notification text live in `src/main/copy.ts`.

Code, comments, tests, IPC channel names, and this file are English. Stored status values stay English (`pending`, `notified`, `done`). The view translates them.

## Notifications

Electron uses the operating system notification API:

- Windows 10 and 11 show an Action Center toast.
- macOS shows a Notification Center banner. In development the banner is attributed to Electron. A packaged build uses the name duebell. The system may ask for permission the first time.
- Linux shows a desktop notification. A notification service has to be running (GNOME, KDE, dunst, or similar).

The process has to be alive, either as a window or in the tray. If duebell was quit when a reminder came due, the next launch sends one banner for it only if the event was earlier that same day. Events from previous days are not announced.

`openAtLogin` is stored in every environment. It is applied with `app.setLoginItemSettings` only in a packaged build. That setting is reliable on Windows and macOS. On Linux it depends on the desktop.

## Data

SQLite, via Node's `node:sqlite`, lives in the OS user-data directory for duebell:

- macOS: `~/Library/Application Support/duebell/duebell.sqlite`
- Windows: `%APPDATA%/duebell/duebell.sqlite`
- Linux: `~/.config/duebell/duebell.sqlite`

The first launch seeds example reminders: monthly accounting and tax dates, payroll on the 15th and the 31st, weekly transfers and a bank review, and a paused bimonthly utility bill. The seed is an example, not a cap. New reminders can be added freely. The examples live in `src/main/seed.ts`, and they come back when the app starts with no reminders.

On a repeating reminder, marking it done advances the cycle to the next occurrence. A one-off reminder stays done.

A repeating reminder can be changed for one event or for the whole series. Changing one event takes that day out of the series and creates a one-off in its place, with its own date, time, name, and note. An event can also be skipped. Editing the whole series lists the changed days and can restore each one. Deleting the series deletes them too.

A day can hold several reminders, each with its own time. A configured day of 31 is clamped to the last day of a short month.

Settings can save a JSON backup of the reminders. Loading a backup checks the file first, then asks for confirmation and replaces the current data. Backups from earlier versions still load; the templates in old ones are ignored. Reset restores the seed and keeps the login-at-startup setting.

## Views

The calendar shows one month. Each entry is a time and a name. Hovering it also shows the status. Paused reminders are left out, because they do not fire. A recurring series starts on the day it was created; earlier dates are not generated. A one-off keeps its own date, including a date already in the past. Occurrences that already happened stay on the calendar with a passed or done status.

The reminder list is limited to today's occurrences: all, pending, notifying, passed, and done. The paused tab lists every paused reminder, including ones that are not due today.

## Scripts

```bash
pnpm test
pnpm typecheck
pnpm format
pnpm build
pnpm dist
pnpm dist:win
```

Git hooks live in `.githooks`, and `pnpm install` turns them on. The pre-commit hook runs `pnpm check` (format, types, and tests). The pre-push hook runs `pnpm format:check`. If either one reports formatting, run `pnpm format`.

`pnpm dist` uses electron-builder. macOS produces `dmg` and `zip`, Windows produces an NSIS installer, and Linux produces an AppImage. Build each installer on that operating system. `pnpm dist:win` runs `scripts/build-windows.sh`, which builds only the portable Windows `.exe` from Linux or WSL. Under WSL it replaces the file on the Windows desktop, and waits up to five minutes if duebell is open from there; anywhere else it stays in `release/`. The product name is `duebell`.

## Layout

```text
src/main/        SQLite, IPC, scheduler, tray, notifications, backup files
src/preload/     typed contextBridge API
src/shared/      reminder rules, calendar math, backup format
src/renderer/    React interface
```

The renderer cannot open the database or post a notification. The window uses `contextIsolation`, disables `nodeIntegration`, and enables `sandbox`.
