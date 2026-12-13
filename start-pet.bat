@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  if exist "C:\Program Files\nodejs\node.exe" (
    set "PATH=C:\Program Files\nodejs;%PATH%"
  )
)

if not exist "node_modules" (
  echo [Error] node_modules not found. Please run "npm install" first.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Building frontend...
  call npm.cmd run build:web
)

start "" cmd /c "npx.cmd electron ."
