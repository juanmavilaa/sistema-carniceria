// Pantalla de Caja: venta rápida con lector de códigos, cobro con pagos mixtos, ventas del día,
// pendientes de facturar, apertura, movimientos y cierre con arqueo.
import { api, get, post, tokenDuenio, ErrorApi } from '../api.js';
import { estado, medioEfectivo, mediosActivos, recargarEstado } from '../estado.js';
import {
  calcularTotales,
  importeItem,
  gramosDesdeImporte,
  porcentajeEfectivo,
} from '/compartido/calculos.js';
import { imprimirCierre, imprimirNotaCredito, imprimirTicket, pdfTicket, htmlTicket } from '../ticket.js';
import {
  $,
  $$,
  abrirModal,
  aviso,
  botonAyuda,
  cantidad,
  confirmar,
  crudo,
  error,
  estadoVacio,
  exito,
  fechaHora,
  formatearPorcentaje,
  hayModalAbierto,
  hora,
  hoyLocal,
  html,
  icono,
  insigniaFiscal,
  kgEditable,
  mostrarError,
  parsearKg,
  parsearPesos,
  parsearPorcentaje,
  pedirDatos,
  pesos,
  pesosEditable,
  pintar,
} from '../ui.js';

const CLAVE_CARRITO = 'carrito-en-curso';

export async function montar(contenedor) {
  let pestania = 'vender';
  let resumen = null;
  let carrito = cargarCarrito();
  let seleccionado = carrito.items.length - 1;
  let ultimaVenta = null;
  let advertencias = [];
  let suspendidasCantidad = 0;
  let ocupado = false;

  // ---------------------------------------------------------------- Carrito

  function cargarCarrito() {
    try {
      const guardado = JSON.parse(localStorage.getItem(CLAVE_CARRITO) ?? 'null');
      if (guardado?.items) return guardado;
    } catch {
      /* sin almacenamiento */
    }
    return { items: [], descuento: null, suspendida_id: null };
  }

  function guardarCarrito() {
    window.__ventaEnCurso = carrito.items.length > 0;
    try {
      localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito));
    } catch {
      /* sin almacenamiento */
    }
  }

  /**
   * El carrito guardado en el navegador puede estar desactualizado (cambiaron precios, se restauró un
   * respaldo, se desactivó un producto): se recalcula con los datos actuales del servidor al abrir la Caja.
   */
  async function revalidarCarrito() {
    if (!carrito.items.length) return;
    try {
      const calc = await post('/ventas/calcular', {
        items: carrito.items.map(({ uid: _u, ...it }) => it),
        descuento: carrito.descuento,
        pagos: [],
      });
      const cambio = calc.items.some(
        (it, i) => it.importe !== carrito.items[i].importe || it.descripcion !== carrito.items[i].descripcion,
      );
      carrito.items = calc.items.map((it, i) => ({
        ...it,
        importe_fijo: carrito.items[i].importe_fijo ?? null,
        uid: carrito.items[i].uid,
      }));
      seleccionado = Math.min(seleccionado, carrito.items.length - 1);
      guardarCarrito();
      if (cambio) aviso('Se actualizaron los precios de la venta en curso.', { tipo: 'aviso' });
    } catch (e) {
      // Algún producto ya no existe o está desactivado: se descarta la venta guardada.
      vaciarCarrito();
      aviso(`Se descartó la venta que estaba en curso: ${e.message}`, { tipo: 'aviso', duracion: 9000 });
    }
  }

  const totales = () => calcularTotales(carrito.items, carrito.descuento);

  function recalcular(item) {
    if (item.origen === 'generico') item.importe = item.precio_unitario;
    else if (!item.importe_fijo) item.importe = importeItem(item.precio_unitario, item.cantidad, item.unidad);
    return item;
  }

  function agregarItem(item, { fusionar = true } = {}) {
    const existente =
      fusionar && item.unidad === 'unidad' && item.producto_id && item.origen !== 'balanza'
        ? carrito.items.findIndex((i) => i.producto_id === item.producto_id && i.unidad === 'unidad')
        : -1;
    if (existente >= 0) {
      carrito.items[existente].cantidad += item.cantidad;
      recalcular(carrito.items[existente]);
      seleccionado = existente;
    } else {
      carrito.items.push({ ...item, uid: crypto.randomUUID?.() ?? String(Math.random()) });
      seleccionado = carrito.items.length - 1;
    }
    guardarCarrito();
    renderCarrito(true);
  }

  function vaciarCarrito() {
    carrito = { items: [], descuento: null, suspendida_id: null };
    seleccionado = -1;
    guardarCarrito();
  }

  // ---------------------------------------------------------------- Sonido de error (útil al escanear)

  function pitido() {
    try {
      const ac = new AudioContext();
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = 330;
      g.gain.value = 0.08;
      o.connect(g).connect(ac.destination);
      o.start();
      o.stop(ac.currentTime + 0.18);
      o.onended = () => ac.close();
    } catch {
      /* sin audio */
    }
  }

  // ---------------------------------------------------------------- Render principal

  async function cargarResumen() {
    const r = await get('/caja');
    resumen = r.caja ? r : null;
    if (Boolean(resumen) !== Boolean(estado.caja)) await recargarEstado();
    try {
      suspendidasCantidad = resumen ? (await get('/ventas-suspendidas')).length : 0;
    } catch {
      suspendidasCantidad = 0;
    }
  }

  function encabezado() {
    const c = resumen?.caja;
    return html`<div class="encabezado">
        <h1>${icono('shopping-cart')} Caja</h1>
        ${
          c
            ? html`<div class="estado-caja">
                <span class="punto-verde" aria-hidden="true"></span>
                <span>Abierta desde las <strong>${hora(c.abierta_en)}</strong></span>
                <span>Ventas: <strong>${resumen.totales.cantidad_ventas}</strong></span>
              </div>`
            : html`<span class="insignia insignia-aviso">Caja cerrada</span>`
        }
        <div class="acciones">
          ${
            c
              ? html`<button class="btn" id="btn-movimiento">
                    ${icono('arrow-left-right')} Ingreso / retiro
                  </button>
                  <button class="btn" id="btn-cerrar-caja">${icono('lock')} Cerrar caja</button>`
              : ''
          }
          ${botonAyuda(
            'Escaneá el código del producto o la etiqueta de la balanza: el producto se agrega solo. Si no tiene código, escribí el nombre y Enter (o F4). Para cobrar apretá F2, elegí el medio de pago y confirmá con Enter. Podés combinar varios medios en una misma venta.',
          )}
        </div>
      </div>
      <div class="pestanias" role="tablist">
        ${[
          ['vender', 'Vender', 'scan-barcode'],
          ['ventas', 'Ventas del día', 'list'],
          ['anuladas', 'Ventas anuladas', 'ban'],
          ['pendientes', 'Pendientes de facturar', 'file-text'],
          ['historial', 'Cajas anteriores', 'history'],
        ].map(
          ([id, texto, ic]) =>
            html`<button
              role="tab"
              aria-selected="${pestania === id ? 'true' : 'false'}"
              data-pestania="${id}"
            >
              ${icono(ic)} ${texto}
            </button>`,
        )}
      </div>`;
  }

  /** Advertencia si la caja abierta quedó de un día anterior (no se cerró). Solo avisa: no bloquea nada. */
  function avisoCajaAnterior() {
    const c = resumen?.caja;
    if (!c || c.abierta_en.slice(0, 10) >= hoyLocal()) return '';
    return html`<div class="aviso aviso-aviso" role="alert" id="aviso-caja-anterior">
      ${icono('triangle-alert')}
      <div>
        <strong>La caja que está abierta es del ${fechaHora(c.abierta_en)}: no se cerró.</strong>
        Si seguís vendiendo, las ventas de hoy se suman a la caja de ese día y el cierre mezcla los dos días.
        Cerrala y abrí una caja nueva para empezar el día.
      </div>
      <button
        class="btn btn-primario btn-chico"
        id="btn-cerrar-caja-anterior"
        style="margin-left: auto; flex: none"
      >
        ${icono('lock')} Cerrar esa caja
      </button>
    </div>`;
  }

  async function render() {
    await cargarResumen();
    contenedor.classList.toggle('sin-scroll', pestania === 'vender' && Boolean(resumen));
    pintar(
      contenedor,
      html`${encabezado()} ${avisoCajaAnterior()}
        <div id="contenido-caja" style="display:flex; flex-direction:column; flex:1; min-height:0"></div>`,
    );
    $('#btn-cerrar-caja-anterior', contenedor)?.addEventListener('click', cerrarCaja);
    $$('[data-pestania]', contenedor).forEach((b) =>
      b.addEventListener('click', () => {
        pestania = b.dataset.pestania;
        render();
      }),
    );
    $('#btn-movimiento', contenedor)?.addEventListener('click', movimientoManual);
    $('#btn-cerrar-caja', contenedor)?.addEventListener('click', cerrarCaja);
    const cuerpo = $('#contenido-caja', contenedor);
    if (pestania === 'vender') {
      if (resumen) renderVender(cuerpo);
      else renderCajaCerrada(cuerpo);
    } else if (pestania === 'ventas') await renderVentas(cuerpo);
    else if (pestania === 'anuladas') await renderAnuladas(cuerpo);
    else if (pestania === 'pendientes') await renderPendientes(cuerpo);
    else await renderHistorial(cuerpo);
  }

  // ---------------------------------------------------------------- Caja cerrada / apertura

  function renderCajaCerrada(cuerpo) {
    pintar(
      cuerpo,
      html`<div class="caja-cerrada">
        <div class="tarjeta">
          <div class="vacio-icono">${icono('lock')}</div>
          <h2>La caja está cerrada</h2>
          <p class="descripcion">Para empezar a vender, contá el efectivo que hay en la caja y abrila.</p>
          <form id="form-abrir" class="formulario" style="margin-top: 16px" novalidate>
            <div class="campo">
              <label for="fondo">Fondo inicial (efectivo en caja)</label>
              <input
                id="fondo"
                class="entrada entrada-gigante"
                inputmode="decimal"
                autocomplete="off"
                placeholder="0"
              />
            </div>
            <button class="btn btn-primario btn-grande" type="submit">
              ${icono('lock-open')} Abrir caja
            </button>
          </form>
        </div>
      </div>`,
    );
    const entrada = $('#fondo', cuerpo);
    entrada.focus();
    $('#form-abrir', cuerpo).addEventListener('submit', async (e) => {
      e.preventDefault();
      const fondo = entrada.value.trim() === '' ? 0 : parsearPesos(entrada.value);
      if (fondo == null || fondo < 0) {
        error('El fondo inicial no es válido.');
        entrada.focus();
        return;
      }
      try {
        await post('/caja/abrir', { fondo_inicial: fondo });
        await recargarEstado();
        exito('Caja abierta. ¡Buenas ventas!');
        render();
      } catch (err) {
        mostrarError(err);
      }
    });
  }

  // ---------------------------------------------------------------- Vender

  function renderVender(cuerpo) {
    pintar(
      cuerpo,
      html`<div class="caja">
        <section class="caja-izq" aria-label="Venta en curso">
          <form class="escaner" id="form-escaner" autocomplete="off">
            ${icono('scan-barcode')}
            <label for="escaner" class="oculto-visual"
              >Código de barras, etiqueta de balanza o nombre del producto</label
            >
            <input
              id="escaner"
              placeholder="Escaneá un código o escribí el nombre del producto…"
              autocomplete="off"
              spellcheck="false"
            />
            <button class="btn btn-primario" type="submit">${icono('plus')} Agregar</button>
          </form>
          <div class="tabla-envoltura carrito" id="carrito"></div>
          <div class="atajos" aria-label="Atajos de teclado">
            ${[
              ['F2', 'Cobrar'],
              ['F3', 'Editar ítem'],
              ['F4', 'Buscar'],
              ['F6', 'Importe manual'],
              ['F7', 'Descuento'],
              ['F8', 'Suspender'],
              ['F9', 'Retomar'],
              ['Supr', 'Quitar ítem'],
              ['↑ ↓', 'Elegir ítem'],
              ['Esc', 'Cancelar'],
            ].map(([k, t]) => html`<span><span class="kbd">${k}</span> ${t}</span>`)}
          </div>
        </section>
        <aside class="caja-der" aria-label="Total y acciones">
          <div class="total-panel" id="panel-total"></div>
          <div class="botonera">
            <button class="btn btn-primario btn-cobrar" id="btn-cobrar">
              ${icono('wallet')} Cobrar <kbd>F2</kbd>
            </button>
            <button class="btn" id="btn-buscar">${icono('search')} Buscar <kbd>F4</kbd></button>
            <button class="btn" id="btn-generico">${icono('calculator')} Importe <kbd>F6</kbd></button>
            <button class="btn" id="btn-descuento">${icono('percent')} Descuento <kbd>F7</kbd></button>
            <button class="btn" id="btn-suspender">${icono('pause')} Suspender <kbd>F8</kbd></button>
            <button class="btn" id="btn-retomar">
              ${icono('play')} Retomar
              ${suspendidasCantidad ? html`<span class="insignia insignia-acento">${suspendidasCantidad}</span>` : ''}<kbd
                >F9</kbd
              >
            </button>
            <button class="btn btn-peligro" id="btn-cancelar">${icono('x')} Cancelar <kbd>Esc</kbd></button>
          </div>
          <div id="panel-avisos"></div>
          <div id="panel-ultima"></div>
        </aside>
      </div>`,
    );
    const escaner = $('#escaner', cuerpo);
    $('#form-escaner', cuerpo).addEventListener('submit', (e) => {
      e.preventDefault();
      procesarEntrada(escaner.value);
      escaner.value = '';
    });
    $('#btn-cobrar', cuerpo).addEventListener('click', cobrar);
    $('#btn-buscar', cuerpo).addEventListener('click', () => buscar(''));
    $('#btn-generico', cuerpo).addEventListener('click', generico);
    $('#btn-descuento', cuerpo).addEventListener('click', descuento);
    $('#btn-suspender', cuerpo).addEventListener('click', suspender);
    $('#btn-retomar', cuerpo).addEventListener('click', retomar);
    $('#btn-cancelar', cuerpo).addEventListener('click', cancelarVenta);
    cuerpo.addEventListener('click', (e) => {
      if (!e.target.closest('input, select, textarea, button, a, [data-fila]')) enfocarEscaner();
    });
    renderCarrito();
    enfocarEscaner();
  }

  function enfocarEscaner() {
    if (hayModalAbierto()) return;
    const e = $('#escaner', contenedor);
    if (e && document.activeElement !== e) e.focus();
  }

  function renderCarrito(nuevo = false) {
    const cont = $('#carrito', contenedor);
    if (!cont) return;
    if (!carrito.items.length) {
      pintar(
        cont,
        estadoVacio({
          icono: 'scan-barcode',
          titulo: 'Venta vacía',
          texto:
            'Escaneá un producto o una etiqueta de la balanza. Si no tiene código, escribí su nombre y apretá Enter.',
        }),
      );
    } else {
      pintar(
        cont,
        html`<table class="tabla">
          <thead>
            <tr>
              <th style="width: 40px">#</th>
              <th>Producto</th>
              <th class="num">Cantidad</th>
              <th class="num">Precio</th>
              <th class="num">Importe</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${carrito.items.map(
              (it, i) =>
                html`<tr
                  data-fila="${i}"
                  class="${i === seleccionado ? 'seleccionado' : ''} ${nuevo && i === seleccionado ? 'nuevo' : ''}"
                  aria-selected="${i === seleccionado ? 'true' : 'false'}"
                >
                  <td>${i + 1}</td>
                  <td>
                    <div class="item-nombre">${it.descripcion}</div>
                    <div class="item-detalle">
                      ${it.origen === 'balanza' ? html`${icono('scale')} Etiqueta de balanza` : it.origen === 'generico' ? 'Importe manual' : (it.codigo_leido ?? '')}
                    </div>
                  </td>
                  <td class="num">${it.origen === 'generico' ? '—' : cantidad(it.cantidad, it.unidad)}</td>
                  <td class="num">
                    ${it.origen === 'generico' ? '—' : html`${pesos(it.precio_unitario)}${it.unidad === 'kg' ? '/kg' : ''}`}
                  </td>
                  <td class="num"><strong>${pesos(it.importe)}</strong></td>
                  <td class="acciones-fila">
                    <button
                      class="btn btn-fantasma btn-icono btn-chico"
                      data-editar="${i}"
                      aria-label="Editar ${it.descripcion}"
                      title="Editar (F3)"
                    >
                      ${icono('pencil')}
                    </button>
                    <button
                      class="btn btn-fantasma btn-icono btn-chico"
                      data-quitar="${i}"
                      aria-label="Quitar ${it.descripcion}"
                      title="Quitar (Supr)"
                    >
                      ${icono('trash-2')}
                    </button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>`,
      );
      $$('[data-fila]', cont).forEach((tr) =>
        tr.addEventListener('click', () => {
          seleccionado = Number(tr.dataset.fila);
          renderCarrito();
          enfocarEscaner();
        }),
      );
      $$('[data-editar]', cont).forEach((b) =>
        b.addEventListener('click', () => editarItem(Number(b.dataset.editar))),
      );
      $$('[data-quitar]', cont).forEach((b) =>
        b.addEventListener('click', () => quitarItem(Number(b.dataset.quitar))),
      );
      $('tr.seleccionado', cont)?.scrollIntoView({ block: 'nearest' });
    }
    renderTotal();
  }

  function renderTotal() {
    const panel = $('#panel-total', contenedor);
    if (!panel) return;
    const t = totales();
    pintar(
      panel,
      html`<div class="total-linea"><span>Productos</span><span>${carrito.items.length}</span></div>
        <div class="total-linea"><span>Subtotal</span><span>${pesos(t.subtotal)}</span></div>
        ${
          t.descuento
            ? html`<div class="total-linea" style="color: var(--exito)">
                <span
                  >Descuento
                  ${carrito.descuento.tipo === 'porcentaje' ? formatearPorcentaje(carrito.descuento.valor) : ''}</span
                ><span>-${pesos(t.descuento)}</span>
              </div>`
            : ''
        }
        <div class="total-grande">
          <span class="etiqueta">TOTAL</span><span class="monto" id="total-venta">${pesos(t.total)}</span>
        </div>`,
    );
    const avisos = $('#panel-avisos', contenedor);
    pintar(
      avisos,
      advertencias.map(
        (a) =>
          html`<div class="aviso aviso-aviso" style="margin: 0 0 8px">
            ${icono('triangle-alert')}
            <div>${a}</div>
          </div>`,
      ),
    );
    const ult = $('#panel-ultima', contenedor);
    if (ultimaVenta) {
      pintar(
        ult,
        html`<div class="tarjeta" style="padding: 12px 14px">
          <div class="tarjeta-titulo" style="margin-bottom: 6px">
            <h3>Última venta N° ${ultimaVenta.venta.id}</h3>
          </div>
          <div class="total-linea"><span>Total</span><strong>${pesos(ultimaVenta.venta.total)}</strong></div>
          ${ultimaVenta.vuelto ? html`<div class="total-linea" style="color: var(--exito); font-size: 1.2rem"><span>Vuelto</span><strong>${pesos(ultimaVenta.vuelto)}</strong></div>` : ''}
          <div style="display:flex; gap: 8px; margin-top: 8px">
            <button class="btn btn-chico" id="btn-reimprimir">${icono('printer')} Ticket</button>
            <button class="btn btn-chico" id="btn-pdf">${icono('file-down')} PDF</button>
          </div>
        </div>`,
      );
      $('#btn-reimprimir', ult).addEventListener('click', () => imprimirTicket(ultimaVenta.venta));
      $('#btn-pdf', ult).addEventListener('click', () => pdfTicket(ultimaVenta.venta).catch(mostrarError));
    } else ult.innerHTML = '';
  }

  // ---------------------------------------------------------------- Entrada del escáner

  async function procesarEntrada(texto) {
    let valor = texto.trim();
    if (!valor) return;
    let multiplicador = 1;
    const m = valor.match(/^(\d{1,3})\s*\*\s*(.+)$/);
    if (m) {
      multiplicador = Number(m[1]);
      valor = m[2].trim();
    }
    if (/^\d{8,}$/.test(valor)) {
      try {
        const r = await get(`/ventas/codigo/${encodeURIComponent(valor)}`);
        advertencias = r.advertencias ?? [];
        if (r.requiere_cantidad) {
          const producto = await get(`/productos/${r.item.producto_id}`);
          const item = await pedirCantidad(producto, { origen: 'escaneo', codigo_leido: valor });
          if (item) agregarItem(item);
        } else {
          const item = { ...r.item };
          if (item.unidad === 'unidad' && multiplicador > 1) {
            item.cantidad *= multiplicador;
            recalcular(item);
          }
          agregarItem(item);
        }
        renderTotal();
      } catch (e) {
        pitido();
        if (e.codigo === 'CODIGO_DESCONOCIDO') {
          aviso(e.message, {
            tipo: 'error',
            acciones: [{ texto: 'Buscar por nombre', accion: () => buscar('') }],
          });
        } else mostrarError(e);
      }
      enfocarEscaner();
      return;
    }
    await buscar(valor, multiplicador);
  }

  // ---------------------------------------------------------------- Búsqueda y cantidad

  async function buscar(textoInicial = '', multiplicador = 1) {
    let resultados = [];
    let indice = 0;
    let temporizador;
    const m = abrirModal({
      titulo: 'Buscar producto',
      iconoTitulo: 'search',
      ancho: 'ancho',
      etiqueta: 'buscar',
      contenido: html`<div class="buscador">
          ${icono('search')}
          <label for="buscar-texto" class="oculto-visual">Nombre, código o PLU</label>
          <input
            id="buscar-texto"
            class="entrada"
            placeholder="Nombre, código o PLU…"
            value="${textoInicial}"
            autocomplete="off"
            autofocus
          />
        </div>
        <ul class="resultados" id="resultados" role="listbox" aria-label="Resultados"></ul>
        <p class="ayuda-campo">Usá ↑ ↓ para elegir y Enter para agregar.</p>`,
    });
    const entrada = $('#buscar-texto', m.dialogo);
    const lista = $('#resultados', m.dialogo);
    const pintarResultados = () => {
      if (!resultados.length) {
        pintar(
          lista,
          html`<li aria-disabled="true" style="cursor: default">
            ${entrada.value.trim() ? 'No se encontraron productos.' : 'Escribí para buscar.'}
          </li>`,
        );
        return;
      }
      pintar(
        lista,
        resultados.map(
          (p, i) =>
            html`<li role="option" data-i="${i}" aria-selected="${i === indice ? 'true' : 'false'}">
              ${icono(p.unidad === 'kg' ? 'scale' : 'package')}
              <div>
                <div class="item-nombre">${p.nombre}</div>
                <div class="item-detalle">
                  ${p.categoria ?? 'Sin categoría'}${p.plu ? ` · PLU ${p.plu}` : ''}
                </div>
              </div>
              <span class="precio">${pesos(p.precio)}${p.unidad === 'kg' ? '/kg' : ''}</span>
            </li>`,
        ),
      );
      $$('li[data-i]', lista).forEach((li) =>
        li.addEventListener('click', () => elegir(Number(li.dataset.i))),
      );
      $('li[aria-selected="true"]', lista)?.scrollIntoView({ block: 'nearest' });
    };
    const consultar = async () => {
      const q = entrada.value.trim();
      resultados = q
        ? await get(`/productos/buscar?q=${encodeURIComponent(q)}&limite=30`).catch(() => [])
        : [];
      indice = 0;
      pintarResultados();
    };
    const elegir = async (i) => {
      const p = resultados[i];
      if (!p) return;
      m.cerrar(p);
    };
    entrada.addEventListener('input', () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(consultar, 120);
    });
    entrada.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        indice = Math.min(indice + 1, resultados.length - 1);
        pintarResultados();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        indice = Math.max(indice - 1, 0);
        pintarResultados();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        elegir(indice);
      }
    });
    await consultar();
    const producto = await m.resultado;
    if (producto) {
      const item = await pedirCantidad(producto, { origen: 'busqueda', cantidadInicial: multiplicador });
      if (item) agregarItem(item);
    }
    enfocarEscaner();
  }

  /** Pide peso (o importe) para productos por kg, o cantidad para productos por unidad. */
  function pedirCantidad(
    producto,
    { origen, codigo_leido = null, cantidadInicial = 1, itemExistente = null } = {},
  ) {
    const esKg = producto.unidad === 'kg';
    let modo = 'peso';
    const valorInicial = itemExistente
      ? esKg
        ? kgEditable(itemExistente.cantidad)
        : String(itemExistente.cantidad)
      : esKg
        ? ''
        : String(cantidadInicial);
    const m = abrirModal({
      titulo: producto.nombre,
      iconoTitulo: esKg ? 'scale' : 'package',
      etiqueta: 'cantidad',
      contenido: html`<div class="total-linea">
          <span>Precio</span><strong>${pesos(producto.precio)}${esKg ? ' por kg' : ' por unidad'}</strong>
        </div>
        ${
          esKg
            ? html`<div class="pestanias" role="tablist" style="margin-bottom: 0">
                <button role="tab" aria-selected="true" data-modo="peso">${icono('scale')} Por peso</button>
                <button role="tab" aria-selected="false" data-modo="importe">
                  ${icono('banknote')} Por importe
                </button>
              </div>`
            : ''
        }
        <form class="formulario" novalidate>
          <div class="campo">
            <label for="cant-valor" id="cant-etiqueta">${esKg ? 'Peso (kg)' : 'Cantidad'}</label>
            <input
              id="cant-valor"
              class="entrada entrada-gigante"
              inputmode="decimal"
              autocomplete="off"
              value="${valorInicial}"
              placeholder="${esKg ? '0,000' : '1'}"
              autofocus
            />
          </div>
          <div class="total-linea" style="font-size: 1.2rem">
            <span id="cant-res-etq">Importe</span><strong id="cant-resultado">—</strong>
          </div>
          <p id="cant-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
          <button type="submit" hidden></button>
        </form>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>
          ${icono('check')} ${itemExistente ? 'Guardar' : 'Agregar'}
        </button>`,
    });
    const d = m.dialogo;
    const entrada = $('#cant-valor', d);
    const calcular = () => {
      const v = entrada.value.trim();
      if (!esKg) {
        const n = Number(v);
        return Number.isInteger(n) && n > 0 ? { cantidad: n, importe: producto.precio * n } : null;
      }
      if (modo === 'peso') {
        const g = parsearKg(v);
        return g && g > 0 ? { cantidad: g, importe: importeItem(producto.precio, g, 'kg') } : null;
      }
      const imp = parsearPesos(v);
      if (!imp || imp <= 0) return null;
      const g = gramosDesdeImporte(imp, producto.precio);
      return g > 0 ? { cantidad: g, importe: importeItem(producto.precio, g, 'kg') } : null;
    };
    const actualizar = () => {
      const r = calcular();
      $('#cant-res-etq', d).textContent = modo === 'importe' ? 'Peso' : 'Importe';
      $('#cant-resultado', d).textContent = r
        ? modo === 'importe'
          ? cantidad(r.cantidad, 'kg')
          : pesos(r.importe)
        : '—';
    };
    $$('[data-modo]', d).forEach((b) =>
      b.addEventListener('click', () => {
        modo = b.dataset.modo;
        $$('[data-modo]', d).forEach((x) => x.setAttribute('aria-selected', String(x === b)));
        $('#cant-etiqueta', d).textContent = modo === 'peso' ? 'Peso (kg)' : 'Importe ($)';
        entrada.placeholder = modo === 'peso' ? '0,000' : '0';
        entrada.value = '';
        entrada.focus();
        actualizar();
      }),
    );
    entrada.addEventListener('input', actualizar);
    const aceptar = (e) => {
      e?.preventDefault();
      const r = calcular();
      if (!r) {
        $('#cant-error', d).textContent = esKg
          ? 'Escribí un peso válido, por ejemplo 1,250.'
          : 'Escribí una cantidad entera mayor a cero.';
        entrada.focus();
        return;
      }
      m.cerrar({
        producto_id: producto.id,
        descripcion: producto.nombre,
        unidad: producto.unidad,
        cantidad: r.cantidad,
        precio_unitario: producto.precio,
        importe: r.importe,
        importe_fijo: null,
        origen: itemExistente?.origen === 'balanza' ? 'balanza' : origen,
        codigo_leido: itemExistente?.codigo_leido ?? codigo_leido,
      });
    };
    $('form', d).addEventListener('submit', aceptar);
    $('[data-aceptar]', d).addEventListener('click', aceptar);
    actualizar();
    return m.resultado;
  }

  // ---------------------------------------------------------------- Edición de ítems

  async function editarItem(i = seleccionado) {
    const it = carrito.items[i];
    if (!it) return;
    if (it.origen === 'generico') {
      const r = await pedirGenerico(it);
      if (r) {
        carrito.items[i] = { ...it, ...r };
        guardarCarrito();
        renderCarrito();
      }
    } else {
      const producto = await get(`/productos/${it.producto_id}`).catch(mostrarError);
      if (!producto) return;
      const nuevo = await pedirCantidad(producto, { origen: it.origen, itemExistente: it });
      if (nuevo) {
        carrito.items[i] = { ...it, ...nuevo };
        guardarCarrito();
        renderCarrito();
      }
    }
    enfocarEscaner();
  }

  function quitarItem(i = seleccionado) {
    if (!carrito.items[i]) return;
    carrito.items.splice(i, 1);
    seleccionado = Math.min(i, carrito.items.length - 1);
    if (!carrito.items.length) carrito.descuento = null;
    guardarCarrito();
    renderCarrito();
    enfocarEscaner();
  }

  function pedirGenerico(existente = null) {
    return pedirDatos({
      titulo: existente ? 'Editar importe manual' : 'Producto con importe manual',
      iconoTitulo: 'calculator',
      descripcion: 'Para algo que no está cargado como producto.',
      campos: [
        {
          nombre: 'importe',
          etiqueta: 'Importe ($)',
          inputmode: 'decimal',
          numero: true,
          valor: existente ? pesosEditable(existente.importe) : '',
        },
        { nombre: 'descripcion', etiqueta: 'Descripción', valor: existente?.descripcion ?? 'Varios' },
      ],
      textoAceptar: existente ? 'Guardar' : 'Agregar',
      validar: (d) => {
        const imp = parsearPesos(d.importe);
        return !imp || imp <= 0 ? 'Escribí un importe mayor a cero.' : null;
      },
    }).then((d) => {
      if (!d) return null;
      const importe = parsearPesos(d.importe);
      return {
        producto_id: null,
        descripcion: d.descripcion.trim() || 'Varios',
        unidad: 'unidad',
        cantidad: 1,
        precio_unitario: importe,
        importe,
        origen: 'generico',
        codigo_leido: null,
      };
    });
  }

  async function generico() {
    const item = await pedirGenerico();
    if (item) agregarItem(item, { fusionar: false });
    enfocarEscaner();
  }

  // ---------------------------------------------------------------- Descuento

  async function descuento() {
    if (!carrito.items.length) return error('Primero agregá productos a la venta.');
    const limites = estado.configuracion.descuentos;
    const sub = totales().subtotal;
    let tipo = carrito.descuento?.tipo ?? 'porcentaje';
    const m = abrirModal({
      titulo: 'Descuento',
      iconoTitulo: 'percent',
      etiqueta: 'descuento',
      contenido: html`<div class="pestanias" role="tablist" style="margin-bottom: 0">
          <button
            role="tab"
            data-tipo="porcentaje"
            aria-selected="${tipo === 'porcentaje' ? 'true' : 'false'}"
          >
            ${icono('percent')} Porcentaje
          </button>
          <button role="tab" data-tipo="monto" aria-selected="${tipo === 'monto' ? 'true' : 'false'}">
            ${icono('banknote')} Monto fijo
          </button>
        </div>
        <form class="formulario" novalidate>
          <div class="campo">
            <label for="desc-valor" id="desc-etq">Porcentaje (%)</label>
            <input
              id="desc-valor"
              class="entrada entrada-gigante"
              inputmode="decimal"
              autocomplete="off"
              autofocus
              value="${carrito.descuento ? (carrito.descuento.tipo === 'porcentaje' ? String(carrito.descuento.valor / 100).replace('.', ',') : pesosEditable(carrito.descuento.valor)) : ''}"
            />
          </div>
          <div class="total-linea"><span>Subtotal</span><span>${pesos(sub)}</span></div>
          <div class="total-linea"><span>Descuento</span><strong id="desc-monto">—</strong></div>
          <div class="total-linea" style="font-size: 1.2rem">
            <span>Total con descuento</span><strong id="desc-total">—</strong>
          </div>
          <p class="ayuda-campo" id="desc-pin">
            Hasta ${formatearPorcentaje(limites.limite_porcentaje)} o ${pesos(limites.limite_monto)} no hace
            falta PIN.
          </p>
          <button type="submit" hidden></button>
        </form>`,
      pie: html`${carrito.descuento ? html`<button class="btn btn-peligro izq" data-quitar-desc>Quitar descuento</button>` : ''}
        <button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('check')} Aplicar</button>`,
    });
    const d = m.dialogo;
    const entrada = $('#desc-valor', d);
    const leer = () => {
      const v = tipo === 'porcentaje' ? parsearPorcentaje(entrada.value) : parsearPesos(entrada.value);
      return v && v > 0 ? { tipo, valor: v } : null;
    };
    const actualizar = () => {
      $('#desc-etq', d).textContent = tipo === 'porcentaje' ? 'Porcentaje (%)' : 'Monto ($)';
      const desc = leer();
      const t = calcularTotales(carrito.items, desc);
      $('#desc-monto', d).textContent = desc ? `-${pesos(t.descuento)}` : '—';
      $('#desc-total', d).textContent = pesos(t.total);
      const requierePin =
        desc &&
        (porcentajeEfectivo(t.subtotal, t.descuento) > limites.limite_porcentaje ||
          t.descuento > limites.limite_monto);
      $('#desc-pin', d).innerHTML = requierePin
        ? '<strong style="color: var(--aviso)">Este descuento supera el límite: al cobrar se pedirá el PIN del dueño.</strong>'
        : `Hasta ${formatearPorcentaje(limites.limite_porcentaje)} o ${pesos(limites.limite_monto)} no hace falta PIN.`;
    };
    $$('[data-tipo]', d).forEach((b) =>
      b.addEventListener('click', () => {
        tipo = b.dataset.tipo;
        $$('[data-tipo]', d).forEach((x) => x.setAttribute('aria-selected', String(x === b)));
        entrada.value = '';
        entrada.focus();
        actualizar();
      }),
    );
    entrada.addEventListener('input', actualizar);
    const aplicar = (e) => {
      e?.preventDefault();
      const desc = leer();
      if (!desc || (desc.tipo === 'porcentaje' && desc.valor > 10000)) {
        entrada.setAttribute('aria-invalid', 'true');
        entrada.focus();
        return;
      }
      m.cerrar(desc);
    };
    $('form', d).addEventListener('submit', aplicar);
    $('[data-aceptar]', d).addEventListener('click', aplicar);
    $('[data-quitar-desc]', d)?.addEventListener('click', () => m.cerrar('quitar'));
    actualizar();
    const r = await m.resultado;
    if (r === 'quitar') carrito.descuento = null;
    else if (r) carrito.descuento = r;
    guardarCarrito();
    renderCarrito();
    enfocarEscaner();
  }

  // ---------------------------------------------------------------- Cobro

  async function cobrar() {
    if (ocupado) return;
    if (!carrito.items.length) {
      error('La venta está vacía: agregá productos antes de cobrar.');
      return enfocarEscaner();
    }
    const total = totales().total;
    if (total <= 0) return error('El total tiene que ser mayor a cero.');
    const medios = mediosActivos();
    const efectivo = medioEfectivo();
    const pagos = [];
    let medioSel = efectivo.id;
    const facturable = estado.configuracion.facturacion.modo !== 'deshabilitado';
    const soyRI = facturable && estado.configuracion.facturacion.condicion_fiscal === 'responsable_inscripto';

    const pagado = () => pagos.reduce((s, p) => s + p.monto, 0);
    const restante = () => Math.max(total - pagado(), 0);

    const m = abrirModal({
      titulo: 'Cobrar',
      iconoTitulo: 'wallet',
      ancho: 'ancho',
      etiqueta: 'cobro',
      contenido: html`<div class="monto-gigante" aria-live="polite">${pesos(total)}</div>
        <div class="medios" role="group" aria-label="Medio de pago">
          ${medios.map(
            (md, i) =>
              html`<button
                type="button"
                class="medio"
                data-medio="${md.id}"
                aria-pressed="${md.id === medioSel ? 'true' : 'false'}"
              >
                ${icono(md.es_efectivo ? 'banknote' : md.codigo === 'qr' ? 'qr-code' : md.codigo === 'transferencia' ? 'arrow-left-right' : 'credit-card')}
                ${md.nombre}<small>Alt+${i + 1}</small>
              </button>`,
          )}
        </div>
        <form class="formulario" id="form-cobro" novalidate>
          <div class="campo">
            <label for="cobro-monto" id="cobro-etq">Monto recibido en efectivo</label>
            <input
              id="cobro-monto"
              class="entrada entrada-gigante"
              inputmode="decimal"
              autocomplete="off"
              autofocus
            />
          </div>
          <button type="submit" hidden></button>
        </form>
        <ul class="lista-pagos" id="cobro-pagos" aria-label="Pagos cargados"></ul>
        <div class="resumen-cobro">
          <div>
            <div class="etq">Total</div>
            <div class="val">${pesos(total)}</div>
          </div>
          <div>
            <div class="etq">Pagado</div>
            <div class="val" id="cobro-pagado">${pesos(0)}</div>
          </div>
          <div id="cobro-caja-falta">
            <div class="etq" id="cobro-falta-etq">Falta</div>
            <div class="val" id="cobro-falta">${pesos(total)}</div>
          </div>
        </div>
        ${
          facturable
            ? html`<details id="rec-detalle">
                <summary>Datos del cliente para la factura (opcional)</summary>
                ${soyRI ? html`<div class="fila-campos" style="margin-top: 10px"><button type="button" class="btn" id="btn-factura-a">${icono('file-text')} Factura A (cliente con CUIT)</button></div>` : ''}
                <div class="fila-campos" style="margin-top: 10px">
                  <div class="campo">
                    <label for="rec-tipo">Documento</label
                    ><select id="rec-tipo" class="entrada">
                      <option value="CF">Consumidor final</option>
                      <option value="DNI">DNI</option>
                      <option value="CUIT">CUIT</option>
                    </select>
                  </div>
                  <div class="campo">
                    <label for="rec-nro">Número</label
                    ><input id="rec-nro" class="entrada" inputmode="numeric" />
                  </div>
                  <div class="campo">
                    <label for="rec-nombre">Nombre</label><input id="rec-nombre" class="entrada" />
                  </div>
                  <div class="campo">
                    <label for="rec-cond">Condición IVA</label
                    ><select id="rec-cond" class="entrada">
                      <option value="consumidor_final">Consumidor final</option>
                      <option value="monotributo">Monotributo</option>
                      <option value="responsable_inscripto">Responsable inscripto</option>
                      <option value="exento">Exento</option>
                    </select>
                  </div>
                </div>
                ${soyRI ? html`<div class="fila-campos" style="margin-top: 10px"><button type="button" class="btn btn-chico" id="rec-buscar">${icono('search')} Buscar cliente guardado por CUIT</button><span class="ayuda-campo" id="rec-ayuda">Si es Responsable Inscripto o Monotributista con CUIT, sale Factura A; si no, Factura B.</span></div>` : ''}
              </details>`
            : ''
        }
        <p id="cobro-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>
        <p class="ayuda-campo">
          Enter: aplica el pago y cobra cuando se completa el total. Pago mixto: escribí cuánto paga en
          Efectivo, apretá Enter y el resto se completa con Postnet (o al revés).
        </p>`,
      pie: html`<button class="btn" data-cerrar>Volver <kbd>Esc</kbd></button>
        <button class="btn" id="cobro-agregar">${icono('plus')} Agregar pago</button>
        <button class="btn btn-primario btn-grande" id="cobro-confirmar">
          ${icono('check')} Cobrar <kbd>Enter</kbd>
        </button>`,
    });
    const d = m.dialogo;
    // Factura A: el cliente se busca por CUIT; si ya se facturó antes, se completan sus datos solos.
    if (soyRI) {
      const detalle = $('#rec-detalle', d);
      const ayudaRec = $('#rec-ayuda', d);
      $('#btn-factura-a', d)?.addEventListener('click', () => {
        detalle.open = true;
        $('#rec-tipo', d).value = 'CUIT';
        if (!['responsable_inscripto', 'monotributo'].includes($('#rec-cond', d).value))
          $('#rec-cond', d).value = 'responsable_inscripto';
        $('#rec-nro', d).focus();
      });
      $('#rec-buscar', d)?.addEventListener('click', async () => {
        const cuitBuscado = $('#rec-nro', d).value.replace(/\D/g, '');
        if (cuitBuscado.length < 4) return (ayudaRec.textContent = 'Escribí el CUIT (o parte) para buscar.');
        try {
          const lista = await get(`/clientes?q=${cuitBuscado}`);
          const c = lista.find((x) => x.cuit === cuitBuscado) ?? (lista.length === 1 ? lista[0] : null);
          if (!c)
            return (ayudaRec.textContent =
              'No está guardado: completá la razón social y la condición; se guarda al facturar.');
          $('#rec-tipo', d).value = 'CUIT';
          $('#rec-nro', d).value = c.cuit;
          $('#rec-nombre', d).value = c.razon_social;
          $('#rec-cond', d).value = c.condicion_iva;
          ayudaRec.textContent = `Cliente: ${c.razon_social}.`;
        } catch (e) {
          mostrarError(e);
        }
      });
    }
    const entrada = $('#cobro-monto', d);
    const medioDe = (id) => medios.find((x) => x.id === id);

    const valorEntrada = () => (entrada.value.trim() === '' ? 0 : parsearPesos(entrada.value));

    function actualizar() {
      $$('[data-medio]', d).forEach((b) =>
        b.setAttribute('aria-pressed', String(Number(b.dataset.medio) === medioSel)),
      );
      $('#cobro-etq', d).textContent = medioDe(medioSel).es_efectivo
        ? 'Monto recibido en efectivo'
        : `Monto con ${medioDe(medioSel).nombre}`;
      pintar(
        $('#cobro-pagos', d),
        pagos.map(
          (p, i) =>
            html`<li>
              ${icono('check')} ${medioDe(p.medio_pago_id).nombre}<span class="monto">${pesos(p.monto)}</span>
              <button
                type="button"
                class="btn btn-fantasma btn-icono btn-chico"
                data-quitar-pago="${i}"
                aria-label="Quitar pago"
              >
                ${icono('x')}
              </button>
            </li>`,
        ),
      );
      $$('[data-quitar-pago]', d).forEach((b) =>
        b.addEventListener('click', () => {
          pagos.splice(Number(b.dataset.quitarPago), 1);
          entrada.value = pesosEditable(restante());
          actualizar();
          entrada.focus();
        }),
      );
      const enCurso = valorEntrada() ?? 0;
      const totalPagado = pagado() + enCurso;
      $('#cobro-pagado', d).textContent = pesos(totalPagado);
      const vuelto = totalPagado - total;
      const caja = $('#cobro-caja-falta', d);
      caja.classList.toggle('vuelto', vuelto >= 0);
      $('#cobro-falta-etq', d).textContent = vuelto >= 0 ? 'Vuelto' : 'Falta';
      $('#cobro-falta', d).textContent = pesos(Math.abs(vuelto));
    }

    function elegirMedio(id) {
      medioSel = id;
      if (!entrada.value.trim() || valorEntrada() === restante()) entrada.value = pesosEditable(restante());
      actualizar();
      entrada.focus();
      entrada.select();
    }

    /** Agrega el monto de la entrada como pago. Devuelve false si hay error. */
    function aplicarEntrada() {
      const v = valorEntrada();
      if (v == null || v < 0) {
        $('#cobro-error', d).textContent = 'El monto no es válido.';
        return false;
      }
      if (v === 0) return true;
      const medio = medioDe(medioSel);
      if (!medio.es_efectivo && v > restante()) {
        $('#cobro-error', d).textContent =
          `Con ${medio.nombre} no se puede cobrar más de lo que falta (${pesos(restante())}).`;
        return false;
      }
      pagos.push({ medio_pago_id: medioSel, monto: v });
      $('#cobro-error', d).textContent = '';
      // Pago mixto: después de un pago parcial se pasa solo al otro medio para cargar lo que falta.
      const otro = medios.find((x) => x.id !== medio.id);
      medioSel = restante() > 0 && otro ? otro.id : efectivo.id;
      entrada.value = restante() ? pesosEditable(restante()) : '';
      actualizar();
      return true;
    }

    async function confirmarCobro() {
      if (!aplicarEntrada()) return;
      if (pagado() < total) {
        entrada.focus();
        entrada.select();
        return;
      }
      const receptor =
        facturable && $('#rec-tipo', d).value !== 'CF'
          ? {
              tipo_doc: $('#rec-tipo', d).value,
              nro_doc: $('#rec-nro', d).value.replace(/\D/g, ''),
              nombre: $('#rec-nombre', d).value || null,
              condicion_iva: $('#rec-cond', d).value,
            }
          : null;
      const boton = $('#cobro-confirmar', d);
      boton.disabled = true;
      ocupado = true;
      try {
        const r = await api('POST', '/ventas', {
          items: carrito.items.map(({ uid: _u, ...it }) => it),
          descuento: carrito.descuento,
          pagos,
          receptor,
          suspendida_id: carrito.suspendida_id ?? null,
        });
        m.cerrar(r);
      } catch (e) {
        if (!e.cancelado) $('#cobro-error', d).textContent = e.message;
        // Se deshace el último pago aplicado para que se pueda corregir.
        pagos.pop();
        entrada.value = pesosEditable(restante());
        actualizar();
        boton.disabled = false;
      } finally {
        ocupado = false;
      }
    }

    $$('[data-medio]', d).forEach((b) =>
      b.addEventListener('click', () => elegirMedio(Number(b.dataset.medio))),
    );
    $('#form-cobro', d).addEventListener('submit', (e) => {
      e.preventDefault();
      confirmarCobro();
    });
    $('#cobro-confirmar', d).addEventListener('click', confirmarCobro);
    $('#cobro-agregar', d).addEventListener('click', () => {
      if (aplicarEntrada()) {
        entrada.focus();
        entrada.select();
      }
    });
    entrada.addEventListener('input', actualizar);
    d.addEventListener('keydown', (e) => {
      if (e.altKey && /^Digit[1-9]$/.test(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        const md = medios[Number(e.code.slice(5)) - 1];
        if (md) elegirMedio(md.id);
      }
    });
    entrada.value = pesosEditable(total);
    actualizar();
    entrada.select();

    const resultado = await m.resultado;
    if (resultado) {
      // El ticket se imprime recién cuando la venta ya pasó por la facturación: se vuelve a leer del servidor
      // para tomar el comprobante autorizado (CAE y QR). Las ventas en efectivo salen como ticket común.
      const venta = await get(`/ventas/${resultado.venta.id}`).catch(() => resultado.venta);
      ultimaVenta = { ...resultado, venta };
      advertencias = resultado.advertencias ?? [];
      vaciarCarrito();
      const factura = venta.comprobantes?.find((c) => c.clase === 'factura' && c.estado === 'autorizado');
      exito(
        `Venta N° ${venta.id} cobrada${factura ? ` y facturada (Factura ${factura.letra} N° ${String(factura.punto_venta).padStart(4, '0')}-${String(factura.numero).padStart(8, '0')})` : ''}${resultado.vuelto ? ` · Vuelto ${pesos(resultado.vuelto)}` : ''}.`,
        {
          acciones: [{ texto: 'Imprimir ticket', accion: () => imprimirTicket(venta) }],
        },
      );
      if (estado.configuracion.ticket.imprimir_automatico) imprimirTicket(venta);
      await render();
    }
    enfocarEscaner();
  }

  // ---------------------------------------------------------------- Suspender / retomar / cancelar

  async function suspender() {
    if (!carrito.items.length) return error('No hay una venta en curso para suspender.');
    const d = await pedirDatos({
      titulo: 'Suspender venta',
      iconoTitulo: 'pause',
      descripcion: 'La venta queda guardada para retomarla después con F9.',
      campos: [{ nombre: 'descripcion', etiqueta: 'Nombre o referencia (opcional)', valor: '' }],
      textoAceptar: 'Suspender',
    });
    if (!d) return enfocarEscaner();
    try {
      await post('/ventas-suspendidas', {
        items: carrito.items.map(({ uid: _u, ...it }) => it),
        descuento: carrito.descuento,
        descripcion: d.descripcion || null,
      });
      vaciarCarrito();
      advertencias = [];
      exito('Venta suspendida. Retomala con F9.');
      await render();
    } catch (e) {
      mostrarError(e);
    }
    enfocarEscaner();
  }

  async function retomar() {
    let lista;
    try {
      lista = await get('/ventas-suspendidas');
    } catch (e) {
      return mostrarError(e);
    }
    if (!lista.length) {
      aviso('No hay ventas suspendidas.');
      return enfocarEscaner();
    }
    const m = abrirModal({
      titulo: 'Ventas suspendidas',
      iconoTitulo: 'play',
      ancho: 'ancho',
      etiqueta: 'suspendidas',
      contenido: html`${
          carrito.items.length
            ? html`<div class="aviso aviso-aviso">
                ${icono('triangle-alert')}
                <div>La venta en curso se va a suspender para retomar la elegida.</div>
              </div>`
            : ''
        }
        <div class="tabla-envoltura">
          <table class="tabla">
            <thead>
              <tr>
                <th>Hora</th>
                <th>Referencia</th>
                <th class="num">Ítems</th>
                <th class="num">Total</th>
                <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              ${lista.map(
                (s, i) =>
                  html`<tr>
                    <td>${hora(s.creada_en)}</td>
                    <td>${s.descripcion ?? '—'}</td>
                    <td class="num">${s.cantidad_items}</td>
                    <td class="num">${pesos(s.total)}</td>
                    <td class="acciones-fila">
                      <button
                        class="btn btn-primario btn-chico"
                        data-retomar="${s.id}"
                        ${i === 0 ? crudo('autofocus') : ''}
                      >
                        ${icono('play')} Retomar
                      </button>
                      <button class="btn btn-peligro btn-chico" data-descartar="${s.id}">
                        ${icono('trash-2')} Descartar
                      </button>
                    </td>
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>`,
      pie: html`<button class="btn" data-cerrar>Cerrar</button>`,
    });
    $$('[data-retomar]', m.dialogo).forEach((b) =>
      b.addEventListener('click', () => m.cerrar({ retomar: Number(b.dataset.retomar) })),
    );
    $$('[data-descartar]', m.dialogo).forEach((b) =>
      b.addEventListener('click', async () => {
        if (
          !(await confirmar('Se descarta la venta suspendida. ¿Seguro?', {
            titulo: 'Descartar venta',
            peligro: true,
            textoSi: 'Descartar',
          }))
        )
          return;
        await api('DELETE', `/ventas-suspendidas/${b.dataset.descartar}`).catch(mostrarError);
        m.cerrar({ recargar: true });
      }),
    );
    const r = await m.resultado;
    if (r?.retomar) {
      try {
        if (carrito.items.length) {
          await post('/ventas-suspendidas', {
            items: carrito.items.map(({ uid: _u, ...it }) => it),
            descuento: carrito.descuento,
            descripcion: 'Suspendida automáticamente',
          });
        }
        const datos = await post(`/ventas-suspendidas/${r.retomar}/retomar`);
        // Se recalculan los ítems con los precios actuales.
        const calc = await post('/ventas/calcular', {
          items: datos.items,
          descuento: datos.descuento ?? null,
          pagos: [],
        });
        carrito = {
          items: calc.items.map((it, i) => ({
            ...it,
            importe_fijo: datos.items[i].importe_fijo ?? null,
            uid: String(Math.random()),
          })),
          descuento: datos.descuento ?? null,
          suspendida_id: null,
        };
        seleccionado = carrito.items.length - 1;
        guardarCarrito();
        exito('Venta retomada.');
      } catch (e) {
        mostrarError(e);
      }
      await render();
    } else if (r?.recargar) await render();
    enfocarEscaner();
  }

  async function cancelarVenta() {
    if (!carrito.items.length) return;
    if (
      await confirmar('Se borran todos los productos de la venta en curso.', {
        titulo: '¿Cancelar la venta?',
        textoSi: 'Sí, cancelar venta',
        textoNo: 'No, seguir',
        peligro: true,
      })
    ) {
      vaciarCarrito();
      advertencias = [];
      renderCarrito();
    }
    enfocarEscaner();
  }

  // ---------------------------------------------------------------- Movimientos y cierre

  async function movimientoManual() {
    const d = await pedirDatos({
      titulo: 'Ingreso o retiro de efectivo',
      iconoTitulo: 'arrow-left-right',
      campos: [
        {
          nombre: 'tipo',
          etiqueta: 'Tipo',
          tipo: 'select',
          valor: 'retiro',
          opciones: [
            { valor: 'retiro', texto: 'Retiro (sale plata de la caja)' },
            { valor: 'ingreso', texto: 'Ingreso (entra plata a la caja)' },
          ],
        },
        { nombre: 'monto', etiqueta: 'Monto ($)', inputmode: 'decimal', numero: true },
        { nombre: 'motivo', etiqueta: 'Motivo', valor: '' },
      ],
      validar: (x) =>
        !parsearPesos(x.monto) || parsearPesos(x.monto) <= 0
          ? 'Escribí un monto mayor a cero.'
          : !x.motivo.trim()
            ? 'Escribí el motivo.'
            : null,
    });
    if (!d) return;
    try {
      await post('/caja/movimientos', {
        tipo: d.tipo,
        monto: parsearPesos(d.monto),
        motivo: d.motivo.trim(),
      });
      exito(d.tipo === 'retiro' ? 'Retiro registrado.' : 'Ingreso registrado.');
      await render();
    } catch (e) {
      mostrarError(e);
    }
  }

  async function cerrarCaja() {
    if (
      carrito.items.length &&
      !(await confirmar('Hay una venta en curso sin cobrar. ¿Cerrar la caja igual?', {
        titulo: 'Venta en curso',
      }))
    )
      return;
    const r = await get('/caja');
    if (!r.caja) return render();
    const m = abrirModal({
      titulo: 'Cerrar caja · Arqueo',
      iconoTitulo: 'lock',
      ancho: 'ancho',
      etiqueta: 'cierre',
      contenido: html`<p class="descripcion">
          Contá lo que hay de cada medio de pago y anotalo. El sistema calcula la diferencia con lo esperado.
        </p>
        <div class="tabla-envoltura">
          <table class="tabla">
            <thead>
              <tr>
                <th>Medio</th>
                <th class="num">Esperado</th>
                <th class="num" style="width: 200px">Contado</th>
                <th class="num">Diferencia</th>
              </tr>
            </thead>
            <tbody>
              ${r.por_medio.map(
                (md, i) =>
                  html`<tr>
                    <td><strong>${md.nombre}</strong></td>
                    <td class="num">${pesos(md.esperado)}</td>
                    <td>
                      <label class="oculto-visual" for="contado-${md.medio_pago_id}"
                        >Contado ${md.nombre}</label
                      >
                      <input
                        id="contado-${md.medio_pago_id}"
                        class="entrada entrada-numero"
                        data-contado="${md.medio_pago_id}"
                        data-esperado="${md.esperado}"
                        inputmode="decimal"
                        value="${md.es_efectivo ? '' : pesosEditable(md.esperado)}"
                        ${i === 0 ? crudo('autofocus') : ''}
                      />
                    </td>
                    <td class="num" data-dif="${md.medio_pago_id}">—</td>
                  </tr>`,
              )}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td class="num">${pesos(r.totales.esperado_total)}</td>
                <td class="num" id="total-contado">—</td>
                <td class="num" id="total-dif">—</td>
              </tr>
              <tr>
                <td>Fondo inicial (con el que se abrió la caja)</td>
                <td class="num">- ${pesos(r.caja.fondo_inicial)}</td>
                <td class="num">- ${pesos(r.caja.fondo_inicial)}</td>
                <td></td>
              </tr>
              <tr>
                <td><strong>Total sin el fondo inicial</strong></td>
                <td class="num">
                  <strong>${pesos(r.totales.esperado_total - r.caja.fondo_inicial)}</strong>
                </td>
                <td class="num"><strong id="total-contado-neto">—</strong></td>
                <td class="num" id="total-dif-neto">—</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div class="campo">
          <label for="obs-cierre">Observaciones</label><textarea id="obs-cierre" class="entrada"></textarea>
        </div>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('lock')} Cerrar caja</button>`,
    });
    const d = m.dialogo;
    const actualizar = () => {
      let tc = 0;
      let td = 0;
      $$('[data-contado]', d).forEach((inp) => {
        const v = inp.value.trim() === '' ? 0 : parsearPesos(inp.value);
        const dif = (v ?? 0) - Number(inp.dataset.esperado);
        tc += v ?? 0;
        td += dif;
        const celda = $(`[data-dif="${inp.dataset.contado}"]`, d);
        celda.textContent = pesos(dif);
        celda.style.color = dif < 0 ? 'var(--peligro)' : dif > 0 ? 'var(--aviso)' : 'var(--exito)';
      });
      $('#total-contado', d).textContent = pesos(tc);
      $('#total-dif', d).textContent = pesos(td);
      // Lo vendido y cobrado en el día: el total menos la plata con la que se abrió la caja (la diferencia no cambia).
      $('#total-contado-neto', d).textContent = pesos(tc - r.caja.fondo_inicial);
      $('#total-dif-neto', d).textContent = pesos(td);
    };
    $$('[data-contado]', d).forEach((i) => i.addEventListener('input', actualizar));
    actualizar();
    $('[data-aceptar]', d).addEventListener('click', async () => {
      const contados = $$('[data-contado]', d).map((inp) => ({
        medio_pago_id: Number(inp.dataset.contado),
        contado: inp.value.trim() === '' ? 0 : parsearPesos(inp.value),
      }));
      if (contados.some((c) => c.contado == null || c.contado < 0))
        return error('Hay montos contados que no son válidos.');
      try {
        const cierre = await post('/caja/cerrar', {
          contados,
          observaciones: $('#obs-cierre', d).value || null,
        });
        m.cerrar(cierre);
      } catch (e) {
        mostrarError(e);
      }
    });
    const cierre = await m.resultado;
    if (!cierre) return;
    vaciarCarrito();
    ultimaVenta = null;
    await recargarEstado();
    await render();
    mostrarCierre(cierre);
  }

  function mostrarCierre(cierre) {
    const dif = cierre.caja.diferencia_total ?? 0;
    const m = abrirModal({
      titulo: `Caja N° ${cierre.caja.id} cerrada`,
      iconoTitulo: 'circle-check',
      ancho: 'ancho',
      contenido: html`<div class="aviso ${dif === 0 ? 'aviso-exito' : 'aviso-aviso'}">
          ${icono(dif === 0 ? 'circle-check' : 'triangle-alert')}
          <div>
            ${dif === 0 ? 'La caja cerró sin diferencias.' : html`Diferencia total: <strong>${pesos(dif)}</strong> (${dif < 0 ? 'falta plata' : 'sobra plata'}).`}
          </div>
        </div>
        ${cierre.respaldo ? html`<p class="descripcion">${icono('database')} Se hizo un respaldo automático: ${cierre.respaldo.archivo}</p>` : ''}
        ${
          cierre.respaldo_error
            ? html`<div class="aviso aviso-peligro">
                ${icono('circle-alert')}
                <div>${cierre.respaldo_error}</div>
              </div>`
            : ''
        }
        ${tablaArqueo(cierre)}`,
      pie: html`<button class="btn" id="imp-cierre">${icono('printer')} Imprimir cierre</button
        ><button class="btn btn-primario" data-cerrar autofocus>Listo</button>`,
    });
    $('#imp-cierre', m.dialogo).addEventListener('click', () => imprimirCierre(cierre));
  }

  function tablaArqueo(r) {
    return html`<div class="grilla grilla-4">
        <div class="kpi">
          <div class="kpi-etiqueta">Ventas</div>
          <div class="kpi-valor">${pesos(r.totales.ventas)}</div>
          <div class="kpi-pie">${r.totales.cantidad_ventas} ventas</div>
        </div>
        <div class="kpi">
          <div class="kpi-etiqueta">Retiros</div>
          <div class="kpi-valor">${pesos(r.totales.retiros)}</div>
        </div>
        <div class="kpi">
          <div class="kpi-etiqueta">Gastos</div>
          <div class="kpi-valor">${pesos(r.totales.gastos)}</div>
        </div>
        <div class="kpi">
          <div class="kpi-etiqueta">Pagos a proveedores</div>
          <div class="kpi-valor">${pesos(r.totales.pagos_proveedores)}</div>
        </div>
      </div>
      ${
        r.arqueo
          ? html`<div class="tabla-envoltura">
              <table class="tabla">
                <thead>
                  <tr>
                    <th>Medio</th>
                    <th class="num">Esperado</th>
                    <th class="num">Contado</th>
                    <th class="num">Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  ${r.arqueo.map(
                    (a) =>
                      html`<tr>
                        <td>${a.nombre}</td>
                        <td class="num">${pesos(a.esperado)}</td>
                        <td class="num">${pesos(a.contado)}</td>
                        <td class="num">${pesos(a.diferencia)}</td>
                      </tr>`,
                  )}
                </tbody>
              </table>
            </div>`
          : ''
      }`;
  }

  // ---------------------------------------------------------------- Ventas del día

  async function renderVentas(cuerpo) {
    const ventas = await get(`/ventas?fecha=${estado.hoy}`);
    if (!ventas.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'list',
          titulo: 'Todavía no hay ventas hoy',
          texto: 'Las ventas que cobres aparecen acá, con su ticket y opciones para anular o facturar.',
        }),
      );
      return;
    }
    pintar(
      cuerpo,
      html`<div class="tabla-envoltura">
        <table class="tabla">
          <thead>
            <tr>
              <th>N°</th>
              <th>Hora</th>
              <th class="num">Ítems</th>
              <th>Medio de pago</th>
              <th class="num">Total</th>
              <th>Estado</th>
              <th>Factura</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${ventas.map(
              (v) =>
                html`<tr class="${v.estado === 'anulada' ? 'inactivo' : ''}">
                  <td>${v.id}</td>
                  <td>${hora(v.fecha)}</td>
                  <td class="num">${v.cantidad_items}</td>
                  <td>${v.medios ?? ''}</td>
                  <td class="num"><strong>${pesos(v.total)}</strong></td>
                  <td>
                    ${v.estado === 'anulada' ? html`<span class="insignia insignia-peligro">Anulada</span>` : html`<span class="insignia insignia-exito">Cobrada</span>`}
                  </td>
                  <td>${insigniaFiscal(v.estado_fiscal)}</td>
                  <td class="acciones-fila">
                    <button class="btn btn-chico" data-ver="${v.id}">${icono('eye')} Ver</button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`,
    );
    $$('[data-ver]', cuerpo).forEach((b) =>
      b.addEventListener('click', () => verVenta(Number(b.dataset.ver))),
    );
  }

  async function verVenta(id) {
    const v = await get(`/ventas/${id}`).catch(mostrarError);
    if (!v) return;
    const puedeFacturar = v.estado === 'completada' && v.estado_fiscal !== 'facturada';
    const facturaAB = v.comprobantes?.find(
      (c) => c.clase === 'factura' && c.estado === 'autorizado' && c.letra !== 'C',
    );
    const notas = (v.comprobantes ?? []).filter(
      (c) => c.clase === 'nota_credito' && c.estado === 'autorizado' && c.letra !== 'C',
    );
    const m = abrirModal({
      titulo: `Venta N° ${v.id}`,
      iconoTitulo: 'receipt',
      ancho: 'ancho',
      contenido: html`<div class="grilla grilla-2" style="align-items: start">
        <div class="vista-previa-ticket">${htmlTicket(v)}</div>
        <div class="formulario">
          <div class="total-linea"><span>Fecha</span><strong>${fechaHora(v.fecha)}</strong></div>
          <div class="total-linea">
            <span>Estado</span
            >${v.estado === 'anulada' ? html`<span class="insignia insignia-peligro">Anulada</span>` : html`<span class="insignia insignia-exito">Cobrada</span>`}
          </div>
          <div class="total-linea"><span>Factura</span>${insigniaFiscal(v.estado_fiscal)}</div>
          ${
            v.cambios_pago?.length
              ? html`<div class="aviso aviso-aviso">
                  ${icono('arrow-left-right')}
                  <div>
                    <strong>Método de pago modificado.</strong>
                    ${v.cambios_pago.map((c) => html`<div>${c.medio_anterior} → ${c.medio_nuevo} (${pesos(c.monto)}) · ${fechaHora(c.fecha)}</div>`)}
                  </div>
                </div>`
              : ''
          }
          ${
            v.fiscal_error
              ? html`<div class="aviso aviso-peligro">
                  ${icono('circle-alert')}
                  <div>${v.fiscal_error}</div>
                </div>`
              : ''
          }
          ${
            v.anulacion_motivo
              ? html`<div class="aviso aviso-aviso">
                  ${icono('ban')}
                  <div>Anulada: ${v.anulacion_motivo}</div>
                </div>`
              : ''
          }
        </div>
      </div>`,
      pie: html`<button class="btn" id="v-imprimir">${icono('printer')} Imprimir</button>
        <button class="btn" id="v-pdf">${icono('file-down')} PDF</button>
        ${puedeFacturar ? html`<button class="btn" id="v-facturar">${icono('file-text')} Facturar</button>` : ''}
        ${facturaAB && estado.configuracion.facturacion.condicion_fiscal === 'responsable_inscripto' ? html`<button class="btn" id="v-nc-parcial">${icono('file-text')} Nota de crédito parcial</button>` : ''}
        ${notas.map((n) => html`<button class="btn" data-nc-imprimir="${n.id}">${icono('printer')} NC ${String(n.punto_venta).padStart(5, '0')}-${String(n.numero).padStart(8, '0')}</button>`)}
        ${v.estado === 'completada' ? html`<button class="btn" id="v-cambiar-pago">${icono('arrow-left-right')} Cambiar método de pago</button>` : ''}
        ${v.estado === 'completada' ? html`<button class="btn btn-peligro" id="v-anular">${icono('ban')} Anular</button>` : ''}
        <button class="btn btn-primario" data-cerrar>Cerrar</button>`,
    });
    const d = m.dialogo;
    $('#v-imprimir', d).addEventListener('click', () => imprimirTicket(v));
    $('#v-pdf', d).addEventListener('click', () => pdfTicket(v).catch(mostrarError));
    $('#v-nc-parcial', d)?.addEventListener('click', async () => {
      m.cerrar();
      await notaCreditoParcial(v);
    });
    $$('[data-nc-imprimir]', d).forEach((b) =>
      b.addEventListener('click', () =>
        imprimirNotaCredito(
          v,
          notas.find((n) => n.id === Number(b.dataset.ncImprimir)),
        ),
      ),
    );
    $('#v-facturar', d)?.addEventListener('click', async () => {
      m.cerrar();
      await facturar(v);
    });
    $('#v-cambiar-pago', d)?.addEventListener('click', async () => {
      m.cerrar();
      await cambiarMetodoPago(v);
    });
    $('#v-anular', d)?.addEventListener('click', async () => {
      m.cerrar();
      await anular(v);
    });
  }

  /** Cambia el método de un pago de la venta (efectivo ↔ postnet). Cualquier usuario, con confirmación. */
  async function cambiarMetodoPago(v) {
    const medios = mediosActivos();
    let pago = v.pagos[0];
    if (v.pagos.length > 1) {
      const eleccion = await pedirDatos({
        titulo: `Venta N° ${v.id}: ¿qué pago cambiás?`,
        iconoTitulo: 'arrow-left-right',
        campos: [
          {
            nombre: 'pago',
            etiqueta: 'Pago',
            tipo: 'select',
            valor: v.pagos[0].id,
            opciones: v.pagos.map((p) => ({ valor: p.id, texto: `${p.medio} · ${pesos(p.monto)}` })),
          },
        ],
        textoAceptar: 'Seguir',
      });
      if (!eleccion) return;
      pago = v.pagos.find((p) => p.id === Number(eleccion.pago));
    }
    const otros = medios.filter((x) => x.id !== pago.medio_pago_id);
    if (!otros.length) return error('No hay otro método de pago disponible.');
    let nuevo = otros[0];
    if (otros.length > 1) {
      const e = await pedirDatos({
        titulo: `Venta N° ${v.id}: nuevo método de pago`,
        iconoTitulo: 'arrow-left-right',
        campos: [
          {
            nombre: 'medio',
            etiqueta: `Pasar ${pago.medio} (${pesos(pago.monto)}) a`,
            tipo: 'select',
            valor: otros[0].id,
            opciones: otros.map((x) => ({ valor: x.id, texto: x.nombre })),
          },
        ],
        textoAceptar: 'Seguir',
      });
      if (!e) return;
      nuevo = otros.find((x) => x.id === Number(e.medio));
    }
    const facturaAviso = nuevo.es_efectivo
      ? ''
      : ' Como pasa a un método que se factura, la venta se va a facturar.';
    const ok = await confirmar(
      `Se cambia ${pesos(pago.monto)} de ${pago.medio} a ${nuevo.nombre} en la venta N° ${v.id}. Los totales de la caja se corrigen solos y el cambio queda registrado.${facturaAviso}`,
      { titulo: 'Cambiar método de pago', textoSi: 'Cambiar' },
    );
    if (!ok) return;
    try {
      const r = await post(`/ventas/${v.id}/cambiar-pago`, {
        medio_pago_id: nuevo.id,
        venta_pago_id: pago.id,
      });
      exito(`Venta N° ${v.id}: ${pago.medio} → ${nuevo.nombre}.`);
      for (const a of r.advertencias ?? []) aviso(a, { tipo: 'aviso' });
      if (!nuevo.es_efectivo && estado.configuracion.ticket.imprimir_automatico) {
        const f = r.venta.comprobantes?.find((c) => c.clase === 'factura' && c.estado === 'autorizado');
        if (f) imprimirTicket(r.venta);
      }
      await render();
    } catch (e) {
      mostrarError(e);
    }
  }

  // Nota de crédito parcial (Responsable Inscripto): se eligen los ítems de la factura que se acreditan.
  async function notaCreditoParcial(v) {
    let datos;
    try {
      datos = await get(`/ventas/${v.id}/acreditables`);
    } catch (e) {
      return mostrarError(e);
    }
    if (!datos.items.some((it) => !it.acreditado))
      return error('Todos los ítems de esta factura ya tienen nota de crédito.');
    const m = abrirModal({
      titulo: `Nota de crédito parcial · venta N° ${v.id}`,
      iconoTitulo: 'file-text',
      contenido: html`<p class="descripcion">
          Marcá los ítems que se devuelven o se corrigen. Se emite una nota de crédito por ellos, asociada a
          la factura. Necesita el PIN del dueño.
        </p>
        <div class="formulario">
          ${datos.items.map(
            (it) =>
              html`<label class="casilla"
                ><input type="checkbox" data-it="${it.idx}" ${it.acreditado ? crudo('disabled') : ''} />
                ${it.descripcion} · ${pesos(it.importe)}
                ${it.acreditado ? html`<span class="insignia">Ya acreditado</span>` : ''}</label
              >`,
          )}
        </div>
        <p id="nc-error" role="alert" style="color: var(--peligro); margin: 0; min-height: 1.4em"></p>`,
      pie: html`<button class="btn" data-cerrar>Cancelar</button
        ><button class="btn btn-primario" data-aceptar>${icono('check')} Emitir nota de crédito</button>`,
    });
    const d = m.dialogo;
    $('[data-aceptar]', d).addEventListener('click', async () => {
      const items = $$('[data-it]', d)
        .filter((c) => c.checked)
        .map((c) => Number(c.dataset.it));
      if (!items.length) return ($('#nc-error', d).textContent = 'Marcá al menos un ítem.');
      try {
        await post(`/ventas/${v.id}/nota-credito`, { items });
        m.cerrar(true);
      } catch (e) {
        $('#nc-error', d).textContent = e.message;
      }
    });
    if (await m.resultado) {
      exito('Nota de crédito emitida.');
      await render();
    }
  }

  async function anular(v) {
    // Si el dueño ya generó un código de barras de anulación, hay que escanearlo (no alcanza el PIN).
    const { codigo_activo: pideCodigo } = await get('/anulacion/estado').catch(() => ({
      codigo_activo: false,
    }));
    const campos = [{ nombre: 'motivo', etiqueta: 'Motivo de la anulación', valor: '' }];
    if (pideCodigo)
      campos.unshift({
        nombre: 'codigo',
        etiqueta: 'Escaneá el código de barras de anulación',
        valor: '',
        ayuda: 'Pasá el lector por el código (o por la foto en el celular). Después escribí el motivo.',
      });
    const d = await pedirDatos({
      titulo: `Anular venta N° ${v.id}`,
      iconoTitulo: 'ban',
      descripcion: pideCodigo
        ? `Se devuelve ${pesos(v.total)} en la caja abierta. Hay que escanear el código de anulación.`
        : `Se devuelve ${pesos(v.total)} en la caja abierta. Necesita el PIN del dueño.`,
      campos,
      textoAceptar: 'Anular venta',
      // El lector termina con Enter: si ya escaneó pero falta el motivo, no se cierra la ventana.
      validar: (x) =>
        pideCodigo && !x.codigo.trim()
          ? 'Escaneá el código de anulación.'
          : !x.motivo.trim()
            ? 'Escribí el motivo.'
            : null,
    });
    if (!d) return;
    try {
      await post(`/ventas/${v.id}/anular`, { motivo: d.motivo.trim(), codigo: d.codigo?.trim() || null });
      exito(`Venta N° ${v.id} anulada.`);
      await render();
    } catch (e) {
      mostrarError(e);
    }
  }

  async function facturar(v) {
    const d = await pedirDatos({
      titulo: `Facturar venta N° ${v.id}`,
      iconoTitulo: 'file-text',
      descripcion: 'Datos del cliente (dejá "Consumidor final" si no se identifica).',
      campos: [
        {
          nombre: 'tipo_doc',
          etiqueta: 'Documento',
          tipo: 'select',
          valor: v.receptor_tipo_doc ?? 'CF',
          opciones: [
            { valor: 'CF', texto: 'Consumidor final' },
            { valor: 'DNI', texto: 'DNI' },
            { valor: 'CUIT', texto: 'CUIT' },
          ],
        },
        { nombre: 'nro_doc', etiqueta: 'Número', inputmode: 'numeric', valor: v.receptor_nro_doc ?? '' },
        { nombre: 'nombre', etiqueta: 'Nombre o razón social', valor: v.receptor_nombre ?? '' },
        {
          nombre: 'condicion_iva',
          etiqueta: 'Condición frente al IVA',
          tipo: 'select',
          valor: v.receptor_condicion_iva ?? 'consumidor_final',
          opciones: [
            { valor: 'consumidor_final', texto: 'Consumidor final' },
            { valor: 'monotributo', texto: 'Monotributo' },
            { valor: 'responsable_inscripto', texto: 'Responsable inscripto' },
            { valor: 'exento', texto: 'Exento' },
          ],
        },
      ],
      textoAceptar: 'Facturar',
    });
    if (!d) return;
    try {
      const receptor =
        d.tipo_doc === 'CF'
          ? { tipo_doc: 'CF' }
          : {
              tipo_doc: d.tipo_doc,
              nro_doc: d.nro_doc.replace(/\D/g, ''),
              nombre: d.nombre || null,
              condicion_iva: d.condicion_iva,
            };
      const r = await post(`/ventas/${v.id}/facturar`, { receptor });
      if (r.ok) {
        exito('Venta facturada.');
        // Se imprime el ticket ya con los datos de la factura.
        if (estado.configuracion.ticket.imprimir_automatico) imprimirTicket(r.venta);
      } else error(r.error);
      await render();
    } catch (e) {
      if (e instanceof ErrorApi && e.codigo === 'FACTURACION_NO_CONFIGURADA')
        aviso(`${e.message} Se configura en Configuración › Facturación.`, { tipo: 'aviso' });
      else mostrarError(e);
    }
  }

  // ---------------------------------------------------------------- Ventas anuladas

  const filtroAnuladas = { modo: 'dia', fecha: hoyLocal(), mes: hoyLocal().slice(0, 7) };

  function rangoAnuladas() {
    if (filtroAnuladas.modo === 'dia') return { desde: filtroAnuladas.fecha, hasta: filtroAnuladas.fecha };
    const [a, m] = filtroAnuladas.mes.split('-').map(Number);
    const ultimo = new Date(a, m, 0).getDate();
    return {
      desde: `${filtroAnuladas.mes}-01`,
      hasta: `${filtroAnuladas.mes}-${String(ultimo).padStart(2, '0')}`,
    };
  }

  async function renderAnuladas(cuerpo) {
    const r = rangoAnuladas();
    const datos = await get(`/ventas-anuladas?desde=${r.desde}&hasta=${r.hasta}`);
    pintar(
      cuerpo,
      html`<div class="barra-herramientas">
          <div class="campo">
            <label for="an-modo">Ver por</label>
            <select id="an-modo" class="entrada">
              <option value="dia" ${filtroAnuladas.modo === 'dia' ? crudo('selected') : ''}>Día</option>
              <option value="mes" ${filtroAnuladas.modo === 'mes' ? crudo('selected') : ''}>Mes</option>
            </select>
          </div>
          <div class="campo">
            ${
              filtroAnuladas.modo === 'dia'
                ? html`<label for="an-fecha">Fecha</label
                    ><input id="an-fecha" type="date" class="entrada" value="${filtroAnuladas.fecha}" />`
                : html`<label for="an-mes">Mes</label
                    ><input id="an-mes" type="month" class="entrada" value="${filtroAnuladas.mes}" />`
            }
          </div>
          <div class="kpi" style="margin-left: auto">
            <div class="kpi-etiqueta">Anuladas en el período</div>
            <div class="kpi-valor">
              ${datos.totales.cantidad}${tokenDuenio() ? html` · ${pesos(datos.totales.total)}` : ''}
            </div>
          </div>
        </div>
        ${
          datos.ventas.length
            ? html`<div class="tabla-envoltura">
                <table class="tabla">
                  <thead>
                    <tr>
                      <th>N°</th>
                      <th>Venta</th>
                      <th>Anulada</th>
                      <th>Ítems</th>
                      <th>Medio de pago</th>
                      <th class="num">Monto</th>
                      <th>Caja</th>
                      <th>Motivo</th>
                      <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${datos.ventas.map(
                      (v) =>
                        html`<tr>
                          <td>${v.id}</td>
                          <td>${fechaHora(v.fecha)}</td>
                          <td>${fechaHora(v.anulada_en)}</td>
                          <td>${v.items ?? ''}</td>
                          <td>${v.medios ?? ''}</td>
                          <td class="num"><strong>${pesos(v.total)}</strong></td>
                          <td>N° ${v.anulada_caja_id ?? v.caja_id}</td>
                          <td>${v.anulacion_motivo ?? ''}</td>
                          <td class="acciones-fila">
                            <button class="btn btn-chico" data-ver="${v.id}">${icono('eye')} Ver</button>
                          </td>
                        </tr>`,
                    )}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colspan="5">Total anulado (${datos.totales.cantidad})</td>
                      <td class="num">${tokenDuenio() ? pesos(datos.totales.total) : ''}</td>
                      <td colspan="3"></td>
                    </tr>
                  </tfoot>
                </table>
              </div>`
            : estadoVacio({
                icono: 'ban',
                titulo: 'No hay ventas anuladas en este período',
                texto: 'Las ventas que se anulan quedan guardadas acá con todos sus datos.',
              })
        }
        <h3 class="ayuda-subtitulo" style="margin-top: 24px">
          ${icono('triangle-alert')} Intentos fallidos de anulación
        </h3>
        ${
          datos.intentos_fallidos.length
            ? html`<div class="tabla-envoltura">
                <table class="tabla">
                  <thead>
                    <tr>
                      <th>Fecha y hora</th>
                      <th>Venta</th>
                      <th>Terminal</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${datos.intentos_fallidos.map(
                      (i) =>
                        html`<tr>
                          <td>${fechaHora(i.fecha)}</td>
                          <td>N° ${i.venta_id ?? '—'}</td>
                          <td>
                            ${i.detalle?.terminal ?? '—'}${i.detalle?.vacio ? ' (sin código)' : ' (código inválido)'}
                          </td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
            : html`<p class="descripcion">No hubo intentos fallidos en este período.</p>`
        }`,
    );
    $('#an-modo', cuerpo).addEventListener('change', (e) => {
      filtroAnuladas.modo = e.target.value;
      render();
    });
    $('#an-fecha', cuerpo)?.addEventListener('change', (e) => {
      if (e.target.value) filtroAnuladas.fecha = e.target.value;
      render();
    });
    $('#an-mes', cuerpo)?.addEventListener('change', (e) => {
      if (e.target.value) filtroAnuladas.mes = e.target.value;
      render();
    });
    $$('[data-ver]', cuerpo).forEach((b) =>
      b.addEventListener('click', () => verVenta(Number(b.dataset.ver))),
    );
  }

  // ---------------------------------------------------------------- Pendientes de facturar

  async function renderPendientes(cuerpo) {
    const [est, lista] = await Promise.all([get('/facturacion/estado'), get('/facturacion/pendientes')]);
    pintar(
      cuerpo,
      html`${
        !est.disponible
          ? html`<div class="aviso aviso-aviso">
              ${icono('triangle-alert')}
              <div>
                <strong>Facturación electrónica: pendiente de configuración.</strong> ${est.mensaje} Mientras
                tanto las ventas quedan como "No facturadas".
              </div>
            </div>`
          : est.modo === 'simulado'
            ? html`<div class="aviso aviso-aviso">
                ${icono('triangle-alert')}
                <div>
                  <strong>Modo de prueba (simulado):</strong> los comprobantes NO tienen validez fiscal.
                </div>
              </div>`
            : ''
      }
      ${
        lista.length
          ? html`<div class="barra-herramientas">
                <button class="btn btn-primario" id="reintentar">
                  ${icono('refresh-cw')} Reintentar todas (${lista.length})
                </button>
              </div>
              <div class="tabla-envoltura">
                <table class="tabla">
                  <thead>
                    <tr>
                      <th>N°</th>
                      <th>Fecha</th>
                      <th class="num">Total</th>
                      <th>Estado</th>
                      <th>Detalle</th>
                      <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${lista.map(
                      (v) =>
                        html`<tr>
                          <td>${v.id}</td>
                          <td>${fechaHora(v.fecha)}</td>
                          <td class="num">${pesos(v.total)}</td>
                          <td>${insigniaFiscal(v.estado_fiscal)}</td>
                          <td>${v.fiscal_error ?? ''}</td>
                          <td class="acciones-fila">
                            <button class="btn btn-chico" data-reintentar="${v.id}">
                              ${icono('refresh-cw')} Reintentar
                            </button>
                          </td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
          : estadoVacio({
              icono: 'circle-check',
              titulo: 'No hay ventas pendientes de facturar',
              texto:
                'Si una factura no se puede emitir (por ejemplo, sin internet), la venta aparece acá para reintentar.',
            })
      }`,
    );
    $('#reintentar', cuerpo)?.addEventListener('click', async () => {
      try {
        const r = await post('/facturacion/reintentar');
        (r.con_error ? error : exito)(`Facturadas: ${r.facturadas}. Con error: ${r.con_error}.`);
        await render();
      } catch (e) {
        mostrarError(e);
      }
    });
    $$('[data-reintentar]', cuerpo).forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          const r = await post(`/ventas/${b.dataset.reintentar}/facturar`, {});
          (r.ok ? exito : error)(r.ok ? 'Venta facturada.' : r.error);
          // Al lograr la factura se imprime el ticket con sus datos.
          if (r.ok && estado.configuracion.ticket.imprimir_automatico) imprimirTicket(r.venta);
          await render();
        } catch (e) {
          mostrarError(e);
        }
      }),
    );
  }

  // ---------------------------------------------------------------- Cajas anteriores

  async function renderHistorial(cuerpo) {
    // Cajas anteriores: protegido con el PIN del dueño (el de Configuración). Si se cancela, queda el candado.
    let lista;
    try {
      lista = await get('/caja/historial');
    } catch (e) {
      if (!e.cancelado && e.codigo !== 'PIN_REQUERIDO') throw e;
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'lock',
          titulo: 'Cajas anteriores protegidas',
          texto: 'Para ver las cajas de otros días hace falta el PIN del dueño (el mismo de Configuración).',
          accion: 'Ingresar PIN',
        }),
      );
      $('[data-accion-vacio]', cuerpo).addEventListener('click', () => renderHistorial(cuerpo));
      return;
    }
    if (!lista.length) {
      pintar(
        cuerpo,
        estadoVacio({
          icono: 'history',
          titulo: 'Todavía no hay cajas',
          texto: 'Cuando abras y cierres la caja, el historial aparece acá.',
        }),
      );
      return;
    }
    pintar(
      cuerpo,
      html`<div class="tabla-envoltura">
        <table class="tabla">
          <thead>
            <tr>
              <th>N°</th>
              <th>Apertura</th>
              <th>Cierre</th>
              <th class="num">Ventas</th>
              <th class="num">Total vendido</th>
              <th class="num">Diferencia</th>
              <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            ${lista.map(
              (c) =>
                html`<tr>
                  <td>${c.id}</td>
                  <td>${fechaHora(c.abierta_en)}</td>
                  <td>
                    ${c.cerrada_en ? fechaHora(c.cerrada_en) : html`<span class="insignia insignia-exito">Abierta</span>`}
                  </td>
                  <td class="num">${c.cantidad_ventas}</td>
                  <td class="num">${pesos(c.total_ventas)}</td>
                  <td class="num">
                    ${c.diferencia_total == null ? '—' : html`<span class="insignia ${c.diferencia_total === 0 ? 'insignia-exito' : 'insignia-aviso'}">${pesos(c.diferencia_total)}</span>`}
                  </td>
                  <td class="acciones-fila">
                    <button class="btn btn-chico" data-caja="${c.id}">${icono('eye')} Detalle</button>
                  </td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`,
    );
    $$('[data-caja]', cuerpo).forEach((b) =>
      b.addEventListener('click', async () => {
        const r = await get(`/caja/${b.dataset.caja}`).catch(mostrarError);
        if (!r) return;
        const m = abrirModal({
          titulo: `Caja N° ${r.caja.id}`,
          iconoTitulo: 'history',
          ancho: 'muy-ancho',
          contenido: html`${tablaArqueo(r)}
            <h3>Movimientos</h3>
            <div class="tabla-envoltura" style="max-height: 300px">
              <table class="tabla">
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Tipo</th>
                    <th>Medio</th>
                    <th>Detalle</th>
                    <th class="num">Monto</th>
                  </tr>
                </thead>
                <tbody>
                  ${r.movimientos.map(
                    (mv) =>
                      html`<tr>
                        <td>${fechaHora(mv.fecha)}</td>
                        <td>${mv.tipo.replace('_', ' ')}</td>
                        <td>${mv.medio}</td>
                        <td>${mv.descripcion ?? ''}</td>
                        <td class="num">${pesos(mv.monto)}</td>
                      </tr>`,
                  )}
                </tbody>
              </table>
            </div>
            ${r.caja.observaciones ? html`<p><strong>Observaciones:</strong> ${r.caja.observaciones}</p>` : ''}`,
          pie: html`${r.caja.estado === 'cerrada' ? html`<button class="btn" id="imp-cierre">${icono('printer')} Imprimir cierre</button>` : ''}<button
              class="btn btn-primario"
              data-cerrar
            >
              Cerrar
            </button>`,
        });
        $('#imp-cierre', m.dialogo)?.addEventListener('click', () => imprimirCierre(r));
      }),
    );
  }

  // ---------------------------------------------------------------- Teclado

  function teclas(e) {
    if (hayModalAbierto() || pestania !== 'vender' || !resumen) return;
    const escaner = $('#escaner', contenedor);
    const escanerVacio = !escaner?.value;
    const textoEscaner = escaner?.value ?? '';
    const acciones = {
      F2: cobrar,
      F3: () => editarItem(),
      F4: () => buscar(textoEscaner),
      F6: generico,
      F7: descuento,
      F8: suspender,
      F9: retomar,
    };
    if (acciones[e.key]) {
      e.preventDefault();
      if (e.key === 'F4' && escaner) escaner.value = '';
      acciones[e.key]();
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (ultimaVenta) imprimirTicket(ultimaVenta.venta);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!escanerVacio) escaner.value = '';
      else cancelarVenta();
      return;
    }
    if (escanerVacio && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && carrito.items.length) {
      e.preventDefault();
      seleccionado = Math.max(
        0,
        Math.min(carrito.items.length - 1, seleccionado + (e.key === 'ArrowDown' ? 1 : -1)),
      );
      renderCarrito();
      return;
    }
    if (escanerVacio && e.key === 'Delete' && carrito.items.length) {
      e.preventDefault();
      quitarItem();
      return;
    }
    // Cualquier tecla imprimible fuera de un campo vuelve al escáner (el lector funciona como teclado).
    const enCampo = e.target.closest?.('input, textarea, select');
    if (!enCampo && e.key.length === 1 && !e.ctrlKey && !e.altKey && escaner) escaner.focus();
  }

  const reenfocar = () =>
    setTimeout(() => {
      if (
        pestania === 'vender' &&
        !hayModalAbierto() &&
        (document.activeElement === document.body || document.activeElement === null)
      )
        enfocarEscaner();
    }, 50);
  document.addEventListener('focusout', reenfocar);

  await revalidarCarrito();
  await render();
  return {
    teclas,
    desmontar() {
      document.removeEventListener('focusout', reenfocar);
    },
  };
}
