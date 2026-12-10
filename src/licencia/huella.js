// Huella del equipo: combina identificadores estables del hardware (placa madre, disco de arranque y placa de red).
// En Windows se leen con una única consulta CIM (Get-CimInstance): wmic está en desuso y ya no viene en Windows 11 reciente.
// Se evitan los módulos Get-Disk / Get-NetAdapter porque tardan varios segundos en cargar.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { networkInterfaces, platform } from 'node:os';

/** Mayúsculas y solo letras/números, para que dos lecturas del mismo dato den siempre el mismo texto. */
const limpiar = (valor) =>
  String(valor ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

/** Identificadores "de relleno" que algunos fabricantes dejan en la placa (todo ceros o todo F). */
const esRelleno = (valor) => !valor || /^(0+|F+)$/.test(valor);

const CONSULTA_WINDOWS = `
$ErrorActionPreference = 'SilentlyContinue'
$placa = (Get-CimInstance Win32_ComputerSystemProduct).UUID
$particion = Get-CimInstance Win32_DiskPartition -Filter 'BootPartition=True' | Select-Object -First 1
$indice = if ($particion) { $particion.DiskIndex } else { 0 }
$disco = (Get-CimInstance Win32_DiskDrive -Filter "Index=$indice").SerialNumber
$redes = Get-CimInstance Win32_NetworkAdapter -Filter 'PhysicalAdapter=True' | Where-Object { $_.MACAddress }
$red = $redes | Where-Object { $_.PNPDeviceID -like 'PCI*' } | Sort-Object MACAddress | Select-Object -First 1
if (-not $red) { $red = $redes | Sort-Object MACAddress | Select-Object -First 1 }
[pscustomobject]@{ placa = $placa; disco = $disco; red = $red.MACAddress } | ConvertTo-Json -Compress
`;

/** Primera MAC física que informa el sistema operativo (sin adaptadores virtuales ni de bucle local). */
function macDesdeNode() {
  const macs = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && !i.internal && i.mac && i.mac !== '00:00:00:00:00:00')
    // El bit 0x02 del primer byte marca direcciones administradas localmente (virtuales o aleatorias).
    .filter((i) => (parseInt(i.mac.slice(0, 2), 16) & 2) === 0)
    .map((i) => limpiar(i.mac))
    .sort();
  return macs[0] ?? '';
}

function leerWindows() {
  try {
    const salida = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', CONSULTA_WINDOWS],
      { encoding: 'utf8', timeout: 25_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const d = JSON.parse(salida.trim());
    return { placa: limpiar(d.placa), disco: limpiar(d.disco), red: limpiar(d.red) };
  } catch {
    return { placa: '', disco: '', red: '' };
  }
}

/** Lee un dato de la salida de `ioreg` de macOS, por ejemplo "IOPlatformUUID" = "1234-…". */
export function datoIoreg(salida, clave) {
  return new RegExp(`"${clave}"\\s*=\\s*"([^"]+)"`).exec(String(salida ?? ''))?.[1] ?? '';
}

/** Ejecuta el primer comando que funcione y devuelve su salida ('' si ninguno anda). */
function salidaDe(comandos) {
  for (const [programa, argumentos] of comandos) {
    try {
      return execFileSync(programa, argumentos, {
        encoding: 'utf8',
        timeout: 10_000,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      /* se prueba el siguiente */
    }
  }
  return '';
}

/** macOS: identificador de la placa (IOPlatformUUID) y número de serie del equipo. */
function leerMac() {
  const ioreg = salidaDe([
    ['/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']],
    ['ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']],
  ]);
  // Si ioreg no responde, el mismo UUID de la placa se obtiene con sysctl.
  const uuid =
    datoIoreg(ioreg, 'IOPlatformUUID') ||
    salidaDe([
      ['/usr/sbin/sysctl', ['-n', 'kern.uuid']],
      ['sysctl', ['-n', 'kern.uuid']],
    ]).trim();
  return { placa: limpiar(uuid), disco: limpiar(datoIoreg(ioreg, 'IOPlatformSerialNumber')), red: '' };
}

function leerOtros() {
  if (platform() === 'darwin') return leerMac();
  let placa = '';
  for (const archivo of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    try {
      placa = limpiar(readFileSync(archivo, 'utf8'));
      if (placa) break;
    } catch {
      /* se prueba el siguiente */
    }
  }
  return { placa, disco: '', red: '' };
}

/**
 * Devuelve { huella, partes, validas }: `huella` es el texto que se combina con la clave secreta,
 * `validas` es cuántos de los 3 identificadores se pudieron leer.
 */
export function obtenerHuella() {
  const leidos = platform() === 'win32' ? leerWindows() : leerOtros();
  const partes = {
    placa: esRelleno(leidos.placa) ? '' : leidos.placa,
    disco: esRelleno(leidos.disco) ? '' : leidos.disco,
    red: esRelleno(leidos.red) ? macDesdeNode() : leidos.red,
  };
  const validas = Object.values(partes).filter(Boolean).length;
  return { huella: `v1|${partes.placa}|${partes.disco}|${partes.red}`, partes, validas };
}
