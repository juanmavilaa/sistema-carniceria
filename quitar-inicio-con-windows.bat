@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ruta = [Environment]::GetFolderPath('Startup') + '\Carnicería - Caja.lnk'; if (Test-Path $ruta) { Remove-Item $ruta; 'Listo: el sistema ya no se abre solo al iniciar Windows.' } else { 'El inicio automático no estaba activado.' }"
pause
