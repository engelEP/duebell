#!/usr/bin/env bash
# Builds only the portable Windows .exe.
# Under WSL the file ends up on the Windows desktop. Anywhere else it stays in release/.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Prints the Windows desktop as a Linux path. Asking Windows also covers a desktop moved to OneDrive.
windows_desktop() {
  grep -qi microsoft /proc/sys/kernel/osrelease 2>/dev/null || return 1
  command -v powershell.exe >/dev/null && command -v wslpath >/dev/null || return 1
  local desktop
  desktop=$(powershell.exe -NoProfile -NonInteractive -Command \
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Environment]::GetFolderPath("Desktop")' \
    </dev/null 2>/dev/null | tr -d '\r\n') || return 1
  [ -n "$desktop" ] || return 1
  desktop=$(wslpath -u "$desktop") || return 1
  [ -d "$desktop" ] && [ -w "$desktop" ] || return 1
  printf '%s\n' "$desktop"
}

version=$(node -p 'require("./package.json").version')
name="duebell $version.exe"
output="release/$name"

rm -f "$output"
pnpm build
pnpm exec electron-builder --win portable --x64 --publish never
[ -f "$output" ] || { echo "The build did not produce $output." >&2; exit 1; }
rm -rf release/win-unpacked release/.icon-ico release/builder-debug.yml

if desktop=$(windows_desktop); then
  # Copy under another name first, so an interrupted copy never looks like a finished build.
  partial="$desktop/$name.partial"
  if cp -f "$output" "$partial" && mv -f "$partial" "$desktop/$name"; then
    rm -f "$output"
    output="$desktop/$name"
  else
    rm -f "$partial"
    echo "Could not write to the desktop. Close duebell if it is running from there." >&2
  fi
fi

echo "Windows build: $output"
