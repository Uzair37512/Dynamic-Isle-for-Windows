@echo off
title Dynamic Isle for Windows - Setup
cd /d "%~dp0"

echo ==================================================
echo   Dynamic Isle for Windows - Setup
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [!] Node.js was not found on PATH.
  where winget >nul 2>&1
  if not errorlevel 1 (
    choice /M "Install Node.js LTS automatically with winget"
    if not errorlevel 2 (
      winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    )
  )
  where node >nul 2>&1
  if errorlevel 1 (
    echo Please install Node.js LTS from https://nodejs.org/ and re-run Setup Dynamic Isle.bat.
    pause
    exit /b 1
  )
)

where python >nul 2>&1
if errorlevel 1 (
  echo [!] Python 3 was not found on PATH.
  where winget >nul 2>&1
  if not errorlevel 1 (
    choice /M "Install Python 3.12 automatically with winget"
    if not errorlevel 2 (
      winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
    )
  )
  where python >nul 2>&1
  if errorlevel 1 (
    echo Please install Python 3 from https://www.python.org/ and re-run Setup Dynamic Isle.bat.
    pause
    exit /b 1
  )
)

if not exist "node_modules\electron" (
  echo [*] Installing Node.js dependencies...
  call npm install
  if errorlevel 1 (
    echo [!] npm install failed. Check your internet connection and retry.
    pause
    exit /b 1
  )
) else (
  echo [OK] Node.js dependencies already installed.
)

echo [*] Checking Python dependencies (psutil)...
python -c "import psutil" >nul 2>&1
if errorlevel 1 (
  python -m pip install -r native\requirements.txt
) else (
  echo [OK] Python dependencies already installed.
)

echo [*] Opening Setup Wizard...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup\setup.ps1" -RootDir "%~dp0"
if errorlevel 1 (
  echo Setup cancelled or encountered an error.
  pause
  exit /b 1
)
exit /b 0
