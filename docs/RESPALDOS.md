# Respaldos

Toda la información del sistema está en **un solo archivo**: `data/carniceria.db`. Los respaldos son copias
completas y consistentes de ese archivo.

## Respaldos automáticos

- **Diario:** al iniciar el sistema y luego cada hora se verifica si ya hay un respaldo del día; si no, se crea.
- **Al cerrar la caja:** cada cierre genera un respaldo (motivo "cierre de caja").
- **Antes de restaurar** y **antes de volver a cero** (`npm run reset`) se guarda un respaldo de seguridad.
- **Rotación:** se conservan los últimos **30** (configurable). Los más viejos se borran solos.
- Se hacen con `VACUUM INTO`, que genera una copia consistente aunque el sistema esté en uso.

Nombre de los archivos: `respaldo-AAAAMMDD-HHMMSS-motivo.db`.

## Dónde se guardan

Por defecto en `data/respaldos`. Se puede elegir otra carpeta en **Configuración › Respaldos**, por ejemplo un
**pendrive** (`E:\Respaldos carnicería`) o una carpeta sincronizada con la nube. Si la carpeta no está
disponible (pendrive desconectado), el sistema avisa al cerrar la caja y el cierre se hace igual.

> Recomendación: además del pendrive, una vez por semana copiar el último respaldo a otro lugar (otra PC,
> correo o nube). Un respaldo que está en la misma PC no protege contra robo o rotura del disco.

## Respaldo manual

Configuración › Respaldos (pide el PIN):

- **Hacer un respaldo ahora.**
- **Descargar** cualquier respaldo de la lista (para llevarlo en un pendrive).

## Restaurar

Configuración › Respaldos (pide el PIN):

- **Restaurar** un respaldo de la lista, o
- **Restaurar desde un archivo** (`.db` descargado antes).

Antes de reemplazar los datos, el sistema:

1. Verifica la integridad del archivo (`PRAGMA integrity_check`).
2. Verifica que sea un respaldo de este sistema y que no sea de una versión más nueva.
3. Guarda un respaldo de seguridad de los datos actuales ("antes de restaurar").

Si algo falla, los datos actuales no se tocan. Al terminar, la pantalla se recarga sola.

## Si el sistema no arranca

1. Cerrar todo con `detener.bat`.
2. Ir a `data` y renombrar `carniceria.db` a `carniceria-danado.db` (borrar también `carniceria.db-wal` y
   `carniceria.db-shm` si existen).
3. Copiar el respaldo más reciente de `data\respaldos` (o del pendrive) a `data` con el nombre
   `carniceria.db`.
4. Abrir el sistema con `iniciar.bat`.

## Volver a cero

Con el sistema cerrado: `npm run reset`. Guarda primero un respaldo (`respaldo-…-antes-de-reset.db`) en
`data/respaldos`, que se puede restaurar después desde Configuración.
