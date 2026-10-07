// "¿Cómo hago…?": respuestas cortas a las dudas más comunes y lista de atajos de teclado.
import { html, icono, pintar } from '../ui.js';

const PREGUNTAS = [
  [
    'Abrir la caja al empezar el día',
    [
      'Entrá a Caja (Alt+1).',
      'Contá el efectivo que hay en la caja (el cambio) y escribilo en "Fondo inicial".',
      'Apretá "Abrir caja". Ya podés vender.',
    ],
  ],
  [
    'Vender un producto con la etiqueta de la balanza',
    [
      'Pesá el corte en la balanza e imprimí la etiqueta.',
      'En Caja, pasá el lector por el código de la etiqueta: el producto se agrega solo con su peso.',
      'Si aparece un aviso de PLU desconocido, cargá ese PLU en el producto (Productos › Editar).',
    ],
  ],
  [
    'Vender un producto sin código',
    [
      'Escribí parte del nombre en el campo de escaneo y apretá Enter (o F4).',
      'Elegí el producto con las flechas y Enter.',
      'Escribí el peso en kg (por ejemplo 1,250) o pasá a "Por importe" para cobrar un monto fijo.',
    ],
  ],
  [
    'Cobrar con varios medios de pago',
    [
      'Apretá F2.',
      'Elegí el primer medio (por ejemplo Débito con Alt+2), escribí cuánto paga con ese medio y Enter.',
      'El sistema completa lo que falta en efectivo: escribí cuánto te dio y Enter. Te muestra el vuelto.',
    ],
  ],
  [
    'Hacer un descuento',
    [
      'Con la venta cargada apretá F7.',
      'Elegí porcentaje o monto fijo y escribí el valor.',
      'Si supera el límite configurado, al cobrar se pide el PIN del dueño.',
    ],
  ],
  [
    'Dejar una venta en espera',
    [
      'Apretá F8 y, si querés, escribí un nombre (por ejemplo "Señora de rojo").',
      'Para retomarla apretá F9 y elegila de la lista.',
    ],
  ],
  [
    'Anular una venta',
    [
      'Caja › Ventas del día › Ver.',
      'Apretá "Anular", escribí el motivo e ingresá el PIN del dueño.',
      'El stock vuelve y el dinero se descuenta de la caja abierta.',
    ],
  ],
  [
    'Cerrar la caja',
    [
      'Caja › Cerrar caja.',
      'Contá el efectivo y revisá los totales de tarjetas, transferencias y QR.',
      'El sistema muestra la diferencia; confirmá. Se hace un respaldo automático.',
    ],
  ],
  [
    'Cargar mercadería que llegó',
    [
      'Mercadería › Ingreso directo para productos sueltos.',
      'Mercadería › Desposte para una media res o pieza entera: cargás el peso total y el sistema reparte los kilos por corte.',
      'Marcá "Registrar también la compra" para que quede la deuda con el proveedor.',
    ],
  ],
  [
    'Subir los precios por la inflación',
    [
      'Productos › Actualizar precios.',
      'Elegí porcentaje (por ejemplo 8) y a qué productos (todos, una categoría o los que marcaste).',
      'Mirá la vista previa y apretá "Aplicar cambios" (pide el PIN).',
    ],
  ],
  [
    'Pagarle a un proveedor',
    [
      'Proveedores › Registrar pago.',
      'Puede ser parcial: el resto queda como deuda.',
      'Si pagás en efectivo con la caja abierta, el dinero sale de la caja.',
    ],
  ],
  [
    'Anotar un gasto (luz, alquiler, sueldos)',
    [
      'Gastos › completá categoría, monto y medio de pago.',
      'Si es en efectivo con la caja abierta, sale de la caja.',
    ],
  ],
  [
    'Ver cuánto gané en la semana',
    ['Balance › Semana. Usá las flechas para ver otras semanas.', 'Podés exportarlo a Excel o PDF.'],
  ],
  [
    'Hacer o restaurar un respaldo',
    [
      'Configuración › Respaldos (pide el PIN).',
      '"Hacer un respaldo ahora" guarda una copia; "Descargar" la baja a un pendrive.',
      '"Restaurar" vuelve el sistema a como estaba en ese respaldo.',
    ],
  ],
  [
    'El lector de códigos no escribe nada',
    [
      'Verificá que esté conectado por USB y que la luz se encienda.',
      'Hacé clic en el campo de escaneo de la Caja y probá de nuevo.',
      'El lector tiene que estar configurado como teclado y terminar con Enter (ver INSTALACION.md).',
    ],
  ],
];

const ATAJOS = [
  ['F2', 'Cobrar'],
  ['F3', 'Editar el ítem elegido'],
  ['F4', 'Buscar producto'],
  ['F6', 'Producto con importe manual'],
  ['F7', 'Descuento'],
  ['F8', 'Suspender venta'],
  ['F9', 'Retomar venta suspendida'],
  ['Supr', 'Quitar el ítem elegido'],
  ['↑ ↓', 'Elegir ítem de la venta'],
  ['Esc', 'Cancelar / cerrar ventana'],
  ['Ctrl+P', 'Reimprimir el último ticket'],
  ['Alt+1 … Alt+8', 'Ir a cada pantalla del menú'],
  ['Alt+1 … Alt+9 (al cobrar)', 'Elegir medio de pago'],
  ['3*código', 'Agregar 3 unidades de un producto'],
  ['F1', 'Esta ayuda'],
];

export async function montar(contenedor) {
  pintar(
    contenedor,
    html`<div class="encabezado"><h1>${icono('circle-help')} ¿Cómo hago…?</h1></div>
      <div class="grilla" style="grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); align-items: start">
        <div class="faq">
          ${PREGUNTAS.map(
            ([titulo, pasos], i) =>
              html`<details ${i === 0 ? html`open` : ''}>
                <summary>${titulo}</summary>
                <ol>
                  ${pasos.map((p) => html`<li>${p}</li>`)}
                </ol>
              </details>`,
          )}
        </div>
        <div class="tarjeta" style="margin: 0">
          <div class="tarjeta-titulo"><h2>${icono('keyboard')} Atajos de teclado</h2></div>
          <div class="lista-atajos" style="grid-template-columns: 1fr">
            ${ATAJOS.map(([k, t]) => html`<div><span class="kbd">${k}</span> ${t}</div>`)}
          </div>
          <div class="aviso" style="margin-top: 16px">
            ${icono('lock')}
            <div>
              El <strong>PIN del dueño</strong> se pide para: configuración, anulaciones, precios, descuentos
              grandes, ajustes de stock y restauraciones. Una vez ingresado vale 5 minutos.
            </div>
          </div>
        </div>
      </div>`,
  );
  return {};
}
