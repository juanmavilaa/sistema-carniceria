@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title Sistema de carnicería

rem --- Puerto y opciones desde .env ------------------------------------------
set "PUERTO=3210"
set "IMPRESION_SILENCIOSA=0"
if exist ".env" (
  for /f "usebackq eol=# tokens=1,* delims==" %%a in (".env") do (
    if /i "%%a"=="PUERTO" set "PUERTO=%%b"
    if /i "%%a"=="IMPRESION_SILENCIOSA" set "IMPRESION_SILENCIOSA=%%b"
  )
)
set "URL=http://127.0.0.1:%PUERTO%"

rem --- ¿Ya está corriendo? Entonces solo se abre la ventana -------------------
call :responde 2
if not errorlevel 1 goto :abrir

rem --- Levantar el servidor en segundo plano ---------------------------------
rem Usa el Node.js incluido en la carpeta "runtime" (paquete para pendrive) o, si no está, el instalado.
set "NODE=%~dp0runtime\node.exe"
if not exist "%NODE%" (
  set "NODE=node"
  where node >nul 2>nul
  if errorlevel 1 (
    echo No se encontró Node.js. Ejecutá instalar.bat primero.
    pause
    exit /b 1
  )
)
if not exist "data\logs" mkdir "data\logs"
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command ^
  "Start-Process -FilePath '%NODE%' -ArgumentList 'src/index.js' -WorkingDirectory '%~dp0' -WindowStyle Hidden -RedirectStandardError '%~dp0data\logs\arranque-error.log'"

rem --- Esperar a que responda /api/salud (hasta 30 segundos) -----------------
call :responde 30
if errorlevel 1 (
  echo.
  echo  No se pudo iniciar el sistema.
  if exist "data\logs\arranque-error.log" type "data\logs\arranque-error.log"
  echo  Revisá el archivo data\logs\arranque-error.log o los logs del día en data\logs.
  echo.
  pause
  exit /b 1
)

:abrir
rem Sin extensiones, sincronización ni servicios en segundo plano, y sin aceleración gráfica
rem (ahorra unos 90 MB de memoria; la interfaz es simple y no la necesita).
rem --- Abrir Chrome o Edge en modo aplicación --------------------------------
set "NAVEGADOR="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "NAVEGADOR=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined NAVEGADOR if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "NAVEGADOR=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined NAVEGADOR if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "NAVEGADOR=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not defined NAVEGADOR if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "NAVEGADOR=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined NAVEGADOR if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "NAVEGADOR=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

set "EXTRA="
if "%IMPRESION_SILENCIOSA%"=="1" set "EXTRA=--kiosk-printing"

if defined NAVEGADOR (
  start "" "%NAVEGADOR%" --app=%URL% --start-maximized --user-data-dir="%~dp0data\navegador" --no-first-run --no-default-browser-check --lang=es-419 --disable-extensions --disable-sync --disable-background-networking --disable-component-update --disable-default-apps --disable-gpu --renderer-process-limit=1 --disable-features=Translate,MediaRouter,OptimizationHints,AutofillServerCommunication,AudioServiceOutOfProcess %EXTRA%
) else (
  start "" %URL%
)
exit /b 0

rem --- Devuelve 0 si el servidor responde, 1 si no (espera hasta %1 segundos) ---
:responde
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$fin = (Get-Date).AddSeconds(%1);" ^
  "do { try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 '%URL%/api/salud'; if ($r.StatusCode -eq 200) { exit 0 } } catch { Start-Sleep -Milliseconds 400 } } while ((Get-Date) -lt $fin);" ^
  "exit 1"
exit /b %errorlevel%
