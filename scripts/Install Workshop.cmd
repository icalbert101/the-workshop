@echo off
setlocal
echo Installing The Workshop. This copies about 75 GB and can take a while. Keep this window open.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-Workshop.ps1"
if errorlevel 1 (
  echo Installation did not finish. Read the message above.
  pause
  exit /b 1
)
pause
