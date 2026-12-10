import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datoIoreg, obtenerHuella } from '../../src/licencia/huella.js';

test('macOS: se leen el UUID y el número de serie de la salida de ioreg', () => {
  const salida = `+-o MacBookPro18,3  <class IOPlatformExpertDevice, id 0x100000110>
    {
      "IOPlatformSerialNumber" = "C02XK1ABMD6M"
      "IOPlatformUUID" = "6F3A2B1C-1234-5678-9ABC-DEF012345678"
      "manufacturer" = <"Apple Inc.">
    }`;
  assert.equal(datoIoreg(salida, 'IOPlatformUUID'), '6F3A2B1C-1234-5678-9ABC-DEF012345678');
  assert.equal(datoIoreg(salida, 'IOPlatformSerialNumber'), 'C02XK1ABMD6M');
  assert.equal(datoIoreg(salida, 'NoExiste'), '');
  assert.equal(datoIoreg(undefined, 'IOPlatformUUID'), '');
});

test('la huella de este equipo es estable y tiene al menos 2 de 3 identificadores', () => {
  const a = obtenerHuella();
  const b = obtenerHuella();
  assert.equal(a.huella, b.huella);
  assert.ok(a.validas >= 2, `solo se leyeron ${a.validas} identificadores`);
});
