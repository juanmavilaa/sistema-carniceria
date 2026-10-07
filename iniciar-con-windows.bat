@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Crea un acceso directo en la carpeta "Inicio" de Windows para que el sistema se abra al prender la PC.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$s = $ws.CreateShortcut([Environment]::GetFolderPath('Startup') + '\Carnicería - Caja.lnk');" ^
  "$s.TargetPath = '%~dp0iniciar.bat';" ^
  "$s.WorkingDirectory = '%~dp0';" ^
  "$s.IconLocation = '%~dp0public\img\icono.ico';" ^
  "$s.WindowStyle = 7;" ^
  "$s.Save()"
if errorlevel 1 (
  echo No se pudo configurar el inicio automático.
) else (
  echo Listo: el sistema se va a abrir solo cada vez que se inicie Windows.
  echo Para desactivarlo, ejecutá quitar-inicio-con-windows.bat
)
pause
