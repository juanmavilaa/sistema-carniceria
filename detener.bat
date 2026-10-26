@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

set "PUERTO=3210"
if exist ".env" (
  for /f "usebackq eol=# tokens=1,* delims==" %%a in (".env") do if /i "%%a"=="PUERTO" set "PUERTO=%%b"
)

echo Cerrando el sistema de carnicería...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "try { Invoke-WebRequest -UseBasicParsing -Method Post -ContentType 'application/json' -Body '{}' -TimeoutSec 3 -Headers @{ 'x-carniceria' = '1' } 'http://127.0.0.1:%PUERTO%/api/sistema/apagar' | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 goto :listo

rem Si no respondió, se cierra el proceso anotado en data\servidor.pid
if not exist "data\servidor.pid" goto :listo
set /p PID_SERVIDOR=<"data\servidor.pid"
taskkill /PID %PID_SERVIDOR% /F >nul 2>nul
del "data\servidor.pid" >nul 2>nul

:listo
echo Listo. El sistema está cerrado.
ping -n 3 127.0.0.1 >nul
exit /b 0
