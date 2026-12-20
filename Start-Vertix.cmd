@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\.venv\Scripts\python.exe" (
    echo Run backend\setup.ps1 in PowerShell first.
    pause
    exit /b 1
)
"backend\.venv\Scripts\python.exe" -B -u backend\start_local.py %*
if errorlevel 1 (
    pause
    exit /b 1
)
