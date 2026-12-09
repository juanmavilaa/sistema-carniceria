// "¿Cómo hago…?": ayuda con buscador, temas, guía del primer día, glosario y atajos.
// Cada respuesta tiene un botón "Llevame ahí" que abre la pantalla correspondiente.
import { estado } from '../estado.js';
import { $, $$, hayModalAbierto, html, icono, pintar } from '../ui.js';

// ------------------------------------------------------------------ Contenido

const TEMAS = [
  { id: 'empezar', titulo: 'Empezar el día', icono: 'store' },
  { id: 'vender', titulo: 'Vender y cobrar', icono: 'shopping-cart' },
  { id: 'cerrar', titulo: 'Cerrar el día', icono: 'lock' },
  { id: 'mercaderia', titulo: 'Mercadería', icono: 'truck' },
  { id: 'precios', titulo: 'Productos y precios', icono: 'package' },
  { id: 'plata', titulo: 'Proveedores, gastos y balance', icono: 'handshake' },
  { id: 'problemas', titulo: 'Algo salió mal', icono: 'triangle-alert' },
  { id: 'sistema', titulo: 'PIN, respaldos y configuración', icono: 'settings' },
];

/**
 * t: pregunta · pasos: lista de pasos · ruta: pantalla a la que lleva el botón · claves: sinónimos para el buscador
 * nota: aviso opcional · img: [archivo, descripción] opcional
 */
const PREGUNTAS = [
  // ---------------------------------------------------------------- Empezar el día
  {
    tema: 'empezar',
    t: 'Abrir la caja al empezar el día',
    ruta: 'caja',
    claves: 'abrir caja empezar arrancar iniciar fondo cambio apertura',
    pasos: [
      'Entrá a Caja (Alt+1 o el menú de la izquierda).',
      'Contá el efectivo que hay en la caja para dar cambio y escribilo en "Fondo inicial". Si no hay nada, dejalo vacío.',
      'Apretá "Abrir caja". Ya podés vender.',
    ],
    nota: 'Sin la caja abierta no se puede vender, cobrar ni anular.',
  },
  {
    tema: 'empezar',
    t: 'Aparece un aviso de "la caja que está abierta es de otro día"',
    ruta: 'caja',
    claves: 'caja anterior ayer no se cerro aviso abierta de otro dia advertencia cerrar caja vieja',
    pasos: [
      'Significa que ayer (o antes) la caja quedó sin cerrar.',
      'Tocá el botón del aviso para cerrarla: contá el efectivo que había y confirmá.',
      'Después abrí una caja nueva con el fondo inicial de hoy.',
    ],
    nota: 'Si seguís con la caja vieja, las ventas de hoy se mezclan con las de ese día.',
  },
  {
    tema: 'empezar',
    t: 'Cómo moverme por el sistema',
    ruta: 'caja',
    claves: 'menu menú pantallas navegar pestañas donde esta dónde está secciones',
    pasos: [
      'El menú de la izquierda tiene todas las pantallas: Caja, Productos, Mercadería, Proveedores, Gastos, Balance, Configuración y esta ayuda.',
      'También podés usar el teclado: Alt+1 Caja, Alt+2 Productos, Alt+3 Mercadería, Alt+4 Proveedores, Alt+5 Gastos, Alt+6 Balance, Alt+7 Configuración.',
      'En cada pantalla hay un botón "?" arriba a la derecha con una ayuda corta de esa pantalla.',
    ],
  },
  {
    tema: 'empezar',
    t: 'Cambiar entre tema claro y oscuro',
    claves: 'tema oscuro claro modo noche color pantalla brillo',
    pasos: [
      'Abajo del menú de la izquierda está el botón "Tema oscuro" / "Tema claro". Tocalo para cambiar.',
    ],
  },

  // ---------------------------------------------------------------- Vender y cobrar
  {
    tema: 'vender',
    t: 'Vender un producto envasado con el lector de códigos',
    ruta: 'caja',
    claves: 'escanear escaner lector codigo barras pistola envasado agregar producto',
    pasos: [
      'En Caja, pasá el lector por el código de barras. No hace falta hacer clic en ningún lado: el campo de arriba siempre está listo.',
      'El producto aparece en la lista. Si lo pasás de nuevo, suma una unidad más.',
      'Cuando termines, apretá F2 para cobrar.',
    ],
    img: ['caja.png', 'Pantalla de Caja con una venta en curso'],
  },
  {
    tema: 'vender',
    t: 'Vender con la etiqueta de la balanza',
    ruta: 'caja',
    claves: 'balanza etiqueta peso pesar creta plu corte etiquetadora',
    pasos: [
      'Pesá el corte en la balanza e imprimí la etiqueta.',
      'En Caja, pasá el lector por el código de la etiqueta: el producto se agrega solo, con su peso.',
      'Si aparece "PLU desconocido", ese producto no tiene cargado el número de la balanza: cargalo en Productos › Editar › PLU.',
    ],
    nota: 'El importe se calcula con el precio del sistema. Si la balanza tiene otro precio, puede haber una diferencia: el sistema te avisa.',
  },
  {
    tema: 'vender',
    t: 'Vender un producto que no tiene código (buscar por nombre)',
    ruta: 'caja',
    claves: 'buscar nombre sin codigo f4 carne corte kilo peso a mano',
    pasos: [
      'En Caja, escribí parte del nombre (por ejemplo "vacio") y apretá Enter, o apretá F4.',
      'Elegí el producto con las flechas ↑ ↓ y Enter.',
      'Escribí el peso en kilos (por ejemplo 1,250) y Enter. Para productos por unidad, escribí la cantidad.',
    ],
  },
  {
    tema: 'vender',
    t: 'Vender por importe: "dame $ 5.000 de picada"',
    ruta: 'caja',
    claves: 'importe plata pesos monto cliente pide mil pesos de picada por plata',
    pasos: [
      'Buscá el producto con F4 y elegilo.',
      'En la ventana de peso, pasá a la pestaña "Por importe".',
      'Escribí el importe (por ejemplo 5000) y Enter. El sistema calcula los kilos solo.',
    ],
  },
  {
    tema: 'vender',
    t: 'Agregar varias unidades iguales de una vez',
    ruta: 'caja',
    claves: 'varias unidades multiplicar cantidad por tres carbon x3 3*',
    pasos: [
      'En el campo de arriba escribí la cantidad, un asterisco y el código. Por ejemplo: 3*7790001000019.',
      'Apretá Enter: se agregan las 3 unidades juntas.',
    ],
    nota: 'Solo para productos por unidad (carbón, huevos, sal, hueso, grasa…). Los productos por kilo piden el peso.',
  },
  {
    tema: 'vender',
    t: 'Vender hueso o grasa (se venden por unidad)',
    ruta: 'caja',
    claves: 'hueso huesos grasa unidad bolsa vender por unidad sin peso kilo cantidad',
    pasos: [
      'En Caja apretá F4 y buscá "hueso" o "grasa", o escribí 2* y el nombre para agregar varias juntas.',
      'Escribí la cantidad (por ejemplo 2) y Enter: no hace falta pesar.',
      'Se cobra como cualquier otra venta (F2).',
    ],
    nota: 'El precio cargado es por unidad. Si querés cambiarlo: Productos › Editar (pide el PIN).',
  },
  {
    tema: 'vender',
    t: 'Cobrar algo que no está cargado (importe manual)',
    ruta: 'caja',
    claves: 'importe manual generico varios f6 no esta cargado producto nuevo libre',
    pasos: [
      'En Caja apretá F6.',
      'Escribí el importe y, si querés, una descripción (por ejemplo "Bolsas").',
      'Apretá Agregar.',
    ],
  },
  {
    tema: 'vender',
    t: 'Corregir o quitar un producto de la venta',
    ruta: 'caja',
    claves: 'corregir quitar borrar eliminar sacar editar cambiar peso cantidad item equivoque',
    pasos: [
      'Elegí el producto en la lista con las flechas ↑ ↓ (o haciendo clic).',
      'Para cambiar el peso o la cantidad apretá F3 (o el lápiz de la fila).',
      'Para sacarlo apretá Supr (o el tachito de la fila).',
    ],
    nota: 'El precio no se edita en la venta. Si querés cobrar menos, usá el descuento (F7).',
  },
  {
    tema: 'vender',
    t: 'Cobrar en efectivo y dar el vuelto',
    ruta: 'caja',
    claves: 'cobrar efectivo vuelto cambio f2 pagar plata billete',
    pasos: [
      'Con la venta cargada, apretá F2. Ya viene elegido "Efectivo".',
      'Escribí cuánto te entregó el cliente (por ejemplo 20000) y Enter.',
      'El sistema muestra el vuelto en grande. Si el cliente paga justo, apretá Enter directamente.',
      'El ticket sale solo por la impresora. Las ventas en efectivo no se facturan: es un ticket común.',
    ],
    img: ['cobro.png', 'Pantalla de cobro'],
  },
  {
    tema: 'vender',
    t: 'Cobrar con Postnet (tarjeta, QR o transferencia)',
    ruta: 'caja',
    claves:
      'tarjeta debito credito transferencia qr mercado pago posnet postnet cobrar medio de pago factura',
    pasos: [
      'Cobrá primero en el posnet (la máquina de la tarjeta, el QR o la transferencia).',
      'En el sistema apretá F2 y elegí "Postnet" tocándolo o con Alt+2.',
      'El monto ya viene completo: apretá Enter para cobrar.',
      'El sistema factura solo, sin pedirte datos, y el ticket sale con la factura (CAE y código QR).',
    ],
    nota: 'Con Postnet no se puede cobrar más que el total: el vuelto solo existe en efectivo. Si querés ponerle los datos del cliente a la factura, abrí "Datos del cliente para la factura" antes de cobrar.',
  },
  {
    tema: 'vender',
    t: 'Cobrar una parte en efectivo y otra con Postnet (pago mixto)',
    ruta: 'caja',
    claves: 'mixto dividir pagar mitad parte combinar varios medios dos formas de pago efectivo postnet',
    pasos: [
      'Apretá F2. Ya viene elegido "Efectivo".',
      'Escribí cuánto paga en efectivo (por ejemplo 5000) y apretá Enter. Queda anotado y el sistema pasa solo a "Postnet" con lo que falta.',
      'Cobrá esa parte en el posnet y apretá Enter para terminar.',
      'El ticket sale solo. Se factura únicamente la parte pagada con Postnet; en el ticket aparece "Importe facturado".',
    ],
    nota: 'También funciona al revés: empezá por Postnet y el resto lo completás en efectivo.',
  },
  {
    tema: 'vender',
    t: 'Hacer un descuento',
    ruta: 'caja',
    claves: 'descuento rebaja bonificacion porcentaje promocion cliente amigo menos',
    pasos: [
      'Con la venta cargada apretá F7.',
      'Elegí "Porcentaje" o "Monto fijo" y escribí el valor.',
      'Apretá Aplicar. Si el descuento supera el límite configurado, al cobrar te pide el PIN del dueño.',
    ],
  },
  {
    tema: 'vender',
    t: 'Dejar una venta en espera y atender a otro cliente',
    ruta: 'caja',
    claves: 'suspender espera pausa retomar f8 f9 guardar venta otro cliente',
    pasos: [
      'Apretá F8 y, si querés, escribí un nombre para reconocerla (por ejemplo "Señora de rojo").',
      'Atendé al otro cliente.',
      'Para volver a la primera apretá F9 y elegila de la lista.',
    ],
  },
  {
    tema: 'vender',
    t: 'Cancelar la venta que estoy armando',
    ruta: 'caja',
    claves: 'cancelar vaciar empezar de nuevo descartar venta en curso esc',
    pasos: [
      'Con el campo de arriba vacío, apretá Esc (o el botón rojo "Cancelar").',
      'Confirmá. La venta se descarta y no queda registrada.',
    ],
    nota: 'Esto es solo para una venta que todavía no se cobró. Si ya se cobró, hay que anularla (ver "Anular una venta").',
  },
  {
    tema: 'vender',
    t: 'Imprimir o reimprimir un ticket',
    ruta: 'caja',
    claves: 'ticket imprimir reimprimir comprobante recibo papel pdf impresora copia automatico',
    pasos: [
      'El ticket sale solo al terminar de cobrar: no hace falta apretar nada. En las ventas con Postnet sale recién cuando la factura ya está lista.',
      'Para sacar otra copia de la última venta apretá Ctrl+P, o tocá "Ticket" en el panel de la derecha ("Última venta"). "PDF" lo guarda como archivo.',
      'Para una venta anterior: Caja › Ventas del día › Ver › Imprimir.',
    ],
    nota: 'Imprime por la impresora predeterminada de Windows (la del ticket). Si no sale nada, mirá "La impresora no imprime…" en Algo salió mal.',
  },
  {
    tema: 'vender',
    t: 'Ver lo que vendí hoy',
    ruta: 'caja',
    claves: 'ventas del dia hoy lista historial vendido total revisar',
    pasos: [
      'En Caja, tocá la pestaña "Ventas del día".',
      'Ahí ves todas las ventas con hora, medio de pago y total. Tocá "Ver" para el detalle de una.',
      'Para ver el resumen completo con gráficos, usá Balance.',
    ],
    img: ['ventas-del-dia.png', 'Lista de ventas del día'],
  },
  {
    tema: 'vender',
    t: 'Sacar o poner plata en la caja (retiro / ingreso)',
    ruta: 'caja',
    claves: 'retiro ingreso sacar plata poner banco depositar retirar dinero caja movimiento',
    pasos: [
      'En Caja tocá "Ingreso / retiro" (arriba a la derecha).',
      'Elegí si es un ingreso o un retiro, escribí el monto y el motivo (por ejemplo "Retiro para el banco").',
      'Queda anotado y se tiene en cuenta al cerrar la caja.',
    ],
    nota: 'Siempre se anotan en efectivo.',
  },
  {
    tema: 'vender',
    t: 'Qué se factura y qué no (Efectivo y Postnet)',
    ruta: 'caja',
    claves:
      'factura facturar afip arca cae factura c cliente cuit dni facturacion electronica efectivo postnet automatica',
    pasos: [
      'Postnet (tarjeta, QR, transferencia): se factura sola, siempre, sin que tengas que cargar nada. Sale Factura C a nombre del carnicero (Monotributo).',
      'Efectivo: no se factura. Sale un ticket común.',
      'Pago mixto: se factura solo la parte pagada con Postnet.',
      'Si alguna vez necesitás facturar una venta en efectivo: Caja › Ventas del día › Ver › "Facturar".',
      'Si un cliente pide la factura con sus datos, abrí "Datos del cliente para la factura" en la ventana de cobro y cargá DNI o CUIT antes de cobrar. Desde cierto monto es obligatorio identificar al cliente.',
    ],
    nota: 'Las facturas son reales y quedan informadas a ARCA. Las que no se pueden emitir (por ejemplo sin internet) quedan en Caja › Pendientes de facturar.',
  },

  // ---------------------------------------------------------------- Cerrar el día
  {
    tema: 'cerrar',
    t: 'Cerrar la caja al terminar el día',
    ruta: 'caja',
    claves: 'cerrar caja arqueo fin del dia terminar contar plata cierre',
    pasos: [
      'En Caja tocá "Cerrar caja".',
      'Contá el efectivo que hay y escribilo. Revisá también los total de Postnet contra los comprobantes del posnet.',
      'El sistema muestra la diferencia (lo que sobra o falta). Confirmá.',
      'Se hace un respaldo automático. Podés tocar "Imprimir cierre" para guardar el resumen.',
    ],
  },
  {
    tema: 'cerrar',
    t: 'Al cerrar la caja hay diferencia: ¿qué hago?',
    ruta: 'caja',
    claves: 'diferencia faltante sobrante no cierra no coincide plata de mas de menos arqueo',
    pasos: [
      'Una diferencia chica es normal (vuelto mal dado, una moneda). El sistema la registra y no hace falta repetir nada.',
      'Si es grande, revisá en "Ventas del día" si hay ventas anuladas, y si hiciste retiros o pagos en efectivo sin anotar.',
      'Para ver cualquier cierre anterior: Caja › Cajas anteriores › Detalle.',
    ],
  },
  {
    tema: 'cerrar',
    t: 'Ver cajas de días anteriores',
    ruta: 'caja',
    claves: 'cajas anteriores historial cierres viejos ayer dias pasados',
    pasos: [
      'En Caja tocá la pestaña "Cajas anteriores": pide el PIN del dueño (el mismo de Configuración).',
      'Después tocá "Detalle" en el día que quieras ver.',
    ],
  },
  {
    tema: 'cerrar',
    t: 'Generar un código de barras nuevo para anular ventas (dueño)',
    ruta: 'configuracion',
    claves: 'codigo barras anulacion generar nuevo rotar cambiar pin foto celular escanear anular',
    pasos: [
      'Configuración › Código de anulación › "Generar nuevo código de barras".',
      'Ingresá tu PIN de 4 dígitos (el de siempre) y confirmá.',
      'Sacale una foto al código con el celular: aparece una sola vez y no se puede imprimir.',
      'El código anterior deja de funcionar enseguida. Cambialo una vez por mes o si sospechás que se filtró.',
    ],
    nota: 'Para anular una venta hay que escanear el código vigente: el PIN no alcanza. El código inicial es el 7798162838854.',
  },
  {
    tema: 'cerrar',
    t: 'Ver las ventas anuladas (por día o por mes)',
    ruta: 'caja',
    claves: 'ventas anuladas historial anulaciones intentos fallidos dia mes sospechoso',
    pasos: [
      'Caja › pestaña "Ventas anuladas".',
      'Elegí "Día" (con la fecha) o "Mes".',
      'Ves cuándo se hizo y se anuló cada venta, los productos, el método de pago y el motivo, más el total anulado y los intentos fallidos.',
    ],
  },
  {
    tema: 'vender',
    t: 'Hacer una Factura A (cliente con CUIT) — solo como Responsable Inscripto',
    ruta: 'caja',
    claves:
      'factura a cliente cuit responsable inscripto monotributista empresa iva discriminado buscar cliente',
    pasos: [
      'En Caja, cargá la venta y apretá F2.',
      'Abrí "Datos del cliente para la factura" y tocá "Factura A (cliente con CUIT)".',
      'Escribí el CUIT y tocá "Buscar cliente guardado". Si es la primera vez, completá la razón social y elegí si es Responsable Inscripto o Monotributo.',
      'Cobrá como siempre. El cliente queda guardado para la próxima.',
    ],
    nota: 'Si el cliente no pide Factura A, no hace falta tocar nada: a un consumidor final se le emite Factura B sola. Desde $ 10.000.000 hay que identificarlo (DNI o CUIT).',
  },
  {
    tema: 'cerrar',
    t: 'Hacer una nota de crédito de solo algunos productos (parcial)',
    ruta: 'caja',
    claves: 'nota de credito parcial devolucion un producto factura a b corregir acreditar',
    pasos: [
      'Caja › Ventas del día › Ver, en la venta facturada.',
      'Tocá "Nota de crédito parcial", marcá los productos que se devuelven y confirmá (pide el PIN).',
      'Si en cambio anulás la venta, se emite una nota de crédito por todo lo que falte acreditar.',
    ],
    nota: 'Una Factura C hecha cuando eras Monotributista no se corrige desde el sistema: consultalo con la contadora.',
  },
  {
    tema: 'plata',
    t: 'Confirmar el IVA de los productos (Responsable Inscripto)',
    ruta: 'configuracion',
    claves: 'iva alicuota productos 10,5 21 confirmar categoria exento no gravado precio final',
    pasos: [
      'Configuración › Facturación › "IVA de los productos".',
      'Para cada categoría elegí la alícuota (por ejemplo carne 10,5 % y carbón 21 %) y tocá "Confirmar".',
      'Los precios que ya tenés cargados son finales (incluyen el IVA): el sistema calcula el neto y el IVA sin cambiar lo que se cobra.',
      'Un producto suelto se cambia en Productos › Editar › "IVA del producto".',
    ],
    nota: 'Mientras un producto está "sin confirmar" se factura con 10,5 %.',
  },
  {
    tema: 'plata',
    t: 'Sacar el Libro IVA Ventas del mes (para la contadora)',
    ruta: 'configuracion',
    claves: 'libro iva ventas mes contadora excel csv exportar facturas notas de credito',
    pasos: [
      'Configuración › Facturación › "Libro IVA Ventas".',
      'Elegí el mes (y, si querés, un punto de venta) y tocá "CSV" o "Excel".',
      'Incluye neto e IVA por alícuota y total de cada comprobante; las notas de crédito restan.',
    ],
  },
  {
    tema: 'sistema',
    t: 'Pasar el comercio a Responsable Inscripto (activar Factura A y B)',
    ruta: 'configuracion',
    claves: 'responsable inscripto activar factura a b monotributo cambio condicion punto de venta ri',
    pasos: [
      'Configuración › Facturación › "Responsable Inscripto (Factura A y B)" › "Revisar si está todo listo".',
      'Tienen que estar en verde la conexión con ARCA, el punto de venta de Responsable Inscripto y los datos del emisor.',
      'Tocá "Activar Responsable Inscripto", confirmá y escribí el texto que pide.',
      'El sistema hace un respaldo solo y desde ese momento emite Facturas A y B, nunca más C.',
    ],
    nota: 'Hacelo cuando la contadora te confirme el alta. Las Facturas C anteriores siguen visibles y se pueden reimprimir.',
  },
  {
    tema: 'vender',
    t: 'Cambiar el método de pago de una venta (efectivo ↔ Postnet)',
    ruta: 'caja',
    claves: 'cambiar metodo medio de pago venta efectivo postnet equivoque cobre con otro medio corregir',
    pasos: [
      'Caja › Ventas del día › Ver, en la venta.',
      'Tocá "Cambiar método de pago", elegí el método nuevo (si hay dos pagos, cuál cambiar) y confirmá.',
      'Los totales de efectivo y Postnet y el cierre se corrigen solos. La venta queda marcada como modificada.',
    ],
    nota: 'Solo funciona en ventas de la caja que sigue abierta. Si pasa a Postnet se factura. Una venta ya facturada por Postnet no se puede pasar a efectivo: anulala y cobrala de nuevo.',
  },
  {
    tema: 'cerrar',
    t: 'Anular una venta',
    ruta: 'caja',
    claves:
      'anular venta cancelar devolucion devolver error cobre mal cliente se arrepintio reintegro codigo escanear',
    pasos: [
      'Caja › Ventas del día › Ver, en la venta que querés anular.',
      'Tocá "Anular", escaneá el código de barras de anulación (el inicial es el 7798162838854, hasta que el dueño genere uno nuevo) y escribí el motivo.',
      'La plata se descuenta de la caja que esté abierta en ese momento.',
      'Si la venta estaba facturada, el sistema emite solo la nota de crédito que la cancela.',
    ],
    nota: 'Necesitás tener la caja abierta. Si fue un error de importe, anulá y hacé la venta de nuevo.',
  },

  // ---------------------------------------------------------------- Mercadería
  {
    tema: 'mercaderia',
    t: 'Anotar la mercadería que me trajo un proveedor (media res, cajón de pollos…)',
    ruta: 'mercaderia',
    claves:
      'mercaderia ingreso llego media res pollo cajon cerdo compra proveedor precio costo cargar registrar',
    pasos: [
      'Mercadería › "Registrar mercadería".',
      'Elegí el proveedor, escribí qué producto es (por ejemplo "Media res" o "5 cajones de pollo") y el precio total que pagaste.',
      'Tocá "Guardar". Queda en la lista y se descuenta en el cálculo de la ganancia.',
      'La merma y el despiece los llevás vos: el sistema solo guarda lo que comprás y lo que cuesta.',
    ],
  },
  {
    tema: 'mercaderia',
    t: 'Saber cuánto gané (ventas menos mercadería y gastos)',
    ruta: 'mercaderia',
    claves: 'ganancia ganancias gane calcular ingresos mercaderia gastos margen cuanto gano',
    pasos: [
      'Mercadería: arriba ves lo vendido, la mercadería comprada, los gastos y la ganancia estimada. Eso está protegido: tocá "Ver ganancia (PIN)" e ingresá el PIN del dueño.',
      'Cambiá las fechas "Desde" y "Hasta" para ver otro período.',
      'La ganancia es: ventas − mercadería comprada − gastos generales (sueldos, luz, alquiler… se cargan en Gastos).',
    ],
  },
  {
    tema: 'mercaderia',
    t: 'Corregir o borrar una mercadería mal cargada',
    ruta: 'mercaderia',
    claves: 'borrar eliminar corregir mercaderia equivoque error compra mal cargada',
    pasos: [
      'Mercadería › tocá el tachito de la fila que está mal (pide el PIN del dueño).',
      'Volvé a cargarla con "Registrar mercadería".',
    ],
  },

  // ---------------------------------------------------------------- Productos y precios
  {
    tema: 'precios',
    t: 'Cargar un producto nuevo',
    ruta: 'productos',
    claves: 'nuevo producto crear alta agregar cargar corte articulo',
    pasos: [
      'Productos › "Nuevo producto".',
      'Escribí el nombre, elegí si se vende por kilo o por unidad y poné el precio.',
      'Opcional: código de barras (si es envasado), PLU (el número en la balanza) y categoría.',
      'Tocá Guardar.',
    ],
    img: ['productos.png', 'Pantalla de Productos'],
  },
  {
    tema: 'precios',
    t: 'Agregar un producto nuevo: en el sistema y en la balanza iTegra',
    ruta: 'productos',
    claves:
      'nuevo producto agregar alta articulo corte balanza itegra kretz plu transmitir cargar etiqueta carne enviar a la balanza precio nuevo',
    pasos: [
      'PARTE 1 · EN EL SISTEMA (Productos › "Nuevo producto", en esta misma computadora)',
      'Nombre: como querés verlo en la Caja y en el ticket. Categoría: vacuno, cerdo, pollo, etc.',
      '"Se vende por": kilo para lo que se pesa, o unidad para lo que se cuenta (carbón, huevos…).',
      'Precio de venta: el precio por kilo (o por unidad). Es el mismo que va a tener en la balanza.',
      'PLU de balanza: el número del producto en la balanza. Elegí uno que no se repita (el sistema avisa si ya lo usa otro) y ANOTALO: lo vas a necesitar en iTegra.',
      'El costo es opcional.',
      'Tocá "Guardar".',
      'PARTE 2 · EN ITEGRA (en esta misma computadora, sin conectar cables)',
      'Abrí iTegra y agregá un artículo nuevo con: el MISMO número de PLU, el nombre (corto, para que entre en la etiqueta), el MISMO precio por kilo, y tipo "por peso". Guardá. Los nombres de los menús pueden variar un poco según la versión.',
      'No hace falta conectar nada: la balanza ya está dada de alta en iTegra (equipo "Carnicería") y se comunica por la red. Solo fijate que esté encendida y conectada. Si iTegra avisa un error de comunicación, revisá que la balanza esté prendida y con su cable de red o WiFi; como último recurso, conectala por cable USB (la balanza hace un doble bip cuando comunica).',
      'En iTegra: Comunicación › "Transmitir novedades" (manda solo lo nuevo) y Aceptar. Esperá a que termine, sin apagar nada.',
      'Si usás "Transmitir datos completos" (por ejemplo cuando cambiaste muchos productos): marcá SOLO "Departamentos, Familias y PLU\'s". Dejá sin marcar "Borrar datos antes de transmitir", "Etiquetas, Tickets y Ventana de plura" y "Configuración de barras": cambiarían el formato de la etiqueta y la Caja dejaría de reconocerla. Aceptar.',
      'PARTE 3 · COMPROBAR QUE QUEDÓ BIEN',
      'En la balanza, buscá el producto por su PLU y fijate que tenga el nombre y el precio correctos.',
      'Pesá un poco e imprimí una etiqueta.',
      'En la Caja pasá el lector por esa etiqueta: tiene que agregar el producto con el peso y el importe correctos.',
      'Si dice "PLU desconocido": el PLU de la balanza y el del sistema no coinciden, o falta cargarlo en Productos. Si el importe no coincide: el precio es distinto en la balanza y en el sistema; corregí uno de los dos y volvé a transmitir.',
    ],
    nota: 'El PLU y el precio tienen que ser IGUALES en el sistema y en iTegra. Si no se transmite a la balanza, la balanza sigue con los datos viejos.',
  },
  {
    tema: 'precios',
    t: 'Cambiar el precio de un producto que está en la balanza (sistema e iTegra)',
    ruta: 'productos',
    claves: 'cambiar precio balanza itegra aumento actualizar precio etiqueta transmitir novedades kretz',
    pasos: [
      'En el sistema: Productos › "Editar" en el producto (o "Actualizar precios" si son varios) y cambiá el precio. Pide el PIN del dueño.',
      'En iTegra: cambiá el precio del mismo artículo (mismo PLU) y guardá.',
      'Con la balanza encendida y en red (no hace falta cable): Comunicación › "Transmitir novedades" › Aceptar. Si usás "Transmitir datos completos", marcá solo "Departamentos, Familias y PLU\'s".',
      'Comprobá: pesá algo, imprimí una etiqueta y escaneala en la Caja. El importe de la etiqueta tiene que ser igual al que cobra el sistema.',
    ],
    nota: 'Si cambiás el precio en un solo lado, la etiqueta y lo que cobra la Caja van a ser distintos.',
  },
  {
    tema: 'precios',
    t: 'Cambiar el precio de un producto',
    ruta: 'productos',
    claves: 'cambiar precio modificar editar subir bajar costo valor',
    pasos: [
      'Productos › buscá el producto › "Editar".',
      'Cambiá el precio y tocá Guardar. Pide el PIN del dueño.',
      'Queda anotado en el historial de precios.',
    ],
  },
  {
    tema: 'precios',
    t: 'Subir todos los precios por inflación',
    ruta: 'productos',
    claves: 'inflacion aumento subir precios masivo porcentaje todos actualizar lista de precios',
    pasos: [
      'Productos › "Actualizar precios".',
      'Elegí porcentaje (por ejemplo 8) o monto, y a qué productos: todos, una categoría o los que marcaste.',
      'Tocá "Ver vista previa" y revisá cómo quedan los precios (el sistema redondea según la configuración).',
      'Si está bien, tocá "Aplicar cambios". Pide el PIN del dueño.',
    ],
    nota: 'Si tenés balanza, acordate de actualizar también los precios en la balanza para que coincidan.',
  },
  {
    tema: 'precios',
    t: 'Cargar muchos productos de una vez desde Excel',
    ruta: 'productos',
    claves: 'importar excel planilla csv masivo muchos productos lista cargar archivo',
    pasos: [
      'Productos › "Importar".',
      'Tocá "Descargar planilla modelo" para ver las columnas, completala en Excel y guardala.',
      'Elegí el archivo. El sistema te muestra los errores fila por fila antes de guardar nada.',
      'Tocá "Importar".',
    ],
  },
  {
    tema: 'precios',
    t: 'Sacar un producto de la venta sin borrarlo',
    ruta: 'productos',
    claves: 'desactivar borrar eliminar sacar producto ya no vendo activo inactivo',
    pasos: [
      'Productos › "Editar" en el producto.',
      'Desmarcá "Producto activo (se puede vender)" y guardá. Ya no aparece en la Caja, pero se conserva todo su historial.',
      'Para volver a verlo en la lista de Productos, tildá "Ver inactivos".',
    ],
  },

  // ---------------------------------------------------------------- Proveedores, gastos y balance
  {
    tema: 'plata',
    t: 'Cargar un proveedor nuevo',
    ruta: 'proveedores',
    claves: 'proveedor nuevo alta frigorifico distribuidor cargar cuit telefono',
    pasos: ['Proveedores › "Nuevo proveedor", completá el nombre (el resto es opcional) y Guardar.'],
  },
  {
    tema: 'plata',
    t: 'Ver cuánto le compré a cada proveedor',
    ruta: 'proveedores',
    claves: 'proveedor total comprado cuanto compre gaste mercaderia',
    pasos: [
      'Proveedores: la columna "Total comprado" suma todo lo que anotaste en Mercadería de ese proveedor.',
      'Para ver el detalle y filtrar por fechas, andá a Mercadería y elegí el proveedor.',
    ],
  },
  {
    tema: 'plata',
    t: 'Anotar un gasto (luz, alquiler, sueldos…)',
    ruta: 'gastos',
    claves: 'gasto luz alquiler sueldo impuesto agua gas insumos servicio egreso',
    pasos: [
      'Gastos › "Agregar gasto".',
      'Elegí la categoría, escribí el monto y el medio de pago.',
      'Si es en efectivo con la caja abierta, sale de la caja (podés desmarcar "Sale de la caja abierta" si lo pagaste con otra plata).',
    ],
    img: ['gastos.png', 'Pantalla de Gastos'],
  },
  {
    tema: 'plata',
    t: 'Ver cuánto gané en la semana o en el mes',
    ruta: 'balance',
    claves: 'balance ganancia gane semana mes resultado neto cuanto vendi ganancias utilidad flujo',
    pasos: [
      'Entrá a Balance (pide el PIN del dueño, el mismo de Configuración).',
      'Elegí Semana (con las flechas para ver otras), Día o Rango de fechas para un mes.',
      'La "Ganancia" es ventas menos la mercadería comprada y los gastos. También ves los kilos vendidos y los gráficos: ventas por día contra la semana anterior, a qué hora se vende más, qué categoría vende más y cuáles son los productos estrella.',
    ],
    img: ['balance.png', 'Balance semanal'],
  },
  {
    tema: 'plata',
    t: 'Pasarle el balance al contador (Excel o PDF)',
    ruta: 'balance',
    claves: 'exportar excel pdf contador descargar imprimir balance reporte',
    pasos: [
      'En Balance tocá "Excel" o "PDF" (arriba a la derecha). El archivo se descarga y lo podés mandar por mail o WhatsApp.',
    ],
  },

  // ---------------------------------------------------------------- Algo salió mal
  {
    tema: 'problemas',
    t: 'Me equivoqué y cobré mal una venta',
    ruta: 'caja',
    claves: 'equivoque error cobre mal importe incorrecto arreglar corregir venta cobrada',
    pasos: [
      'Anulá la venta: Caja › Ventas del día › Ver › Anular (pide motivo y PIN).',
      'La plata se descuenta de la caja.',
      'Hacé la venta de nuevo, bien esta vez.',
    ],
  },
  {
    tema: 'problemas',
    t: 'El cliente se arrepintió o devuelve algo después de pagar',
    ruta: 'caja',
    claves: 'devolucion devolver arrepintio reintegro cambio de producto cliente vuelve',
    pasos: [
      'Anulá la venta entera: Caja › Ventas del día › Ver › Anular.',
      'Devolvé el dinero al cliente.',
      'Si se lleva otra cosa, hacé una venta nueva.',
    ],
    nota: 'Se anula la venta completa. Si solo devuelve un producto, anulá y volvé a cargar lo que sí se queda.',
  },
  {
    tema: 'problemas',
    t: 'Escaneo un producto y dice "No hay ningún producto con ese código"',
    ruta: 'productos',
    claves: 'codigo desconocido no existe no encuentra producto no aparece no lee no reconoce',
    pasos: [
      'Buscá el producto por nombre con F4 y vendelo igual.',
      'Para que la próxima vez lo reconozca: Productos › buscá el producto › Editar › cargá el código de barras (o creá el producto si no existe).',
    ],
  },
  {
    tema: 'problemas',
    t: 'Aparece "PLU desconocido" o "etiqueta inválida" con la balanza',
    ruta: 'productos',
    claves: 'plu desconocido etiqueta invalida balanza digito verificador no lee peso cero',
    pasos: [
      'PLU desconocido: ese producto no tiene el número de la balanza. Cargalo en Productos › Editar › PLU.',
      'Dígito verificador / etiqueta mal leída: escaneala de nuevo. Si sigue, limpiá el cabezal de la balanza o la etiqueta.',
      'Si falla con todas las etiquetas, el formato de la balanza no está bien configurado: avisale a quien instaló el sistema (Configuración › Balanza).',
    ],
  },
  {
    tema: 'problemas',
    t: 'El lector de códigos no escribe nada',
    claves: 'lector no anda no funciona escaner pistola usb no escribe no lee codigo barras',
    pasos: [
      'Verificá que esté conectado por USB y que se encienda la luz.',
      'Hacé clic en el campo de escaneo de la Caja y probá de nuevo.',
      'Probá escanear en el Bloc de notas: tiene que escribir el número y pasar de renglón. Si no pasa de renglón, el lector necesita configurarse para "agregar Enter".',
      'Mientras tanto podés vender buscando por nombre con F4.',
    ],
  },
  {
    tema: 'problemas',
    t: 'Dice "La caja está cerrada" y no me deja vender',
    ruta: 'caja',
    claves: 'caja cerrada no deja vender no puedo cobrar abrir caja error',
    pasos: [
      'Entrá a Caja, escribí el fondo inicial y tocá "Abrir caja".',
      'Si ya la cerraste y querés seguir vendiendo, simplemente abrí una caja nueva.',
    ],
  },
  {
    tema: 'problemas',
    t: 'Se cortó la luz o se cerró el sistema con una venta a medias',
    claves: 'luz corte apagon se apago cerro se colgo se trabo venta a medias perdi la venta',
    pasos: [
      'Encendé la PC y abrí "Carnicería - Caja" desde el escritorio.',
      'La venta que estabas armando se recupera sola al entrar a Caja (los precios se actualizan a los vigentes).',
      'Revisá en Caja › Ventas del día que la última venta cobrada esté en la lista. Si falta, cargala de nuevo.',
    ],
    nota: 'Los datos del sistema no se pierden por apagar la PC. Cada noche y al cerrar la caja se hace un respaldo.',
  },
  {
    tema: 'problemas',
    t: 'Cerré la ventana sin querer',
    claves: 'cerre ventana sin querer cerrar x como abro de nuevo reabrir volver a abrir programa',
    pasos: [
      'Abrí de nuevo el acceso directo "Carnicería - Caja" del escritorio.',
      'No se pierde nada: el sistema sigue funcionando por detrás y la venta en curso queda guardada.',
    ],
  },
  {
    tema: 'problemas',
    t: 'Dice "No se pudo conectar con el sistema"',
    claves: 'no se pudo conectar sin conexion pantalla blanca no abre error no carga',
    pasos: [
      'Cerrá la ventana.',
      'Abrí la carpeta del sistema y hacé doble clic en detener.bat; esperá unos segundos.',
      'Abrí otra vez el acceso directo "Carnicería - Caja".',
      'Si sigue igual, avisale a quien instaló el sistema (los registros están en la carpeta data\\logs).',
    ],
  },
  {
    tema: 'problemas',
    t: 'La impresora no imprime, o el ticket sale cortado o con márgenes',
    claves: 'impresora no imprime ticket cortado margenes papel termica tamaño 58 80 mm',
    pasos: [
      'Verificá que la impresora esté prendida, con papel y elegida como predeterminada en Windows.',
      'En Configuración › Ticket revisá que el ancho del papel sea el correcto (58 u 80 mm).',
      'En el cuadro de imprimir elegí Márgenes: "Ninguno", Escala: 100 % y desmarcá "Encabezados y pies de página".',
      'Mientras tanto podés bajar el ticket en PDF desde el panel "Última venta".',
    ],
    ruta: 'configuracion',
  },
  {
    tema: 'problemas',
    t: 'No se pudo facturar una venta (sin internet o ARCA no responde)',
    ruta: 'caja',
    claves:
      'factura error no se pudo facturar pendiente arca afip internet sin conexion reintentar no facturada cae rechazada',
    pasos: [
      'La venta se cobró igual: el cliente se puede ir. Solo falta la factura.',
      'Cuando vuelva la conexión, entrá a Caja › "Pendientes de facturar" y tocá "Reintentar todas".',
      'Al facturarse, el ticket con la factura sale solo.',
      'Si sigue fallando con internet, mirá el motivo en la columna "Detalle" y avisale a quien instaló el sistema. Configuración › Facturación › "Probar conexión" muestra si la conexión con ARCA está bien.',
    ],
    nota: 'Conviene no dejar facturas pendientes de un día para el otro.',
  },
  {
    tema: 'problemas',
    t: 'El ticket no sale solo, o sale en otra impresora',
    ruta: 'configuracion',
    claves: 'ticket no imprime solo automatico dialogo imprimir ventana otra impresora pdf predeterminada',
    pasos: [
      'Revisá que la impresora del ticket (POS-58) sea la predeterminada de Windows y esté prendida y con papel.',
      'Revisá en Configuración › Ticket que esté tildada la impresión automática.',
      'Cerrá la ventana del sistema y abrí de nuevo "Carnicería - Caja": la impresión sin diálogo se activa al abrirla.',
      'Mientras tanto podés sacar el ticket con Ctrl+P o con el botón "Ticket" de la última venta.',
    ],
  },
  {
    tema: 'problemas',
    t: 'Dice "Este sistema no está autorizado para ejecutarse en este equipo"',
    claves: 'licencia no autorizado equipo otra computadora cambie de pc placa disco no abre bloqueado',
    pasos: [
      'El sistema está registrado para funcionar solo en la computadora donde se instaló.',
      'Si cambiaron la placa madre, el disco o te llevaste el sistema a otra PC, hay que pedirle una nueva autorización a quien lo instaló.',
      'No borres nada: tus datos están guardados.',
    ],
  },
  {
    tema: 'problemas',
    t: 'Reiniciar el sistema si algo anda raro',
    claves: 'reiniciar reset trabado lento colgado no responde apagar prender detener iniciar',
    pasos: [
      'Cerrá la ventana del sistema.',
      'En la carpeta del sistema hacé doble clic en detener.bat y esperá unos segundos.',
      'Abrí de nuevo "Carnicería - Caja" (o iniciar.bat).',
      'La caja abierta y las ventas siguen como estaban: reiniciar no borra nada.',
    ],
  },
  {
    tema: 'problemas',
    t: 'No puedo eliminar un pago o un gasto',
    ruta: 'gastos',
    claves: 'eliminar borrar gasto pago no me deja caja cerrada',
    pasos: [
      'Eliminar un pago o gasto pide el PIN del dueño.',
      'Si salió de una caja que ya se cerró, no se puede eliminar: para corregirlo, hacé un ingreso manual en la caja abierta (Caja › Ingreso / retiro).',
    ],
  },
  {
    tema: 'problemas',
    t: 'Me olvidé el PIN, o dice que esperar un minuto',
    claves: 'pin olvide olvidado clave contraseña bloqueado intentos demasiados no recuerdo',
    pasos: [
      'Si dice que esperes: hubo 5 intentos incorrectos seguidos. Esperá un minuto y probá de nuevo.',
      'Si no te acordás: el PIN no se puede recuperar desde el sistema. Llamá a quien instaló el sistema; puede restaurar un respaldo con un PIN que conozcas.',
    ],
    nota: 'Conviene anotar el PIN en un lugar seguro, fuera de la caja.',
  },
  {
    tema: 'problemas',
    t: 'La tecla F5 o Ctrl+R no hace nada',
    claves: 'f5 actualizar recargar refrescar no anda pagina',
    pasos: [
      'Es a propósito: recargar la página podía hacerte perder la venta en curso.',
      'Si la pantalla se ve rara, cambiá de pantalla en el menú y volvé.',
    ],
  },

  // ---------------------------------------------------------------- PIN, respaldos y configuración
  {
    tema: 'sistema',
    t: 'Qué es el PIN del dueño y cuándo me lo pide',
    ruta: 'configuracion',
    claves: 'pin duenio dueño clave contraseña seguridad desbloquear modo dueño codigo',
    pasos: [
      'Es una clave de 4 a 8 números que solo conoce el dueño.',
      'Se pide para: anular ventas, cambiar precios, descuentos grandes, ver o cambiar la configuración y restaurar respaldos.',
      'Una vez ingresado, vale 5 minutos ("Modo dueño" abajo a la izquierda). Con el candado lo bloqueás antes.',
    ],
  },
  {
    tema: 'sistema',
    t: 'Cambiar el PIN',
    ruta: 'configuracion',
    claves: 'cambiar pin nuevo clave seguridad modificar',
    pasos: [
      'En el menú de la izquierda, abajo, tocá "Cambiar PIN" (también está en Configuración › Seguridad).',
      'Escribí el PIN actual y el nuevo (4 a 8 números) dos veces, y tocá "Cambiar PIN".',
      'Desde ese momento se usa el nuevo para anular, ver el balance y entrar a Configuración.',
    ],
  },
  {
    tema: 'sistema',
    t: 'Hacer un respaldo y llevarlo en un pendrive',
    ruta: 'configuracion',
    claves: 'respaldo backup copia seguridad pendrive guardar datos descargar',
    pasos: [
      'Configuración › Respaldos (pide el PIN).',
      'Tocá "Hacer un respaldo ahora" para guardar una copia. Con "Descargar" la bajás para llevarla en un pendrive.',
      'El sistema también hace uno solo cada día y cada vez que cerrás la caja.',
    ],
    nota: 'Una vez por semana conviene copiar el último respaldo a un pendrive u otra PC: si se rompe o te roban la computadora, los datos se salvan.',
  },
  {
    tema: 'sistema',
    t: 'Volver a un respaldo anterior (restaurar)',
    ruta: 'configuracion',
    claves: 'restaurar respaldo volver atras recuperar datos perdi todo backup',
    pasos: [
      'Configuración › Respaldos › "Restaurar" en el respaldo que quieras, o "Restaurar desde un archivo".',
      'El sistema verifica el archivo y guarda una copia de seguridad de lo actual antes de reemplazarlo.',
      'Todo lo cargado después de ese respaldo se pierde: usalo solo si hace falta.',
    ],
  },
  {
    tema: 'sistema',
    t: 'Cambiar el nombre, la dirección, el logo o el pie del ticket',
    ruta: 'configuracion',
    claves: 'logo nombre comercio direccion telefono ticket pie mensaje encabezado datos del negocio',
    pasos: [
      'Configuración › Comercio: nombre, CUIT, dirección, teléfono y logo.',
      'Configuración › Ticket: encabezado, mensaje de pie (por ejemplo "¡Gracias por su compra!"), ancho del papel e impresión automática.',
    ],
  },
  {
    tema: 'sistema',
    t: 'Qué medios de pago tiene el sistema (Efectivo y Postnet)',
    ruta: 'configuracion',
    claves: 'medio de pago efectivo postnet posnet tarjeta qr transferencia mercado pago factura',
    pasos: [
      'El sistema cobra con dos medios: Efectivo y Postnet.',
      'Efectivo: no se factura (se imprime el ticket común). Postnet (tarjeta, QR, transferencia): se factura solo, siempre.',
    ],
  },
  {
    tema: 'sistema',
    t: 'Cambiar hasta cuánto puedo hacer de descuento sin PIN',
    ruta: 'configuracion',
    claves: 'limite descuento sin pin cambiar porcentaje redondeo precios',
    pasos: [
      'Configuración › Precios y descuentos.',
      'Ahí definís el porcentaje y el monto máximo de descuento sin PIN, y cómo se redondean los precios al subirlos.',
    ],
  },
  {
    tema: 'sistema',
    t: 'Apagar el sistema del todo',
    claves: 'apagar cerrar sistema detener salir terminar apagar compu',
    pasos: [
      'Para el día a día alcanza con cerrar la caja y cerrar la ventana: los datos están guardados.',
      'Para detener el sistema por completo, hacé doble clic en detener.bat (en la carpeta del sistema).',
      'Después ya podés apagar la PC de forma normal.',
    ],
  },
];

const GLOSARIO = [
  [
    'Fondo inicial',
    'La plata en efectivo que dejás en la caja al empezar el día para dar cambio.',
    'cambio apertura',
  ],
  [
    'Arqueo',
    'Contar la plata al cerrar la caja y compararla con lo que el sistema esperaba. La resta es la diferencia.',
    'cierre contar',
  ],
  [
    'PLU',
    'El número que identifica a cada producto en la balanza. Tiene que ser el mismo en la balanza y en el sistema.',
    'balanza codigo numero',
  ],
  [
    'Etiqueta de balanza',
    'La etiqueta con código de barras que imprime la balanza con el peso. Al escanearla, el producto entra con su peso.',
    'balanza ticket',
  ],
  [
    'Suspender venta',
    'Dejar una venta guardada (F8) para atender a otro cliente y retomarla después (F9).',
    'espera pausa',
  ],
  [
    'Anular',
    'Deshacer una venta ya cobrada: se descuenta la plata de la caja. Pide el PIN.',
    'devolucion cancelar',
  ],
  [
    'PIN del dueño',
    'Clave numérica que protege las acciones delicadas (precios, anulaciones, configuración).',
    'clave codigo',
  ],
  [
    'Medio de pago',
    'La forma en que paga el cliente: Efectivo o Postnet (tarjeta, QR, transferencia)',
    'tarjeta',
  ],
  [
    'Proveedor',
    'A quién le comprás la mercadería. Lo que te trae y su precio se anota en Mercadería.',
    'proveedor compra',
  ],
  [
    'Ganancia',
    'Lo que ganaste: ventas menos la mercadería que compraste y los gastos del período.',
    'resultado neto balance',
  ],
  ['Respaldo', 'Una copia de todos los datos del sistema, por si se rompe la computadora.', 'backup copia'],
  [
    'iTegra',
    'El programa de la computadora que maneja la balanza (Kretz): ahí se cargan los productos y precios que después se transmiten a la balanza.',
    'balanza kretz transmitir plu',
  ],
];

const ATAJOS = [
  ['F2', 'Cobrar'],
  ['F3', 'Editar el ítem elegido'],
  ['F4', 'Buscar producto por nombre'],
  ['F6', 'Producto con importe manual'],
  ['F7', 'Descuento'],
  ['F8', 'Suspender venta'],
  ['F9', 'Retomar venta suspendida'],
  ['Supr', 'Quitar el ítem elegido'],
  ['↑ ↓', 'Elegir ítem de la venta'],
  ['Esc', 'Cancelar / cerrar ventana'],
  ['Ctrl+P', 'Reimprimir el último ticket'],
  ['Alt+1 … Alt+7', 'Ir a cada pantalla del menú'],
  ['Alt+1 / Alt+2 (al cobrar)', 'Elegir Efectivo / Postnet'],
  ['3*código', 'Agregar 3 unidades de un producto'],
  ['F1', 'Abrir esta ayuda'],
  ['/', 'Buscar en esta ayuda'],
];

const PRIMER_DIA = [
  {
    titulo: 'Abrí la caja',
    texto: 'Contá la plata que hay para dar cambio, escribila en "Fondo inicial" y tocá "Abrir caja".',
    ruta: 'caja',
    boton: 'Ir a la Caja',
  },
  {
    titulo: 'Hacé tu primera venta',
    texto:
      'Pasá el lector por un producto, o apretá F4 y buscalo por nombre. Cuando esté todo cargado, apretá F2 para cobrar.',
    ruta: 'caja',
    boton: 'Ir a vender',
  },
  {
    titulo: 'Mirá lo que vendiste',
    texto:
      'En Caja, la pestaña "Ventas del día" lista todo. Si te equivocás, ahí mismo podés anular con el PIN.',
    ruta: 'caja',
    boton: 'Ver ventas',
  },
  {
    titulo: 'Cargá la mercadería que llegó',
    texto:
      'En Mercadería tocá "Registrar mercadería", elegí el proveedor, escribí qué te trajo (media res, cajones de pollo…) y el precio.',
    ruta: 'mercaderia',
    boton: 'Ir a Mercadería',
  },
  {
    titulo: 'Cerrá la caja',
    texto: 'Al terminar, tocá "Cerrar caja", contá el efectivo y confirmá. El sistema hace un respaldo solo.',
    ruta: 'caja',
    boton: 'Ir a cerrar',
  },
];

/**
 * Rutina: qué hacer cada día, cada semana y cada mes. `ref` es lo que se busca al tocar "Cómo se hace"
 * (debe encontrar una respuesta de la lista de preguntas).
 */
const RUTINA = [
  {
    id: 'diaria',
    titulo: 'Todos los días',
    icono: 'sun',
    intro:
      'Lo que hay que hacer en cada jornada, en este orden. Las marcas se borran solas al día siguiente.',
    grupos: [
      {
        titulo: 'Al abrir, antes de atender',
        items: [
          {
            t: 'Prender la computadora, la balanza, la impresora de tickets y el lector, y abrir "Carnicería - Caja".',
          },
          {
            t: 'Si aparece el aviso de que la caja es de otro día, cerrarla antes de seguir.',
            ref: 'aviso la caja que está abierta es de otro día',
            ruta: 'caja',
          },
          {
            t: 'Abrir la caja con el efectivo para dar cambio (fondo inicial).',
            ref: 'abrir la caja al empezar el día',
            ruta: 'caja',
          },
          {
            t: 'Si ayer cambió algún precio, comprobar que la balanza tenga el mismo precio que el sistema.',
            ref: 'cambiar el precio balanza',
            ruta: 'productos',
          },
        ],
      },
      {
        titulo: 'Durante el día',
        items: [
          {
            t: 'Cobrar cada venta: Efectivo (sin factura) o Postnet (factura sola). El ticket sale solo.',
            ref: 'cobrar con postnet',
            ruta: 'caja',
          },
          {
            t: 'Cuando llegue mercadería, anotarla enseguida en Mercadería: proveedor, qué trajo y el precio.',
            ref: 'anotar la mercadería que me trajo un proveedor',
            ruta: 'mercaderia',
          },
          {
            t: 'Anotar los gastos del día cuando se pagan (flete, bolsas, limpieza…).',
            ref: 'anotar un gasto',
            ruta: 'gastos',
          },
          {
            t: 'Si sacás o ponés efectivo en la caja (para el banco, un pago), registrarlo como retiro o ingreso.',
            ref: 'sacar o poner plata en la caja',
            ruta: 'caja',
          },
          {
            t: 'Si te equivocaste en una venta, anularla con el PIN y hacerla de nuevo.',
            ref: 'anular una venta',
            ruta: 'caja',
          },
        ],
      },
      {
        titulo: 'Al cerrar',
        items: [
          {
            t: 'Revisar que no queden ventas en "Pendientes de facturar". Si hay, reintentarlas.',
            ref: 'no se pudo facturar una venta',
            ruta: 'caja',
          },
          {
            t: 'Contar el efectivo y cerrar la caja. Comparar el total de Postnet con el cierre del posnet.',
            ref: 'cerrar la caja al terminar el día',
            ruta: 'caja',
          },
          {
            t: 'Mirar la diferencia del cierre: chica es normal; si es grande, revisar retiros y anulaciones.',
            ref: 'al cerrar la caja hay diferencia',
            ruta: 'caja',
          },
          { t: 'Cerrar la ventana. No hace falta hacer nada más: el sistema se respalda solo.' },
        ],
      },
    ],
  },
  {
    id: 'semanal',
    titulo: 'Una vez por semana',
    icono: 'calendar-days',
    intro:
      'Un rato tranquilo (por ejemplo el lunes o el domingo) para ver cómo viene el negocio y dejar todo en orden.',
    grupos: [
      {
        titulo: 'Revisar los números',
        items: [
          {
            t: 'Mirar el Balance de la semana: ventas, ganancia, horarios y categorías que más venden.',
            ref: 'ver cuánto gané en la semana o en el mes',
            ruta: 'balance',
          },
          {
            t: 'En Mercadería, comprobar que estén cargadas todas las compras de la semana (compará con los remitos).',
            ref: 'saber cuánto gané',
            ruta: 'mercaderia',
          },
          {
            t: 'En Gastos, comprobar que estén cargados los gastos de la semana (sueldos, servicios, etc.).',
            ref: 'anotar un gasto',
            ruta: 'gastos',
          },
        ],
      },
      {
        titulo: 'Precios y productos',
        items: [
          {
            t: 'Si subió la mercadería, actualizar precios (en el sistema y en la balanza iTegra).',
            ref: 'subir todos los precios',
            ruta: 'productos',
          },
          {
            t: 'Cargar los productos nuevos y desactivar los que ya no se venden.',
            ref: 'cargar un producto nuevo',
            ruta: 'productos',
          },
        ],
      },
      {
        titulo: 'Cuidar los datos y la facturación',
        items: [
          {
            t: 'Copiar el último respaldo a un pendrive u otra computadora.',
            ref: 'hacer un respaldo y llevarlo en un pendrive',
            ruta: 'configuracion',
          },
          {
            t: 'Revisar que no haya facturas pendientes y probar la conexión con ARCA (Configuración › Facturación › Probar conexión).',
            ref: 'no se pudo facturar una venta',
            ruta: 'configuracion',
          },
        ],
      },
    ],
  },
  {
    id: 'mensual',
    titulo: 'Una vez por mes',
    icono: 'calendar-check',
    intro: 'Para cerrar el mes y tener todo listo para la contadora.',
    grupos: [
      {
        titulo: 'Cierre del mes',
        items: [
          {
            t: 'Sacar el Balance del mes completo (Rango de fechas, del 1 al último día) y bajarlo en Excel o PDF.',
            ref: 'pasarle el balance al contador',
            ruta: 'balance',
          },
          {
            t: 'Verificar que estén cargados los gastos fijos del mes: alquiler, sueldos, impuestos y servicios.',
            ref: 'anotar un gasto',
            ruta: 'gastos',
          },
          {
            t: 'Ver cuánto se le compró a cada proveedor en el mes.',
            ref: 'ver cuánto le compré a cada proveedor',
            ruta: 'proveedores',
          },
          {
            t: 'Avisarle a la contadora que el mes está cerrado y pasarle el Balance. Ella indica qué más necesita.',
          },
          {
            t: 'Cambiar el código de barras de anulación (con tu PIN) y sacarle una foto al nuevo.',
            ref: 'generar un código de barras nuevo para anular ventas',
            ruta: 'configuracion',
          },
          {
            t: 'Guardar un respaldo del mes en un lugar aparte (pendrive o nube).',
            ref: 'hacer un respaldo y llevarlo en un pendrive',
            ruta: 'configuracion',
          },
        ],
      },
    ],
  },
];

const BUSQUEDAS_RAPIDAS = [
  'cobrar con Postnet',
  'anular una venta',
  'cambiar un precio',
  'cerrar la caja',
  'balanza',
  'imprimir ticket',
  'subir precios',
  'cargar mercadería',
];

// ------------------------------------------------------------------ Búsqueda

const PALABRAS_VACIAS = new Set(
  'a al con como cual cuando de del el en es esta este la las lo los me mi mis para por que se si sin su un una unos unas y o hago hacer puedo puede quiero necesito donde dónde hay'.split(
    ' ',
  ),
);

const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Raíz aproximada de una palabra, para que "cobrar" encuentre "cobro" y "precios" encuentre "precio". */
function raiz(palabra) {
  return palabra.length <= 4 ? palabra : palabra.slice(0, Math.max(4, palabra.length - 2));
}

function terminos(consulta) {
  return normalizar(consulta)
    .split(/[^a-z0-9*]+/)
    .filter((p) => p && !PALABRAS_VACIAS.has(p))
    .map(raiz);
}

const indice = PREGUNTAS.map((p, i) => ({
  p,
  i,
  titulo: normalizar(p.t),
  claves: normalizar(p.claves ?? ''),
  cuerpo: normalizar([...p.pasos, p.nota ?? ''].join(' ')),
}));

const indiceGlosario = GLOSARIO.map(([termino, definicion, claves], i) => ({
  g: [termino, definicion],
  i,
  titulo: normalizar(termino),
  claves: normalizar(claves ?? ''),
  cuerpo: normalizar(definicion),
}));

/** ¿El texto tiene una palabra que empieza con `pal`? (evita que "lect" coincida con "electrónica") */
const empiezaCon = (texto, pal) =>
  new RegExp(`(^|[^a-z0-9])${pal.replace(/[^a-z0-9]/g, '\\$&')}`).test(texto);

function puntuar(entrada, palabras, exigirTodas) {
  let total = 0;
  let aciertos = 0;
  for (const pal of palabras) {
    let s = 0;
    if (empiezaCon(entrada.titulo, pal)) s += 4;
    if (empiezaCon(entrada.claves, pal)) s += 2;
    if (empiezaCon(entrada.cuerpo, pal)) s += 1;
    if (s) aciertos += 1;
    total += s;
  }
  if (exigirTodas ? aciertos < palabras.length : aciertos === 0) return 0;
  return total;
}

/** Devuelve { preguntas, glosario, parcial } ordenados por relevancia. */
function buscar(consulta) {
  const palabras = terminos(consulta);
  if (!palabras.length) return { preguntas: [], glosario: [], parcial: false };
  const ordenar = (lista) => lista.sort((a, b) => b.puntos - a.puntos || a.i - b.i);
  const evaluar = (exigirTodas) => ({
    preguntas: ordenar(
      indice.map((e) => ({ ...e, puntos: puntuar(e, palabras, exigirTodas) })).filter((e) => e.puntos),
    ).map((e) => e.p),
    glosario: ordenar(
      indiceGlosario
        .map((e) => ({ ...e, puntos: puntuar(e, palabras, exigirTodas) }))
        .filter((e) => e.puntos),
    ).map((e) => e.g),
  });
  const exacto = evaluar(true);
  if (exacto.preguntas.length || exacto.glosario.length) return { ...exacto, parcial: false };
  return { ...evaluar(false), parcial: true };
}

// ------------------------------------------------------------------ Vista

const CLAVE_PROGRESO = 'ayuda-primer-dia';

function leerProgreso() {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_PROGRESO) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function guardarProgreso(lista) {
  try {
    localStorage.setItem(CLAVE_PROGRESO, JSON.stringify(lista));
  } catch {
    /* sin almacenamiento */
  }
}

const CLAVE_RUTINA = 'ayuda-rutina';

/** Identifica el período vigente de cada rutina: la marca se borra sola cuando cambia el día, la semana o el mes. */
function periodoRutina(id) {
  const hoy = estado.hoy ?? new Date().toISOString().slice(0, 10);
  if (id === 'mensual') return hoy.slice(0, 7);
  if (id === 'semanal') {
    const f = new Date(`${hoy}T12:00:00Z`);
    f.setUTCDate(f.getUTCDate() - ((f.getUTCDay() + 6) % 7));
    return f.toISOString().slice(0, 10);
  }
  return hoy;
}

function leerRutina() {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_RUTINA) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function guardarRutina(datos) {
  try {
    localStorage.setItem(CLAVE_RUTINA, JSON.stringify(datos));
  } catch {
    /* sin almacenamiento */
  }
}

export async function montar(contenedor, { navegar } = {}) {
  let pestania = 'rutina';
  let rutina = leerRutina();
  let tema = 'todos';
  let consulta = '';
  let progreso = leerProgreso();

  const hechosRutina = (id) => {
    const r = rutina[id];
    return r && r.periodo === periodoRutina(id) && Array.isArray(r.hechos) ? r.hechos : [];
  };

  /** Agrupa los pasos: una línea que empieza con "PARTE " es un subtítulo y reinicia la numeración. */
  function agruparPasos(pasos) {
    const grupos = [{ titulo: null, pasos: [] }];
    for (const paso of pasos) {
      if (paso.startsWith('PARTE ')) grupos.push({ titulo: paso, pasos: [] });
      else grupos.at(-1).pasos.push(paso);
    }
    return grupos.filter((g) => g.titulo || g.pasos.length);
  }

  const tarjetaPregunta = (p, abierta) =>
    html`<details ${abierta ? 'open' : ''}>
      <summary>${p.t}</summary>
      <div class="faq-cuerpo">
        ${agruparPasos(p.pasos).map(
          (g) =>
            html`${g.titulo ? html`<h4 class="faq-parte">${g.titulo}</h4>` : ''}
              <ol>
                ${g.pasos.map((paso) => html`<li>${paso}</li>`)}
              </ol>`,
        )}
        ${
          p.nota
            ? html`<div class="aviso">
                ${icono('info')}
                <div>${p.nota}</div>
              </div>`
            : ''
        }
        ${
          p.img
            ? html`<figure class="faq-captura">
                <img src="img/ayuda/${p.img[0]}" alt="${p.img[1]}" loading="lazy" />
                <figcaption>${p.img[1]} (con datos de ejemplo)</figcaption>
              </figure>`
            : ''
        }
        ${
          p.ruta
            ? html`<button class="btn btn-primario btn-chico" data-ir="${p.ruta}">
                Llevame ahí ${icono('chevron-right')}
              </button>`
            : ''
        }
      </div>
    </details>`;

  const tarjetaGlosario = ([termino, definicion]) =>
    html`<div class="glosario-item">
      <dt>${termino}</dt>
      <dd>${definicion}</dd>
    </div>`;

  function cuerpoResultados() {
    const { preguntas, glosario, parcial } = buscar(consulta);
    const total = preguntas.length + glosario.length;
    if (!total) {
      return html`<div class="ayuda-vacio">
        <div class="vacio-icono">${icono('search')}</div>
        <h2>No encontré nada para "${consulta}"</h2>
        <p class="descripcion">
          Probá con otra palabra, más corta o más simple (por ejemplo "cobrar", "precio"). O mirá los temas:
        </p>
        <div class="ayuda-chips">
          ${BUSQUEDAS_RAPIDAS.map((b) => html`<button class="ayuda-chip" data-buscar="${b}">${b}</button>`)}
        </div>
        <p class="ayuda-contacto">
          ¿Sigue sin aparecer? Preguntale a quien instaló el sistema o revisá el
          <a href="#/ayuda" data-limpiar>listado completo</a>.
        </p>
      </div>`;
    }
    return html`<p class="ayuda-conteo" role="status">
        ${
          parcial
            ? html`No hay coincidencias exactas; estas respuestas se parecen a lo que escribiste.`
            : html`${total} ${total === 1 ? 'resultado' : 'resultados'}`
        }
      </p>
      <div class="faq">${preguntas.map((p, i) => tarjetaPregunta(p, total <= 3 && i === 0))}</div>
      ${
        glosario.length
          ? html`<h2 class="ayuda-subtitulo">${icono('text')} En el glosario</h2>
              <dl class="glosario">${glosario.map(tarjetaGlosario)}</dl>`
          : ''
      }`;
  }

  function cuerpoPreguntas() {
    const visibles = TEMAS.filter((t) => tema === 'todos' || t.id === tema);
    return html`<div class="temas" role="group" aria-label="Temas">
        <button class="ayuda-chip" data-filtro-tema="todos" aria-pressed="${String(tema === 'todos')}">
          Todos
        </button>
        ${TEMAS.map(
          (t) =>
            html`<button
              class="ayuda-chip"
              data-filtro-tema="${t.id}"
              aria-pressed="${String(tema === t.id)}"
            >
              ${icono(t.icono)} ${t.titulo}
            </button>`,
        )}
      </div>
      ${visibles.map((t) => {
        const lista = PREGUNTAS.filter((p) => p.tema === t.id);
        return html`<section class="faq-seccion">
          <h2 class="ayuda-subtitulo">${icono(t.icono)} ${t.titulo}</h2>
          <div class="faq">${lista.map((p) => tarjetaPregunta(p, false))}</div>
        </section>`;
      })}`;
  }

  function cuerpoRutina() {
    return html`<div class="aviso" style="margin-bottom: 16px">
        ${icono('info')}
        <div>
          Esta es la rutina del negocio. Marcá cada tarea cuando la hagas y, si no sabés cómo se hace, tocá
          <strong>"Cómo se hace"</strong>: te muestra los pasos.
        </div>
      </div>
      ${RUTINA.map((sec) => {
        const hechos = hechosRutina(sec.id);
        const total = sec.grupos.reduce((n, g) => n + g.items.length, 0);
        return html`<div class="tarjeta rutina">
          <div class="tarjeta-titulo">
            <h2>${icono(sec.icono)} ${sec.titulo}</h2>
            <span class="insignia ${hechos.length === total ? 'insignia-exito' : ''}"
              >${hechos.length} de ${total}</span
            >
          </div>
          <p class="descripcion">${sec.intro}</p>
          ${sec.grupos.map(
            (g, gi) =>
              html`<h3 class="rutina-grupo">${g.titulo}</h3>
                <ul class="rutina-lista">
                  ${g.items.map((it, ii) => {
                    const clave = `${gi}:${ii}`;
                    const hecho = hechos.includes(clave);
                    return html`<li class="${hecho ? 'hecho' : ''}">
                      <label class="paso-marca">
                        <input
                          type="checkbox"
                          data-rutina="${sec.id}"
                          data-clave="${clave}"
                          ${hecho ? 'checked' : ''}
                        />
                        <span class="oculto-visual">Hecho: ${it.t}</span>
                      </label>
                      <div class="rutina-texto">
                        <span>${it.t}</span>
                        ${
                          it.ref
                            ? html`<span class="rutina-acciones">
                                <button class="btn btn-chico" data-buscar="${it.ref}">Cómo se hace</button>
                                ${it.ruta ? html`<button class="btn btn-fantasma btn-chico" data-ir="${it.ruta}">Ir ${icono('chevron-right')}</button>` : ''}
                              </span>`
                            : ''
                        }
                      </div>
                    </li>`;
                  })}
                </ul>`,
          )}
        </div>`;
      })}`;
  }

  function cuerpoPrimerDia() {
    const hechos = PRIMER_DIA.filter((_, i) => progreso.includes(i)).length;
    return html`<div class="tarjeta" style="margin-top: 0">
        <div class="tarjeta-titulo"><h2>${icono('sparkles')} Tu primer día con el sistema</h2></div>
        <p class="descripcion">
          Seguí estos 5 pasos en orden. Marcá cada uno cuando lo hagas (${hechos} de ${PRIMER_DIA.length}). No
          pasa nada si te equivocás: cualquier venta se puede anular con el PIN del dueño.
        </p>
        <ol class="pasos-guia">
          ${PRIMER_DIA.map(
            (p, i) =>
              html`<li class="${progreso.includes(i) ? 'hecho' : ''}">
                <label class="paso-marca">
                  <input type="checkbox" data-paso="${i}" ${progreso.includes(i) ? 'checked' : ''} />
                  <span class="oculto-visual">Hecho: ${p.titulo}</span>
                </label>
                <div class="paso-texto">
                  <strong>${i + 1}. ${p.titulo}</strong>
                  <p>${p.texto}</p>
                  <button class="btn btn-chico" data-ir="${p.ruta}">
                    ${p.boton} ${icono('chevron-right')}
                  </button>
                </div>
              </li>`,
          )}
        </ol>
      </div>
      <div class="tarjeta">
        <div class="tarjeta-titulo"><h2>${icono('info')} Tres cosas para tener en cuenta</h2></div>
        <ul class="lista-simple">
          <li>
            <strong>El lector de códigos funciona como teclado.</strong> No hace falta hacer clic: el campo de
            arriba de la Caja siempre está listo.
          </li>
          <li>
            <strong>El PIN del dueño</strong> protege las acciones delicadas (anular, cambiar precios,
            configuración). Una vez ingresado vale 5 minutos.
          </li>
          <li>
            <strong>Cuando tengas una duda,</strong> escribila en el buscador de esta pantalla (tecla F1, y
            después "/"). También hay un botón "?" en cada pantalla.
          </li>
        </ul>
      </div>`;
  }

  function cuerpoGlosario() {
    return html`<div class="tarjeta" style="margin-top: 0">
      <div class="tarjeta-titulo"><h2>${icono('text')} Glosario: qué significa cada palabra</h2></div>
      <dl class="glosario">${GLOSARIO.map(tarjetaGlosario)}</dl>
    </div>`;
  }

  function cuerpoAtajos() {
    return html`<div class="tarjeta" style="margin-top: 0">
        <div class="tarjeta-titulo"><h2>${icono('keyboard')} Atajos de teclado</h2></div>
        <p class="descripcion">
          No hace falta aprenderlos: todo se puede hacer con los botones de la pantalla.
        </p>
        <div class="lista-atajos">
          ${ATAJOS.map(([k, t]) => html`<div><span class="kbd">${k}</span> ${t}</div>`)}
        </div>
      </div>
      <div class="aviso" style="margin-top: 16px">
        ${icono('lock')}
        <div>
          El <strong>PIN del dueño</strong> se pide para: configuración, anulaciones, precios, descuentos
          grandes y restauraciones. Una vez ingresado vale 5 minutos.
        </div>
      </div>`;
  }

  function pintarCuerpo() {
    const cuerpo = $('#ayuda-cuerpo', contenedor);
    if (!cuerpo) return;
    $$('[data-pestania]', contenedor).forEach((b) =>
      b.setAttribute('aria-selected', String(!consulta.trim() && b.dataset.pestania === pestania)),
    );
    $('#ayuda-pestanias', contenedor).hidden = Boolean(consulta.trim());
    let contenido;
    if (consulta.trim()) contenido = cuerpoResultados();
    else if (pestania === 'rutina') contenido = cuerpoRutina();
    else if (pestania === 'primer') contenido = cuerpoPrimerDia();
    else if (pestania === 'glosario') contenido = cuerpoGlosario();
    else if (pestania === 'atajos') contenido = cuerpoAtajos();
    else contenido = cuerpoPreguntas();
    pintar(cuerpo, contenido);
    $('#ayuda-limpiar', contenedor).hidden = !consulta;
  }

  pintar(
    contenedor,
    html`<div class="encabezado"><h1>${icono('circle-help')} ¿Cómo hago…?</h1></div>
      <div class="ayuda">
        <div class="tarjeta ayuda-buscar" style="margin-top: 0">
          <label for="ayuda-q" class="ayuda-pregunta">¿Qué querés hacer?</label>
          <div class="ayuda-buscador">
            <div class="buscador">
              ${icono('search')}
              <input
                id="ayuda-q"
                class="entrada entrada-gigante"
                type="search"
                placeholder="Escribí lo que necesitás, por ejemplo: cobrar con tarjeta"
                autocomplete="off"
                spellcheck="false"
                autofocus
              />
            </div>
            <button class="btn" id="ayuda-limpiar" hidden>${icono('x')} Borrar</button>
          </div>
          <div class="ayuda-chips" aria-label="Búsquedas frecuentes">
            <span class="ayuda-chips-etq">Lo más buscado:</span>
            ${BUSQUEDAS_RAPIDAS.map((b) => html`<button class="ayuda-chip" data-buscar="${b}">${b}</button>`)}
          </div>
        </div>
        <div class="pestanias" role="tablist" id="ayuda-pestanias">
          ${[
            ['rutina', 'Rutina diaria y semanal', 'calendar-check'],
            ['preguntas', 'Cómo hago cada cosa', 'list'],
            ['primer', 'Tu primer día', 'sparkles'],
            ['glosario', 'Glosario', 'text'],
            ['atajos', 'Atajos de teclado', 'keyboard'],
          ].map(
            ([id, texto, ic]) =>
              html`<button role="tab" data-pestania="${id}" aria-selected="${String(id === pestania)}">
                ${icono(ic)} ${texto}
              </button>`,
          )}
        </div>
        <div id="ayuda-cuerpo"></div>
      </div>`,
  );

  const entrada = $('#ayuda-q', contenedor);

  function buscarTexto(texto) {
    consulta = texto;
    entrada.value = texto;
    pintarCuerpo();
  }

  entrada.addEventListener('input', () => {
    consulta = entrada.value;
    pintarCuerpo();
  });
  entrada.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && consulta) {
      e.preventDefault();
      e.stopPropagation();
      buscarTexto('');
    }
  });
  $('#ayuda-limpiar', contenedor).addEventListener('click', () => {
    buscarTexto('');
    entrada.focus();
  });

  contenedor.addEventListener('click', (e) => {
    const ir = e.target.closest('[data-ir]');
    if (ir) return navegar?.(ir.dataset.ir);
    const chip = e.target.closest('[data-buscar]');
    if (chip) {
      buscarTexto(chip.dataset.buscar);
      entrada.focus();
      return;
    }
    const t = e.target.closest('[data-filtro-tema]');
    if (t) {
      tema = t.dataset.filtroTema;
      pintarCuerpo();
      return;
    }
    const p = e.target.closest('[data-pestania]');
    if (p) {
      pestania = p.dataset.pestania;
      pintarCuerpo();
      return;
    }
    if (e.target.closest('[data-limpiar]')) {
      e.preventDefault();
      buscarTexto('');
    }
  });

  contenedor.addEventListener('change', (e) => {
    const tarea = e.target.closest('[data-rutina]');
    if (tarea) {
      const id = tarea.dataset.rutina;
      const lista = hechosRutina(id);
      const nueva = tarea.checked
        ? [...new Set([...lista, tarea.dataset.clave])]
        : lista.filter((x) => x !== tarea.dataset.clave);
      rutina = { ...rutina, [id]: { periodo: periodoRutina(id), hechos: nueva } };
      guardarRutina(rutina);
      pintarCuerpo();
      return;
    }
    const marca = e.target.closest('[data-paso]');
    if (!marca) return;
    const n = Number(marca.dataset.paso);
    progreso = marca.checked ? [...new Set([...progreso, n])] : progreso.filter((x) => x !== n);
    guardarProgreso(progreso);
    pintarCuerpo();
  });

  pintarCuerpo();
  entrada.focus();

  return {
    // Con "/" se vuelve al buscador desde cualquier parte de esta pantalla.
    teclas(e) {
      if (hayModalAbierto()) return;
      if (e.key === '/' && !e.target.closest?.('input, textarea, select')) {
        e.preventDefault();
        entrada.focus();
        entrada.select();
      }
    },
  };
}
