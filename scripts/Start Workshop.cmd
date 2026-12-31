@echo off
setlocal
cd /d "%~dp0"
if not exist "%~dp0The Workshop.exe" (
  echo The Workshop.exe is missing. Copy the whole app folder, not just this shortcut.
  pause
  exit /b 1
)
start "" "%~dp0The Workshop.exe"
