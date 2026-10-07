/** Minúsculas, sin acentos y con espacios simples: para comparar y buscar. */
export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Escapa los comodines de LIKE. */
export function escaparLike(texto) {
  return texto.replace(/[\\%_]/g, (c) => `\\${c}`);
}
