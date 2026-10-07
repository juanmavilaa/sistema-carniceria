// Presets de formato de etiqueta. NINGUNO fue verificado con una balanza real:
// son ejemplos de formatos habituales en el mercado para empezar a probar.
// El preset de Creta queda vacío hasta relevar una etiqueta real (ver docs/BALANZA.md).

const prefijos2x = ['20', '21', '22', '23', '24', '25', '26', '27', '28', '29'];

export const PRESETS_BALANZA = [
  {
    id: 'creta',
    nombre: 'Creta (pendiente de relevar)',
    verificado: false,
    nota: 'Formato desconocido. Escaneá una etiqueta real y cargá el formato a mano (ver docs/BALANZA.md).',
    formato: null,
  },
  {
    id: 'generico_peso_plu5',
    nombre: 'Ejemplo: 2X + PLU de 5 dígitos + peso en gramos (5 dígitos)',
    verificado: false,
    nota: 'Ejemplo genérico NO verificado con la balanza real.',
    formato: {
      longitud: 13,
      prefijos: prefijos2x,
      plu: { inicio: 2, largo: 5 },
      valor: { inicio: 7, largo: 5 },
      tipo_valor: 'peso',
      decimales: 3,
      validar_digito: true,
    },
  },
  {
    id: 'generico_importe_plu5',
    nombre: 'Ejemplo: 2X + PLU de 5 dígitos + importe en pesos (5 dígitos)',
    verificado: false,
    nota: 'Ejemplo genérico NO verificado. Ojo: con 5 dígitos el importe máximo es $ 99.999.',
    formato: {
      longitud: 13,
      prefijos: prefijos2x,
      plu: { inicio: 2, largo: 5 },
      valor: { inicio: 7, largo: 5 },
      tipo_valor: 'importe',
      decimales: 0,
      validar_digito: true,
    },
  },
  {
    id: 'generico_importe_plu4',
    nombre: 'Ejemplo: 2X + PLU de 4 dígitos + importe en pesos (6 dígitos)',
    verificado: false,
    nota: 'Ejemplo genérico NO verificado con la balanza real.',
    formato: {
      longitud: 13,
      prefijos: prefijos2x,
      plu: { inicio: 2, largo: 4 },
      valor: { inicio: 6, largo: 6 },
      tipo_valor: 'importe',
      decimales: 0,
      validar_digito: true,
    },
  },
  {
    id: 'generico_peso_plu4',
    nombre: 'Ejemplo: 2X + PLU de 4 dígitos + peso en gramos (6 dígitos)',
    verificado: false,
    nota: 'Ejemplo genérico NO verificado con la balanza real.',
    formato: {
      longitud: 13,
      prefijos: prefijos2x,
      plu: { inicio: 2, largo: 4 },
      valor: { inicio: 6, largo: 6 },
      tipo_valor: 'peso',
      decimales: 3,
      validar_digito: true,
    },
  },
];

export const obtenerPreset = (id) => PRESETS_BALANZA.find((p) => p.id === id) ?? null;
