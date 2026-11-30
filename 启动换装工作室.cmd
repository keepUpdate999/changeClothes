@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\vite\bin\vite.js" (
  echo Dependencies are missing. Run npm.cmd ci from this folder.
  pause
  exit /b 1
)
powershell -NoProfile -Command "if (Get-NetTCPConnection -State Listen -LocalPort 5173 -ErrorAction SilentlyContinue) { exit 1 }"
if errorlevel 1 (
  echo Port 5173 is occupied. Close its listener and retry.
  pause
  exit /b 1
)
call npm.cmd run dev -- --open
if errorlevel 1 pause
