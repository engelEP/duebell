#!/usr/bin/env bash
# Builds only the portable Windows .exe.
# Under WSL it replaces the one on the Windows desktop. Anywhere else it stays in release/.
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
max_wait="${DUEBELL_CLOSE_WAIT:-300}"

rm -f "$output"
pnpm build
pnpm exec electron-builder --win portable --x64 --publish never
[ -f "$output" ] || { echo "The build did not produce $output." >&2; exit 1; }
rm -rf release/win-unpacked release/.icon-ico release/builder-debug.yml

if desktop=$(windows_desktop); then
  final="$desktop/$name"
  partial="$final.partial"
  trap 'rm -f "$partial"' EXIT
  # Copy under another name first, so an interrupted copy never looks like a finished build.
  cp -f "$output" "$partial"
  # Windows does not replace an .exe that is running, so wait for the app to be closed.
  waited=0
  until mv -f "$partial" "$final" 2>/dev/null; do
    if [ "$waited" -eq 0 ]; then
      echo "Cannot replace $final. Quit duebell from its tray icon; waiting up to $max_wait seconds."
    fi
    if [ "$waited" -ge "$max_wait" ]; then
      echo "The desktop still has the old build. The new one is in $output." >&2
      exit 1
    fi
    sleep 2
    waited=$((waited + 2))
  done
  rm -f "$output"
  output="$final"
fi

echo "Windows build: $output"
