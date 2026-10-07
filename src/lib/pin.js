import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** Hashea un PIN con scrypt y sal aleatoria. Formato: scrypt$sal$hash (hex). */
export function hashearPin(pin) {
  const sal = randomBytes(16);
  const hash = scryptSync(String(pin), sal, 32);
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}

export function verificarPin(pin, guardado) {
  if (!guardado || typeof guardado !== 'string') return false;
  const [algoritmo, salHex, hashHex] = guardado.split('$');
  if (algoritmo !== 'scrypt' || !salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = scryptSync(String(pin), Buffer.from(salHex, 'hex'), esperado.length);
  return timingSafeEqual(esperado, calculado);
}

export function pinValido(pin) {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin);
}
