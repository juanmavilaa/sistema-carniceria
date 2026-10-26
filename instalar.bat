@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title Instalación - Sistema de carnicería

echo.
echo  ============================================
echo     Instalación del sistema de carnicería
echo  ============================================
echo.

rem --- 1. Node.js: el incluido en el paquete o el instalado en la PC ---------
if exist "runtime\node.exe" if exist "node_modules\fastify" (
  echo  [OK] Paquete completo: incluye Node.js y todos los componentes. No hace falta internet.
  goto :datos
)

where node >nul 2>nul
if errorlevel 1 goto :sin_node
for /f "tokens=1 delims=v." %%v in ('node -v') do set "NODE_MAYOR=%%v"
if %NODE_MAYOR% LSS 22 goto :node_viejo
echo  [OK] Node.js encontrado:
node -v

rem --- 2. Dependencias de producción (solo si no vienen en el paquete) -------
echo.
echo  Instalando los componentes del sistema (necesita internet solo esta vez)...
call npm ci --omit=dev --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto :error_npm
echo  [OK] Componentes instalados.

:datos
rem --- 3. Configuración y carpeta de datos ----------------------------------
if not exist ".env" copy ".env.example" ".env" >nul
if not exist "data" mkdir "data"
if not exist "data\logs" mkdir "data\logs"
echo  [OK] Carpeta de datos lista: %~dp0data

rem --- 4. Acceso directo en el escritorio -----------------------------------
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\Carnicería - Caja.lnk');" ^
  "$s.TargetPath = '%~dp0iniciar.bat';" ^
  "$s.WorkingDirectory = '%~dp0';" ^
  "$s.IconLocation = '%~dp0public\img\icono.ico';" ^
  "$s.WindowStyle = 7;" ^
  "$s.Description = 'Sistema de caja y stock';" ^
  "$s.Save()"
if errorlevel 1 (
  echo  [!] No se pudo crear el acceso directo. Podés abrir el sistema con iniciar.bat
) else (
  echo  [OK] Acceso directo "Carnicería - Caja" creado en el escritorio.
)

echo.
echo  ¡Listo! Para abrir el sistema usá el acceso directo del escritorio.
echo  Si querés que se abra solo al prender la PC, ejecutá iniciar-con-windows.bat
echo.
pause
exit /b 0

:sin_node
echo  [X] No se encontró Node.js en esta PC.
echo.
echo      Opción A (recomendada): usá el paquete completo para pendrive, que ya trae Node.js.
echo      Opción B: entrá a https://nodejs.org/es, descargá la versión "LTS", instalala
echo                y volvé a ejecutar instalar.bat.
echo.
pause
exit /b 1

:node_viejo
echo  [X] La versión de Node.js instalada es muy vieja:
node -v
echo      Se necesita la versión 22 o más nueva (LTS). Descargala de https://nodejs.org/es
echo.
pause
exit /b 1

:error_npm
echo.
echo  [X] No se pudieron instalar los componentes.
echo      Verificá la conexión a internet y volvé a ejecutar instalar.bat.
echo.
pause
exit /b 1
