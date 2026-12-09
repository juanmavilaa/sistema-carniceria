// Configuración (protegida con el PIN del dueño): comercio, ticket, apariencia, medios de pago, categorías,
// operación, balanza, facturación, respaldos y seguridad.
import { api, del, exigirDuenio, get, post, put, salirModoDuenio, tokenDuenio } from '../api.js';
import { estado, recargarEstado } from '../estado.js';
import { htmlTicket } from '../ticket.js';
import { code128Svg } from '../code128.js';
import {
  $,
  $$,
  botonAyuda,
  confirmar,
  crudo,
  descargarBlob,
  error,
  exito,
  fechaHora,
  html,
  icono,
  leerArchivo,
  mostrarError,
  parsearPesos,
  parsearPorcentaje,
  pedirDatos,
  pesos,
  pesosEditable,
  pintar,
} from '../ui.js';

const SECCIONES = [
  ['comercio', 'Comercio', 'store'],
  ['ticket', 'Ticket', 'printer'],
  ['apariencia', 'Apariencia', 'palette'],
  ['medios', 'Medios de pago', 'credit-card'],
  ['categorias', 'Categorías', 'tags'],
  ['operacion', 'Precios y descuentos', 'percent'],
  ['balanza', 'Balanza', 'scale'],
  ['facturacion', 'Facturación', 'file-text'],
  ['respaldos', 'Respaldos', 'database'],
  ['anulacion', 'Código de anulación', 'scan-barcode'],
  ['seguridad', 'Seguridad', 'shield'],
];

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export async function montar(contenedor) {
  let seccion = 'comercio';
  const conf = () => estado.configuracion;

  async function guardar(cambios, mensaje = 'Configuración guardada.') {
    try {
      await put('/configuracion', cambios);
      await recargarEstado();
      exito(mensaje);
      return true;
    } catch (e) {
      mostrarError(e);
      return false;
    }
  }

  function renderBloqueado() {
    pintar(
      contenedor,
      html`<div class="encabezado"><h1>${icono('settings')} Configuración</h1></div>
        <div class="caja-cerrada">
          <div class="tarjeta">
            <div class="vacio-icono">${icono('lock')}</div>
            <h2>Configuración protegida</h2>
            <p class="descripcion">Para cambiar la configuración hace falta el PIN del dueño.</p>
            <button class="btn btn-primario btn-grande" id="desbloquear">
              ${icono('lock-open')} Desbloquear
            </button>
          </div>
        </div>`,
    );
    $('#desbloquear', contenedor).addEventListener('click', async () => {
      if (await exigirDuenio('Ingresá el PIN del dueño para abrir la configuración.')) render();
    });
  }

  async function render() {
    if (!tokenDuenio()) return renderBloqueado();
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('settings')} Configuración</h1>
          <div class="acciones">
            ${botonAyuda('Todo lo que se cambia acá afecta al sistema completo. Los cambios se guardan con el botón de cada sección.')}
          </div>
        </div>
        <div class="config">
          <nav class="config-nav" aria-label="Secciones de configuración">
            ${SECCIONES.map(([id, t, ic]) => html`<button data-sec="${id}" aria-current="${seccion === id ? 'true' : 'false'}">${icono(ic)} ${t}</button>`)}
          </nav>
          <section id="sec" aria-live="polite"></section>
        </div>`,
    );
    $$('[data-sec]', contenedor).forEach((b) =>
      b.addEventListener('click', () => {
        seccion = b.dataset.sec;
        render();
      }),
    );
    const sec = $('#sec', contenedor);
    try {
      await RENDER[seccion](sec);
    } catch (e) {
      mostrarError(e);
    }
  }

  const tarjeta = (titulo, contenido, pie = '') =>
    html`<div class="tarjeta">
      <div class="tarjeta-titulo"><h2>${titulo}</h2></div>
      ${contenido}${pie ? html`<div style="margin-top: 16px; display:flex; gap: 10px">${pie}</div>` : ''}
    </div>`;

  const RENDER = {
    // ---------------------------------------------------------------- Comercio
    comercio(sec) {
      const c = conf().comercio;
      let logo = c.logo;
      pintar(
        sec,
        tarjeta(
          'Datos del comercio',
          html`<div class="formulario">
            <div class="campo">
              <label for="c-nombre">Nombre</label><input id="c-nombre" class="entrada" value="${c.nombre}" />
            </div>
            <div class="fila-campos">
              <div class="campo">
                <label for="c-dir">Dirección</label
                ><input id="c-dir" class="entrada" value="${c.direccion}" />
              </div>
              <div class="campo">
                <label for="c-tel">Teléfono</label><input id="c-tel" class="entrada" value="${c.telefono}" />
              </div>
              <div class="campo">
                <label for="c-cuit">CUIT</label><input id="c-cuit" class="entrada" value="${c.cuit}" />
              </div>
            </div>
            <div class="campo">
              <label for="c-logo">Logo</label>
              <div style="display:flex; gap: 12px; align-items:center">
                <div class="marca-logo" id="c-logo-vista" style="width: 64px; height: 64px">
                  ${logo ? html`<img src="${logo}" alt="Logo actual" />` : icono('image')}
                </div>
                <input
                  id="c-logo"
                  type="file"
                  class="entrada"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                />
                <button class="btn" id="c-quitar-logo" ${logo ? '' : crudo('disabled')}>Quitar</button>
              </div>
            </div>
          </div>`,
          html`<button class="btn btn-primario" id="c-guardar">${icono('save')} Guardar</button>`,
        ),
      );
      $('#c-logo', sec).addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        if (f.size > 300 * 1024) return error('El logo pesa más de 300 KB.');
        logo = await leerArchivo(f, 'dataurl');
        pintar($('#c-logo-vista', sec), html`<img src="${logo}" alt="Logo nuevo" />`);
      });
      $('#c-quitar-logo', sec).addEventListener('click', () => {
        logo = null;
        pintar($('#c-logo-vista', sec), icono('image'));
      });
      $('#c-guardar', sec).addEventListener('click', () =>
        guardar({
          comercio: {
            nombre: $('#c-nombre', sec).value,
            direccion: $('#c-dir', sec).value,
            telefono: $('#c-tel', sec).value,
            cuit: $('#c-cuit', sec).value,
            logo,
          },
        }),
      );
    },

    // ---------------------------------------------------------------- Ticket
    ticket(sec) {
      const t = conf().ticket;
      const ejemplo = {
        id: 123,
        fecha: `${estado.hoy} 10:30:00`,
        estado: 'completada',
        subtotal: 2350000,
        descuento_monto: 0,
        total: 2350000,
        items: [
          {
            descripcion: 'Asado de tira',
            producto_id: 1,
            unidad: 'kg',
            cantidad: 1500,
            precio_unitario: 1390000,
            importe: 2085000,
          },
          {
            descripcion: 'Carbón 4 kg',
            producto_id: 2,
            unidad: 'unidad',
            cantidad: 1,
            precio_unitario: 265000,
            importe: 265000,
          },
        ],
        pagos: [{ medio: 'Efectivo', es_efectivo: 1, monto: 2350000, recibido: 2500000, vuelto: 150000 }],
        comprobantes: [],
      };
      pintar(
        sec,
        tarjeta(
          'Ticket',
          html`<div class="grilla grilla-2" style="align-items: start">
            <div class="formulario">
              <div class="campo">
                <label for="t-ancho">Ancho del papel</label
                ><select id="t-ancho" class="entrada">
                  <option value="80" ${t.ancho === 80 ? crudo('selected') : ''}>80 mm</option>
                  <option value="58" ${t.ancho === 58 ? crudo('selected') : ''}>58 mm</option>
                </select>
              </div>
              <div class="campo">
                <label for="t-enc">Texto de encabezado</label
                ><textarea id="t-enc" class="entrada">${t.encabezado}</textarea>
              </div>
              <div class="campo">
                <label for="t-pie">Texto al pie</label
                ><textarea id="t-pie" class="entrada">${t.pie}</textarea>
              </div>
              <label class="casilla"
                ><input type="checkbox" id="t-logo" ${t.mostrar_logo ? crudo('checked') : ''} /> Mostrar el
                logo</label
              >
              <label class="casilla"
                ><input type="checkbox" id="t-auto" ${t.imprimir_automatico ? crudo('checked') : ''} />
                Imprimir el ticket automáticamente al cobrar</label
              >
            </div>
            <div>
              <p class="ayuda-campo">Vista previa</p>
              <div class="vista-previa-ticket" id="t-vista">${htmlTicket(ejemplo)}</div>
            </div>
          </div>`,
          html`<button class="btn btn-primario" id="t-guardar">${icono('save')} Guardar</button>`,
        ),
      );
      $('#t-guardar', sec).addEventListener('click', async () => {
        await guardar({
          ticket: {
            ancho: Number($('#t-ancho', sec).value),
            encabezado: $('#t-enc', sec).value,
            pie: $('#t-pie', sec).value,
            mostrar_logo: $('#t-logo', sec).checked,
            imprimir_automatico: $('#t-auto', sec).checked,
          },
        });
        render();
      });
    },

    // ---------------------------------------------------------------- Apariencia
    apariencia(sec) {
      const a = conf().apariencia;
      pintar(
        sec,
        tarjeta(
          'Apariencia',
          html`<div class="fila-campos">
              <div class="campo">
                <label for="a-color">Color de acento</label
                ><input id="a-color" type="color" class="muestra-color" value="${a.color_acento}" />
              </div>
              <div class="campo">
                <label for="a-tema">Tema</label
                ><select id="a-tema" class="entrada">
                  <option value="sistema" ${a.tema === 'sistema' ? crudo('selected') : ''}>
                    Según Windows
                  </option>
                  <option value="claro" ${a.tema === 'claro' ? crudo('selected') : ''}>Claro</option>
                  <option value="oscuro" ${a.tema === 'oscuro' ? crudo('selected') : ''}>Oscuro</option>
                </select>
              </div>
            </div>
            <div class="chips" style="margin-top: 12px">
              ${['#b4232a', '#9a3412', '#15803d', '#1d4ed8', '#7c3aed', '#0f766e', '#334155'].map(
                (c) =>
                  html`<button class="btn btn-chico" data-color="${c}" aria-label="Usar color ${c}">
                    <span
                      style="display:inline-block; width: 18px; height: 18px; border-radius: 6px; background: ${c}"
                    ></span>
                  </button>`,
              )}
            </div>`,
          html`<button class="btn btn-primario" id="a-guardar">${icono('save')} Guardar</button>`,
        ),
      );
      $$('[data-color]', sec).forEach((b) =>
        b.addEventListener('click', () => ($('#a-color', sec).value = b.dataset.color)),
      );
      $('#a-guardar', sec).addEventListener('click', async () => {
        try {
          localStorage.removeItem('tema');
        } catch {
          /* sin almacenamiento */
        }
        await guardar({
          apariencia: { color_acento: $('#a-color', sec).value, tema: $('#a-tema', sec).value },
        });
        render();
      });
    },

    // ---------------------------------------------------------------- Medios de pago
    medios(sec) {
      pintar(
        sec,
        tarjeta(
          'Medios de pago',
          html`<p class="descripcion">
              Se cobra de dos maneras: <strong>Efectivo</strong> (no se factura) y <strong>Postnet</strong>
              (tarjeta, QR y transferencia: se factura siempre). Los medios anteriores quedan guardados en el
              historial.
            </p>
            <div class="tabla-envoltura">
              <table class="tabla">
                <thead>
                  <tr>
                    <th>Medio</th>
                    <th>Estado</th>
                    <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  ${estado.medios
                    .filter((m) => m.activo)
                    .map(
                      (m) =>
                        html`<tr>
                          <td><strong>${m.nombre}</strong></td>
                          <td>
                            ${m.activo ? html`<span class="insignia insignia-exito">Activo</span>` : html`<span class="insignia">Inactivo</span>`}
                          </td>
                          <td class="acciones-fila">
                            <button class="btn btn-chico" data-renombrar="${m.id}">
                              ${icono('pencil')} Renombrar
                            </button>
                          </td>
                        </tr>`,
                    )}
                </tbody>
              </table>
            </div>`,
        ),
      );
      $$('[data-renombrar]', sec).forEach((b) =>
        b.addEventListener('click', async () => {
          const m = estado.medios.find((x) => x.id === Number(b.dataset.renombrar));
          const d = await pedirDatos({
            titulo: 'Renombrar medio de pago',
            campos: [{ nombre: 'nombre', etiqueta: 'Nombre', valor: m.nombre }],
          });
          if (!d) return;
          try {
            await put(`/medios-pago/${m.id}`, { nombre: d.nombre.trim() });
            await recargarEstado();
            render();
          } catch (e) {
            mostrarError(e);
          }
        }),
      );
      $$('[data-alternar]', sec).forEach((b) =>
        b.addEventListener('click', async () => {
          try {
            await put(`/medios-pago/${b.dataset.alternar}`, { activo: b.dataset.activo !== '1' });
            await recargarEstado();
            render();
          } catch (e) {
            mostrarError(e);
          }
        }),
      );
    },

    // ---------------------------------------------------------------- Categorías
    categorias(sec) {
      const bloque = (tipo, lista, titulo) =>
        html`<div class="tarjeta" style="margin: 0">
          <div class="tarjeta-titulo">
            <h2>${titulo}</h2>
            <div class="acciones">
              <button class="btn btn-chico btn-primario" data-nueva="${tipo}">
                ${icono('plus')} Agregar
              </button>
            </div>
          </div>
          <div class="tabla-envoltura">
            <table class="tabla">
              <tbody>
                ${lista.map(
                  (c) =>
                    html`<tr class="${c.activo ? '' : 'inactivo'}">
                      <td>${c.nombre}${c.activo ? '' : html` <span class="insignia">Inactiva</span>`}</td>
                      <td class="acciones-fila">
                        <button
                          class="btn btn-fantasma btn-icono btn-chico"
                          data-ren="${c.id}"
                          data-tipo="${tipo}"
                          aria-label="Renombrar ${c.nombre}"
                        >
                          ${icono('pencil')}
                        </button>
                        <button
                          class="btn btn-fantasma btn-icono btn-chico"
                          data-borrar="${c.id}"
                          aria-label="Eliminar ${c.nombre}"
                        >
                          ${icono('trash-2')}
                        </button>
                      </td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>
        </div>`;
      pintar(
        sec,
        html`<div class="grilla grilla-2">
            ${bloque('producto', estado.categoriasProducto, 'Categorías de productos')}${bloque('gasto', estado.categoriasGasto, 'Categorías de gastos')}
          </div>
          <p class="ayuda-campo" style="margin-top: 10px">
            Si una categoría está en uso, al eliminarla se desactiva (no se pierde el historial).
          </p>`,
      );
      $$('[data-nueva]', sec).forEach((b) =>
        b.addEventListener('click', async () => {
          const d = await pedirDatos({
            titulo: 'Nueva categoría',
            iconoTitulo: 'tags',
            campos: [{ nombre: 'nombre', etiqueta: 'Nombre', valor: '' }],
            validar: (x) => (!x.nombre.trim() ? 'Escribí el nombre.' : null),
          });
          if (!d) return;
          try {
            await post('/categorias', { nombre: d.nombre.trim(), tipo: b.dataset.nueva });
            await recargarEstado();
            render();
          } catch (e) {
            mostrarError(e);
          }
        }),
      );
      $$('[data-ren]', sec).forEach((b) =>
        b.addEventListener('click', async () => {
          const lista = b.dataset.tipo === 'producto' ? estado.categoriasProducto : estado.categoriasGasto;
          const c = lista.find((x) => x.id === Number(b.dataset.ren));
          const d = await pedirDatos({
            titulo: 'Editar categoría',
            campos: [
              { nombre: 'nombre', etiqueta: 'Nombre', valor: c.nombre },
              {
                nombre: 'activo',
                etiqueta: 'Estado',
                tipo: 'select',
                valor: c.activo ? '1' : '0',
                opciones: [
                  { valor: '1', texto: 'Activa' },
                  { valor: '0', texto: 'Inactiva' },
                ],
              },
            ],
          });
          if (!d) return;
          try {
            await put(`/categorias/${c.id}`, { nombre: d.nombre.trim(), activo: d.activo === '1' });
            await recargarEstado();
            render();
          } catch (e) {
            mostrarError(e);
          }
        }),
      );
      $$('[data-borrar]', sec).forEach((b) =>
        b.addEventListener('click', async () => {
          if (
            !(await confirmar('¿Eliminar esta categoría?', {
              titulo: 'Eliminar categoría',
              peligro: true,
              textoSi: 'Eliminar',
            }))
          )
            return;
          try {
            const r = await del(`/categorias/${b.dataset.borrar}`);
            exito(r.eliminada ? 'Categoría eliminada.' : 'La categoría estaba en uso: quedó desactivada.');
            await recargarEstado();
            render();
          } catch (e) {
            mostrarError(e);
          }
        }),
      );
    },

    // ---------------------------------------------------------------- Operación
    operacion(sec) {
      const c = conf();
      pintar(
        sec,
        tarjeta(
          'Precios, descuentos y semana',
          html`<div class="formulario">
            <h3>Redondeo de precios</h3>
            <p class="ayuda-campo">Se usa al actualizar precios en forma masiva.</p>
            <div class="fila-campos">
              <div class="campo">
                <label for="o-red-modo">Tipo de redondeo</label
                ><select id="o-red-modo" class="entrada">
                  ${[
                    ['ninguno', 'Sin redondeo'],
                    ['cercano', 'Al más cercano'],
                    ['arriba', 'Siempre hacia arriba'],
                    ['abajo', 'Siempre hacia abajo'],
                  ].map(
                    ([v, t]) =>
                      html`<option value="${v}" ${c.redondeo.modo === v ? crudo('selected') : ''}>
                        ${t}
                      </option>`,
                  )}
                </select>
              </div>
              <div class="campo">
                <label for="o-red-mult">Redondear a múltiplos de ($)</label
                ><input
                  id="o-red-mult"
                  class="entrada entrada-numero"
                  inputmode="decimal"
                  value="${pesosEditable(c.redondeo.multiplo)}"
                />
              </div>
            </div>
            <h3>Límites de descuento sin PIN</h3>
            <div class="fila-campos">
              <div class="campo">
                <label for="o-desc-pct">Hasta (%)</label
                ><input
                  id="o-desc-pct"
                  class="entrada entrada-numero"
                  inputmode="decimal"
                  value="${String(c.descuentos.limite_porcentaje / 100).replace('.', ',')}"
                />
              </div>
              <div class="campo">
                <label for="o-desc-monto">Hasta ($)</label
                ><input
                  id="o-desc-monto"
                  class="entrada entrada-numero"
                  inputmode="decimal"
                  value="${pesosEditable(c.descuentos.limite_monto)}"
                />
              </div>
            </div>
            <h3>Semana</h3>
            <div class="campo" style="max-width: 280px">
              <label for="o-semana">La semana empieza el</label
              ><select id="o-semana" class="entrada">
                ${DIAS.map((d, i) => html`<option value="${i}" ${c.semana_inicio === i ? crudo('selected') : ''}>${d}</option>`)}
              </select>
            </div>
          </div>`,
          html`<button class="btn btn-primario" id="o-guardar">${icono('save')} Guardar</button>`,
        ),
      );
      $('#o-guardar', sec).addEventListener('click', () => {
        const multiplo = parsearPesos($('#o-red-mult', sec).value);
        const pct = parsearPorcentaje($('#o-desc-pct', sec).value);
        const monto = parsearPesos($('#o-desc-monto', sec).value);
        if (!multiplo || multiplo < 1 || pct == null || monto == null)
          return error('Revisá los valores: hay alguno que no es válido.');
        guardar({
          redondeo: { modo: $('#o-red-modo', sec).value, multiplo },
          descuentos: { limite_porcentaje: pct, limite_monto: monto },
          semana_inicio: Number($('#o-semana', sec).value),
        });
      });
    },

    // ---------------------------------------------------------------- Balanza
    async balanza(sec) {
      const presets = await get('/balanza/presets');
      const b = conf().balanza;
      const f = b.formato ?? {
        longitud: 13,
        prefijos: ['20'],
        plu: { inicio: 2, largo: 5 },
        valor: { inicio: 7, largo: 5 },
        tipo_valor: 'peso',
        decimales: 3,
        validar_digito: true,
      };
      pintar(
        sec,
        html`<div class="aviso aviso-aviso">
            ${icono('triangle-alert')}
            <div>
              <strong>Pendiente de configuración con la balanza real.</strong> Ninguno de los formatos de
              ejemplo fue verificado con la balanza Creta del local. Antes de usarlo, escaneá una etiqueta
              real en "Probar etiqueta" y ajustá las posiciones (ver docs/BALANZA.md).
            </div>
          </div>
          ${tarjeta(
            'Formato de etiqueta',
            html`<div class="formulario">
              <label class="casilla"
                ><input type="checkbox" id="b-hab" ${b.habilitada ? crudo('checked') : ''} /> Leer etiquetas
                de balanza en la caja</label
              >
              <div class="campo">
                <label for="b-preset">Formato de partida</label
                ><select id="b-preset" class="entrada">
                  ${presets.map((p) => html`<option value="${p.id}" ${b.preset === p.id ? crudo('selected') : ''} ${p.formato ? '' : crudo('disabled')}>${p.nombre}${p.verificado ? '' : ' — no verificado'}</option>`)}
                  <option value="personalizado" ${b.preset === 'personalizado' ? crudo('selected') : ''}>
                    Personalizado
                  </option>
                </select>
                <span class="ayuda-campo" id="b-nota"
                  >${presets.find((p) => p.id === b.preset)?.nota ?? ''}</span
                >
              </div>
              <div class="fila-campos">
                <div class="campo">
                  <label for="b-long">Largo del código</label
                  ><input id="b-long" class="entrada" inputmode="numeric" value="${f.longitud}" />
                </div>
                <div class="campo">
                  <label for="b-pref">Prefijos válidos (separados por coma)</label
                  ><input id="b-pref" class="entrada" value="${f.prefijos.join(', ')}" />
                </div>
                <div class="campo">
                  <label for="b-tipo">El código trae</label
                  ><select id="b-tipo" class="entrada">
                    <option value="peso" ${f.tipo_valor === 'peso' ? crudo('selected') : ''}>Peso</option>
                    <option value="importe" ${f.tipo_valor === 'importe' ? crudo('selected') : ''}>
                      Importe
                    </option>
                  </select>
                </div>
              </div>
              <div class="fila-campos">
                <div class="campo">
                  <label for="b-plu-ini">PLU: empieza en el dígito N°</label
                  ><input id="b-plu-ini" class="entrada" inputmode="numeric" value="${f.plu.inicio + 1}" />
                </div>
                <div class="campo">
                  <label for="b-plu-largo">PLU: cantidad de dígitos</label
                  ><input id="b-plu-largo" class="entrada" inputmode="numeric" value="${f.plu.largo}" />
                </div>
                <div class="campo">
                  <label for="b-val-ini">Valor: empieza en el dígito N°</label
                  ><input id="b-val-ini" class="entrada" inputmode="numeric" value="${f.valor.inicio + 1}" />
                </div>
                <div class="campo">
                  <label for="b-val-largo">Valor: cantidad de dígitos</label
                  ><input id="b-val-largo" class="entrada" inputmode="numeric" value="${f.valor.largo}" />
                </div>
                <div class="campo">
                  <label for="b-dec">Decimales del valor</label
                  ><input id="b-dec" class="entrada" inputmode="numeric" value="${f.decimales}" />
                  <span class="ayuda-campo">Peso en gramos = 3. Importe en pesos enteros = 0.</span>
                </div>
              </div>
              <label class="casilla"
                ><input type="checkbox" id="b-dig" ${f.validar_digito ? crudo('checked') : ''} /> Validar el
                dígito verificador (último dígito)</label
              >
            </div>`,
            html`<button class="btn btn-primario" id="b-guardar">${icono('save')} Guardar formato</button>`,
          )}
          ${tarjeta(
            'Probar etiqueta',
            html`<p class="descripcion">
                Escaneá o escribí el código de una etiqueta para ver cómo la interpreta el sistema con el
                formato de arriba (aunque no esté guardado).
              </p>
              <form id="b-probar" class="barra-herramientas" novalidate>
                <div class="campo" style="flex: 1">
                  <label for="b-codigo">Código</label>
                  <input
                    id="b-codigo"
                    class="entrada"
                    inputmode="numeric"
                    autocomplete="off"
                    style="font-family: Consolas, monospace; font-size: 1.2rem"
                  />
                </div>
                <button class="btn btn-primario" type="submit">${icono('scan-barcode')} Interpretar</button>
              </form>
              <div id="b-res"></div>`,
          )}`,
      );
      const leerFormato = () => ({
        longitud: Number($('#b-long', sec).value),
        prefijos: $('#b-pref', sec)
          .value.split(/[,\s]+/)
          .filter(Boolean),
        plu: { inicio: Number($('#b-plu-ini', sec).value) - 1, largo: Number($('#b-plu-largo', sec).value) },
        valor: {
          inicio: Number($('#b-val-ini', sec).value) - 1,
          largo: Number($('#b-val-largo', sec).value),
        },
        tipo_valor: $('#b-tipo', sec).value,
        decimales: Number($('#b-dec', sec).value),
        validar_digito: $('#b-dig', sec).checked,
      });
      const cargarPreset = (id) => {
        const p = presets.find((x) => x.id === id);
        $('#b-nota', sec).textContent = p?.nota ?? '';
        if (!p?.formato) return;
        const pf = p.formato;
        $('#b-long', sec).value = pf.longitud;
        $('#b-pref', sec).value = pf.prefijos.join(', ');
        $('#b-tipo', sec).value = pf.tipo_valor;
        $('#b-plu-ini', sec).value = pf.plu.inicio + 1;
        $('#b-plu-largo', sec).value = pf.plu.largo;
        $('#b-val-ini', sec).value = pf.valor.inicio + 1;
        $('#b-val-largo', sec).value = pf.valor.largo;
        $('#b-dec', sec).value = pf.decimales;
        $('#b-dig', sec).checked = pf.validar_digito;
      };
      $('#b-preset', sec).addEventListener('change', (e) => cargarPreset(e.target.value));
      $$('#sec input, #sec select', contenedor).forEach((el) => {
        if (['b-preset', 'b-hab', 'b-codigo'].includes(el.id)) return;
        el.addEventListener('input', () => ($('#b-preset', sec).value = 'personalizado'));
      });
      $('#b-guardar', sec).addEventListener('click', () =>
        guardar(
          {
            balanza: {
              habilitada: $('#b-hab', sec).checked,
              preset: $('#b-preset', sec).value,
              formato: leerFormato(),
            },
          },
          'Formato de balanza guardado.',
        ),
      );
      $('#b-probar', sec).addEventListener('submit', async (e) => {
        e.preventDefault();
        const codigo = $('#b-codigo', sec).value.trim();
        if (!codigo) return;
        try {
          const r = await post('/balanza/probar', { codigo, formato: leerFormato() });
          const et = r.etiqueta;
          const clase = {
            PLU: 'parte-plu',
            Peso: 'parte-valor',
            Importe: 'parte-valor',
            'Dígito verificador': 'parte-digito',
          };
          pintar(
            $('#b-res', sec),
            html`${
              r.errores_formato.length
                ? html`<div class="aviso aviso-peligro">
                    ${icono('circle-alert')}
                    <div>Formato con problemas: ${r.errores_formato.join(' ')}</div>
                  </div>`
                : ''
            }
            ${
              et.coincide
                ? html`<div class="etiqueta-partes">
                      ${et.partes.map((p) => html`<span class="${clase[p.nombre] ?? ''}">${p.texto}<small>${p.nombre}</small></span>`)}
                    </div>
                    <div class="grilla grilla-4" style="margin-top: 12px">
                      <div class="kpi">
                        <div class="kpi-etiqueta">PLU</div>
                        <div class="kpi-valor">${et.plu}</div>
                      </div>
                      <div class="kpi">
                        <div class="kpi-etiqueta">Producto</div>
                        <div class="kpi-valor" style="font-size: 1.1rem">
                          ${r.producto?.nombre ?? 'No encontrado'}
                        </div>
                        ${r.producto ? html`<div class="kpi-pie">${pesos(r.producto.precio)}/kg en el sistema</div>` : ''}
                      </div>
                      <div class="kpi">
                        <div class="kpi-etiqueta">Peso</div>
                        <div class="kpi-valor">
                          ${r.gramos != null ? `${(r.gramos / 1000).toFixed(3).replace('.', ',')} kg` : et.gramos != null ? `${(et.gramos / 1000).toFixed(3).replace('.', ',')} kg` : '—'}
                        </div>
                      </div>
                      <div class="kpi">
                        <div class="kpi-etiqueta">Importe</div>
                        <div class="kpi-valor">
                          ${r.importe != null ? pesos(r.importe) : et.importe != null ? pesos(et.importe) : '—'}
                        </div>
                      </div>
                    </div>`
                : html`<div class="aviso">
                    ${icono('info')}
                    <div>
                      Este código <strong>no</strong> tiene el formato de etiqueta de balanza: la caja lo
                      busca como código de barras común.
                      ${r.codigo_comun ? html` Corresponde a: <strong>${r.codigo_comun.nombre}</strong>.` : ''}
                    </div>
                  </div>`
            }
            ${
              et.errores.length && et.coincide
                ? html`<div class="aviso aviso-peligro" style="margin-top: 12px">
                    ${icono('circle-alert')}
                    <div>${et.errores.join(' ')}</div>
                  </div>`
                : ''
            }
            ${r.advertencias.map(
              (a) =>
                html`<div class="aviso aviso-aviso" style="margin-top: 12px">
                  ${icono('triangle-alert')}
                  <div>${a}</div>
                </div>`,
            )}`,
          );
        } catch (err) {
          mostrarError(err);
        }
      });
    },

    // ---------------------------------------------------------------- Facturación
    async facturacion(sec) {
      const est = await get('/facturacion/estado');
      const f = conf().facturacion;
      pintar(
        sec,
        html`<div
            class="aviso ${est.disponible ? (est.modo === 'simulado' ? 'aviso-aviso' : 'aviso-exito') : 'aviso-aviso'}"
          >
            ${icono(est.disponible ? 'info' : 'triangle-alert')}
            <div>
              <strong class="pendiente-config"
                >${est.disponible ? (est.modo === 'simulado' ? 'Modo de prueba (simulado)' : 'Facturación activa') : 'Pendiente de configuración'}</strong
              >
              <div>${est.mensaje}</div>
              ${est.faltantes.length ? html`<div>Falta: ${est.faltantes.join(' · ')}</div>` : ''}
              ${(est.advertencias ?? []).map((a) => html`<div><strong>${a}</strong></div>`)}
            </div>
          </div>
          ${tarjeta(
            'Facturación electrónica (ARCA)',
            html`<div class="formulario">
              <div class="fila-campos">
                <div class="campo">
                  <label for="f-modo">Modo</label
                  ><select id="f-modo" class="entrada">
                    <option value="deshabilitado" ${f.modo === 'deshabilitado' ? crudo('selected') : ''}>
                      Deshabilitada
                    </option>
                    <option value="simulado" ${f.modo === 'simulado' ? crudo('selected') : ''}>
                      Simulada (pruebas, sin validez)
                    </option>
                    <option value="arca" ${f.modo === 'arca' ? crudo('selected') : ''}>
                      ARCA (factura electrónica real)
                    </option>
                  </select>
                </div>
                <div class="campo">
                  <label for="f-cond"
                    >Condición fiscal (se cambia con el botón de activación, más abajo)</label
                  ><select id="f-cond" class="entrada" disabled>
                    <option
                      value="monotributo"
                      ${f.condicion_fiscal === 'monotributo' ? crudo('selected') : ''}
                    >
                      Monotributo (Factura C)
                    </option>
                    <option
                      value="responsable_inscripto"
                      ${f.condicion_fiscal === 'responsable_inscripto' ? crudo('selected') : ''}
                    >
                      Responsable inscripto (Factura A/B)
                    </option>
                  </select>
                </div>
                <div class="campo">
                  <label for="f-amb">Ambiente</label
                  ><select id="f-amb" class="entrada">
                    <option value="homologacion" ${f.ambiente === 'homologacion' ? crudo('selected') : ''}>
                      Homologación (pruebas)
                    </option>
                    <option value="produccion" ${f.ambiente === 'produccion' ? crudo('selected') : ''}>
                      Producción
                    </option>
                  </select>
                </div>
              </div>
              <div class="fila-campos">
                <div class="campo">
                  <label for="f-cuit">CUIT del comercio</label
                  ><input id="f-cuit" class="entrada" inputmode="numeric" value="${f.cuit}" />
                </div>
                <div class="campo">
                  <label for="f-razon">Razón social</label
                  ><input id="f-razon" class="entrada" value="${f.razon_social}" />
                </div>
                <div class="campo">
                  <label for="f-pv">PV Monotributo (Factura C)</label
                  ><input id="f-pv" class="entrada" inputmode="numeric" value="${f.punto_venta ?? ''}" />
                </div>
                <div class="campo">
                  <label for="f-pvri">PV Responsable Inscripto (A y B)</label
                  ><input id="f-pvri" class="entrada" inputmode="numeric" value="${f.punto_venta_ri ?? ''}" />
                </div>
                <div class="campo">
                  <label for="f-ridesde">Responsable Inscripto desde</label
                  ><input id="f-ridesde" type="date" class="entrada" value="${f.ri_desde ?? ''}" />
                </div>
              </div>
              <div class="fila-campos">
                <div class="campo">
                  <label for="f-dom">Domicilio fiscal</label
                  ><input id="f-dom" class="entrada" value="${f.domicilio}" />
                </div>
                <div class="campo">
                  <label for="f-iibb">Ingresos brutos</label
                  ><input id="f-iibb" class="entrada" value="${f.ingresos_brutos}" />
                </div>
                <div class="campo">
                  <label for="f-inicio">Inicio de actividades</label
                  ><input id="f-inicio" type="date" class="entrada" value="${f.inicio_actividades}" />
                </div>
              </div>
              <div class="fila-campos">
                <div class="campo">
                  <label for="f-iva">Alícuota de IVA (%)</label
                  ><input
                    id="f-iva"
                    class="entrada entrada-numero"
                    inputmode="decimal"
                    value="${String(f.alicuota_iva / 100).replace('.', ',')}"
                  />
                </div>
                <div class="campo">
                  <label for="f-umbral">Facturas B y C: identificar al cliente desde ($)</label
                  ><input
                    id="f-umbral"
                    class="entrada entrada-numero"
                    inputmode="decimal"
                    value="${f.umbral_identificacion_b != null ? pesosEditable(f.umbral_identificacion_b) : ''}"
                    placeholder="10.000.000 (vigente)"
                  />
                  <span class="ayuda-campo"
                    >Vacío = $ 10.000.000, el monto vigente según ARCA (RG 5700/2025). Confirmalo con tu
                    contador: cambia por normativa.</span
                  >
                </div>
              </div>
              <label class="casilla"
                ><input type="checkbox" id="f-todas" ${f.facturar_todas ? crudo('checked') : ''} /> Facturar
                también las ventas en efectivo</label
              >
              <span class="ayuda-campo"
                >Las ventas con tarjeta, transferencia, QR u otro medio que no sea efectivo se facturan
                siempre solas, sin pedir datos. Las de efectivo solo se facturan si tildás esta opción (o a
                mano desde "Ventas del día").</span
              >
            </div>`,
            html`<button class="btn btn-primario" id="f-guardar">${icono('save')} Guardar</button>`,
          )}
          ${tarjeta(
            'Certificado digital',
            html`<p class="descripcion">
                El certificado y la clave privada se guardan en la carpeta de datos del sistema y nunca se
                muestran ni se descargan desde acá.
              </p>
              <div class="grilla grilla-2">
                <div class="campo">
                  <label for="f-cert">Certificado (.crt / .pem)</label
                  ><input id="f-cert" type="file" class="entrada" accept=".crt,.pem,.cer" />
                  <span class="ayuda-campo"
                    >${est.certificados.certificado.cargado ? `Cargado el ${new Date(est.certificados.certificado.actualizado_en).toLocaleString('es-AR')}` : 'No cargado'}</span
                  >
                </div>
                <div class="campo">
                  <label for="f-clave">Clave privada (.key)</label
                  ><input id="f-clave" type="file" class="entrada" accept=".key,.pem" />
                  <span class="ayuda-campo"
                    >${est.certificados.clave.cargado ? `Cargada el ${new Date(est.certificados.clave.actualizado_en).toLocaleString('es-AR')}` : 'No cargada'}</span
                  >
                </div>
              </div>`,
          )}
          ${tarjeta(
            'Probar la conexión con ARCA',
            html`<p class="descripcion">
                Verifica el certificado, el punto de venta y los comprobantes habilitados. No emite ninguna
                factura. Primero elegí el modo "ARCA" y guardá.
              </p>
              <div id="f-prueba"></div>`,
            html`<button class="btn" id="f-probar">${icono('refresh-cw')} Probar conexión</button>`,
          )}
          ${tarjeta(
            'Responsable Inscripto (Factura A y B)',
            f.condicion_fiscal === 'responsable_inscripto'
              ? html`<div class="aviso aviso-exito">
                  ${icono('circle-check')}
                  <div>
                    <strong>Activado.</strong> Se emiten Facturas A y B por el punto de venta
                    ${f.punto_venta_ri}.
                    ${f.ri_activado_en ? `Activado el ${f.ri_activado_en} desde ${f.ri_activado_por ?? 'este equipo'}.` : ''}
                    Las Facturas C anteriores siguen visibles y se pueden reimprimir.
                  </div>
                </div>`
              : html`<p class="descripcion">
                    Hoy el comercio factura como Monotributista (Factura C). Cuando ARCA te dé de alta como
                    Responsable Inscripto, activalo desde acá: el sistema revisa todo, hace un respaldo y
                    desde ese momento emite Facturas A y B por el punto de venta nuevo, y nunca más C.
                  </p>
                  <div id="f-activacion"></div>`,
            f.condicion_fiscal === 'responsable_inscripto'
              ? ''
              : html`<button class="btn" id="f-revisar-ri">
                  ${icono('list')} Revisar si está todo listo
                </button>`,
          )}
          ${tarjeta(
            'IVA de los productos',
            html`<p class="descripcion">
                Cada producto tiene su alícuota de IVA. Los precios cargados son finales (ya incluyen el IVA):
                el sistema calcula el neto y el IVA sin cambiar lo que se cobra. Hoy todo está en 10,5 % "sin
                confirmar". Elegí la alícuota de cada categoría y confirmala.
              </p>
              <div id="f-iva-cat"></div>`,
          )}
          ${tarjeta(
            'Libro IVA Ventas',
            html`<div class="fila-campos">
                <div class="campo">
                  <label for="f-libro-mes">Mes</label
                  ><input id="f-libro-mes" type="month" class="entrada" value="${estado.hoy.slice(0, 7)}" />
                </div>
                <div class="campo">
                  <label for="f-libro-pv">Punto de venta (vacío = todos)</label
                  ><input id="f-libro-pv" class="entrada" inputmode="numeric" />
                </div>
              </div>
              <p class="descripcion">
                Solo incluye comprobantes con validez fiscal (sin homologación ni simulados); las notas de
                crédito restan.
              </p>`,
            html`<button class="btn" id="f-libro-csv">${icono('file-down')} CSV</button>
              <button class="btn" id="f-libro-xlsx">${icono('file-spreadsheet')} Excel</button>`,
          )}`,
      );
      // ---- IVA por categoría
      const OPCIONES_IVA = [
        [4, '10,5 %'],
        [5, '21 %'],
        [3, '0 %'],
        [6, '27 %'],
        [8, '5 %'],
        [9, '2,5 %'],
        [2, 'Exento'],
        [1, 'No gravado'],
      ];
      async function pintarIva() {
        const filas = await get('/productos/iva/resumen');
        pintar(
          $('#f-iva-cat', sec),
          html`<div class="tabla-envoltura">
            <table class="tabla">
              <thead>
                <tr>
                  <th>Categoría</th>
                  <th class="num">Productos</th>
                  <th class="num">Confirmados</th>
                  <th>Alícuota</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${filas.map(
                  (c) =>
                    html`<tr>
                      <td>${c.categoria}</td>
                      <td class="num">${c.productos}</td>
                      <td class="num">
                        ${c.confirmados === c.productos ? html`<span class="insignia insignia-exito">Todos</span>` : `${c.confirmados} de ${c.productos}`}
                      </td>
                      <td>
                        <select
                          class="entrada"
                          data-iva-sel="${c.categoria_id ?? ''}"
                          aria-label="Alícuota de IVA de ${c.categoria}"
                        >
                          ${OPCIONES_IVA.map(([id, n]) => html`<option value="${id}" ${id === c.alicuota_min ? crudo('selected') : ''}>${n}</option>`)}
                        </select>
                      </td>
                      <td>
                        <button class="btn btn-chico" data-iva-ok="${c.categoria_id ?? ''}">
                          ${icono('check')} Confirmar
                        </button>
                      </td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>`,
        );
        $$('[data-iva-ok]', sec).forEach((b) =>
          b.addEventListener('click', async () => {
            const cat = b.dataset.ivaOk === '' ? null : Number(b.dataset.ivaOk);
            const sel = $(`[data-iva-sel="${b.dataset.ivaOk}"]`, sec);
            try {
              const r = await post('/productos/iva/categoria', {
                categoria_id: cat,
                alicuota_iva: Number(sel.value),
              });
              exito(`${r.productos} producto(s) confirmados.`);
              await pintarIva();
            } catch (e) {
              mostrarError(e);
            }
          }),
        );
      }
      pintarIva().catch(mostrarError);
      // ---- Libro IVA Ventas
      const consultaLibro = () => {
        const mes = $('#f-libro-mes', sec).value;
        const pv = $('#f-libro-pv', sec).value.trim();
        return `/facturacion/libro-iva?mes=${mes}${pv ? `&pv=${Number(pv)}` : ''}`;
      };
      $('#f-libro-csv', sec).addEventListener('click', async () => {
        try {
          descargarBlob(
            await api('GET', `${consultaLibro()}&formato=csv`, undefined, { binario: true }),
            `libro-iva-ventas-${$('#f-libro-mes', sec).value}.csv`,
          );
        } catch (e) {
          mostrarError(e);
        }
      });
      $('#f-libro-xlsx', sec).addEventListener('click', async () => {
        try {
          const filas = await get(consultaLibro());
          if (!filas.length) return error('No hay comprobantes en ese período.');
          const { exportarExcel } = await import('../exportar.js');
          await exportarExcel(`libro-iva-ventas-${$('#f-libro-mes', sec).value}.xlsx`, [
            {
              nombre: 'Libro IVA Ventas',
              filas: filas.map((x) =>
                Object.fromEntries(
                  Object.entries(x).map(([k, v]) => [
                    k,
                    /^(neto_|iva_|exento|no_gravado|total)/.test(k) ? v / 100 : v,
                  ]),
                ),
              ),
            },
          ]);
        } catch (e) {
          mostrarError(e);
        }
      });
      // ---- Activación del modo Responsable Inscripto
      $('#f-revisar-ri', sec)?.addEventListener('click', async (e) => {
        const boton = e.currentTarget;
        boton.disabled = true;
        pintar($('#f-activacion', sec), html`<p class="descripcion">Revisando con ARCA…</p>`);
        try {
          const v = await get('/facturacion/activacion');
          pintar(
            $('#f-activacion', sec),
            html`<ul class="lista-simple">
                ${v.items.map(
                  (i) =>
                    html`<li>
                      ${icono(i.ok ? 'check' : i.bloqueante ? 'x' : 'triangle-alert')}
                      <strong>${i.titulo}.</strong> ${i.detalle}${i.bloqueante ? '' : ' (aviso)'}
                    </li>`,
                )}
              </ul>
              ${
                v.listo
                  ? html`<button class="btn btn-peligro" id="f-activar-ri">
                      ${icono('file-text')} Activar Responsable Inscripto
                    </button>`
                  : html`<div class="aviso aviso-aviso">
                      ${icono('triangle-alert')}
                      <div>Resolvé lo marcado con ✗ para poder activar.</div>
                    </div>`
              }`,
          );
          $('#f-activar-ri', sec)?.addEventListener('click', async () => {
            const uno = await confirmar(
              'Desde ahora el comercio factura como RESPONSABLE INSCRIPTO: Facturas A y B por el punto de venta nuevo y nunca más Factura C. Antes se hace un respaldo automático. ¿Seguís?',
              { titulo: 'Activar Responsable Inscripto', peligro: true, textoSi: 'Seguir' },
            );
            if (!uno) return;
            const dos = await pedirDatos({
              titulo: 'Confirmación final',
              iconoTitulo: 'shield',
              descripcion: 'Para confirmar, escribí exactamente: ACTIVAR RESPONSABLE INSCRIPTO',
              campos: [{ nombre: 'texto', etiqueta: 'Confirmación', valor: '' }],
              textoAceptar: 'Activar ahora',
              validar: (x) =>
                x.texto.trim() !== 'ACTIVAR RESPONSABLE INSCRIPTO' ? 'El texto no coincide.' : null,
            });
            if (!dos) return;
            try {
              await post('/facturacion/activar-ri', { confirmacion: dos.texto.trim() });
              await recargarEstado();
              exito('Listo: el comercio factura como Responsable Inscripto.');
              render();
            } catch (err) {
              mostrarError(err);
            }
          });
        } catch (err) {
          pintar($('#f-activacion', sec), '');
          mostrarError(err);
        } finally {
          boton.disabled = false;
        }
      });
      $('#f-probar', sec).addEventListener('click', async (e) => {
        const boton = e.currentTarget;
        boton.disabled = true;
        pintar($('#f-prueba', sec), html`<p class="descripcion">Conectando con ARCA…</p>`);
        try {
          const r = await post('/facturacion/diagnostico');
          pintar(
            $('#f-prueba', sec),
            html`<div class="aviso ${r.ok ? 'aviso-exito' : 'aviso-aviso'}">
                ${icono(r.ok ? 'circle-check' : 'triangle-alert')}
                <div>
                  <strong>${r.ok ? 'Todo listo para facturar' : 'Hay pasos pendientes'}</strong> (ambiente
                  ${r.ambiente === 'produccion' ? 'producción' : 'homologación'})
                </div>
              </div>
              <ul class="lista-simple">
                ${r.pasos.map(
                  (p) =>
                    html`<li>${icono(p.ok ? 'check' : 'x')} <strong>${p.paso}.</strong> ${p.detalle}</li>`,
                )}
              </ul>`,
          );
        } catch (err) {
          pintar($('#f-prueba', sec), '');
          mostrarError(err);
        } finally {
          boton.disabled = false;
        }
      });
      $('#f-guardar', sec).addEventListener('click', async () => {
        const umbralTexto = $('#f-umbral', sec).value.trim();
        const umbral = umbralTexto ? parsearPesos(umbralTexto) : null;
        const iva = parsearPorcentaje($('#f-iva', sec).value);
        if ((umbralTexto && umbral == null) || iva == null)
          return error('Revisá los importes: hay alguno que no es válido.');
        const pv = $('#f-pv', sec).value.trim();
        if (
          $('#f-modo', sec).value === 'simulado' &&
          !(await confirmar(
            'El modo simulado genera comprobantes de PRUEBA, sin validez fiscal. Usalo solo para probar el sistema.',
            { titulo: 'Modo simulado' },
          ))
        )
          return;
        if (
          $('#f-modo', sec).value === 'arca' &&
          $('#f-amb', sec).value === 'produccion' &&
          (f.modo !== 'arca' || f.ambiente !== 'produccion') &&
          !(await confirmar(
            'Con el ambiente Producción cada factura que se emita es REAL, tiene validez fiscal y queda informada a ARCA. Solo se corrige con una nota de crédito. ¿Activarlo?',
            { titulo: 'Facturación real', textoSi: 'Activar' },
          ))
        )
          return;
        if (
          await guardar({
            facturacion: {
              modo: $('#f-modo', sec).value,
              condicion_fiscal: $('#f-cond', sec).value,
              ambiente: $('#f-amb', sec).value,
              cuit: $('#f-cuit', sec).value.replace(/\D/g, ''),
              razon_social: $('#f-razon', sec).value,
              punto_venta: pv ? Number(pv) : null,
              punto_venta_ri: $('#f-pvri', sec).value.trim() ? Number($('#f-pvri', sec).value.trim()) : null,
              ri_desde: $('#f-ridesde', sec).value,
              domicilio: $('#f-dom', sec).value,
              ingresos_brutos: $('#f-iibb', sec).value,
              inicio_actividades: $('#f-inicio', sec).value,
              alicuota_iva: iva,
              umbral_identificacion_b: umbral,
              facturar_todas: $('#f-todas', sec).checked,
            },
          })
        )
          render();
      });
      for (const [id, tipo] of [
        ['#f-cert', 'certificado'],
        ['#f-clave', 'clave'],
      ]) {
        $(id, sec).addEventListener('change', async (e) => {
          const archivo = e.target.files[0];
          if (!archivo) return;
          try {
            await post('/facturacion/archivo', { tipo, contenido: await leerArchivo(archivo) });
            exito(tipo === 'certificado' ? 'Certificado cargado.' : 'Clave privada cargada.');
            render();
          } catch (err) {
            mostrarError(err);
          }
        });
      }
    },

    // ---------------------------------------------------------------- Respaldos
    async respaldos(sec) {
      const r = await get('/respaldos');
      const c = conf().respaldos;
      pintar(
        sec,
        html`${tarjeta(
          'Respaldos automáticos',
          html`<p class="descripcion">
              El sistema hace un respaldo por día y otro cada vez que cerrás la caja. Se guardan los últimos
              ${c.cantidad}. Te recomendamos usar un pendrive o una carpeta sincronizada en la nube.
            </p>
            <div class="fila-campos">
              <div class="campo" style="grid-column: span 2">
                <label for="r-carpeta">Carpeta de destino</label
                ><input id="r-carpeta" class="entrada" value="${c.carpeta}" placeholder="${r.carpeta}" />
                <span class="ayuda-campo"
                  >Vacío = carpeta de datos del sistema. Ejemplo de pendrive: E:\\Respaldos carnicería</span
                >
              </div>
              <div class="campo">
                <label for="r-cant">Cantidad a conservar</label
                ><input id="r-cant" class="entrada" inputmode="numeric" value="${c.cantidad}" />
              </div>
            </div>`,
          html`<button class="btn btn-primario" id="r-guardar">${icono('save')} Guardar</button>`,
        )}
        ${tarjeta(
          'Respaldos guardados',
          html`<div class="barra-herramientas">
              <button class="btn btn-primario" id="r-ahora">
                ${icono('database')} Hacer un respaldo ahora
              </button>
              <div class="campo">
                <label for="r-archivo">Restaurar desde un archivo</label
                ><input id="r-archivo" type="file" class="entrada" accept=".db" />
              </div>
            </div>
            <p class="ayuda-campo">Carpeta actual: ${r.carpeta}</p>
            ${
              r.respaldos.length
                ? html`<div class="tabla-envoltura" style="max-height: 360px">
                    <table class="tabla">
                      <thead>
                        <tr>
                          <th>Fecha</th>
                          <th>Motivo</th>
                          <th class="num">Tamaño</th>
                          <th class="acciones-fila"><span class="oculto-visual">Acciones</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        ${r.respaldos.map(
                          (x) =>
                            html`<tr>
                              <td>${fechaHora(x.fecha)}</td>
                              <td>${x.motivo || '—'}</td>
                              <td class="num">${(x.tamano / 1024 / 1024).toFixed(2).replace('.', ',')} MB</td>
                              <td class="acciones-fila">
                                <button class="btn btn-chico" data-descargar="${x.archivo}">
                                  ${icono('download')} Descargar
                                </button>
                                <button class="btn btn-chico btn-peligro" data-restaurar="${x.archivo}">
                                  ${icono('undo-2')} Restaurar
                                </button>
                              </td>
                            </tr>`,
                        )}
                      </tbody>
                    </table>
                  </div>`
                : html`<p class="descripcion">Todavía no hay respaldos en esta carpeta.</p>`
            }`,
        )}`,
      );
      $('#r-guardar', sec).addEventListener('click', async () => {
        if (
          await guardar({
            respaldos: { carpeta: $('#r-carpeta', sec).value, cantidad: Number($('#r-cant', sec).value) },
          })
        )
          render();
      });
      $('#r-ahora', sec).addEventListener('click', async () => {
        try {
          const x = await post('/respaldos');
          exito(`Respaldo creado: ${x.archivo}`);
          render();
        } catch (e) {
          mostrarError(e);
        }
      });
      $$('[data-descargar]', sec).forEach((b) =>
        b.addEventListener('click', async () => {
          try {
            const blob = await api(
              'GET',
              `/respaldos/${encodeURIComponent(b.dataset.descargar)}/descargar`,
              undefined,
              { binario: true },
            );
            descargarBlob(blob, b.dataset.descargar);
          } catch (e) {
            mostrarError(e);
          }
        }),
      );
      const restaurado = async () => {
        exito('Respaldo restaurado. El sistema se va a recargar.');
        try {
          localStorage.removeItem('carrito-en-curso');
        } catch {
          /* sin almacenamiento */
        }
        setTimeout(() => location.reload(), 1200);
      };
      $$('[data-restaurar]', sec).forEach((b) =>
        b.addEventListener('click', async () => {
          if (
            !(await confirmar(
              'Se reemplazan TODOS los datos actuales por los del respaldo elegido. Antes se guarda un respaldo de seguridad de lo actual.',
              { titulo: 'Restaurar respaldo', peligro: true, textoSi: 'Restaurar' },
            ))
          )
            return;
          try {
            await post('/respaldos/restaurar', { archivo: b.dataset.restaurar });
            await restaurado();
          } catch (e) {
            mostrarError(e);
          }
        }),
      );
      $('#r-archivo', sec).addEventListener('change', async (e) => {
        const archivo = e.target.files[0];
        if (!archivo) return;
        if (
          !(await confirmar(
            `Se reemplazan TODOS los datos actuales por los de "${archivo.name}". Antes se guarda un respaldo de seguridad.`,
            { titulo: 'Restaurar desde archivo', peligro: true, textoSi: 'Restaurar' },
          ))
        ) {
          e.target.value = '';
          return;
        }
        try {
          await api('POST', '/respaldos/restaurar-archivo', await archivo.arrayBuffer());
          await restaurado();
        } catch (err) {
          mostrarError(err);
        }
      });
    },

    // ---------------------------------------------------------------- Código de barras de anulación
    // Generar uno nuevo pide el PIN actual del dueño en el momento. El código nuevo solo se muestra al generarlo.
    async anulacion(sec) {
      const d = await get('/anulacion/detalle');
      pintar(
        sec,
        html`${tarjeta(
          'Código de barras para anular ventas',
          html`<p class="descripcion">
              Para anular una venta hay que escanear el código de barras vigente. Para cambiarlo, tocá el
              botón e ingresá tu PIN de 4 dígitos: el código anterior deja de funcionar al instante. Conviene
              cambiarlo una vez por mes o si sospechás que se filtró. El código nuevo no se puede imprimir ni
              descargar: sacale una foto con el celular.
            </p>
            ${
              d.activo
                ? html`<div class="total-linea">
                    <span>Código vigente desde</span><strong>${fechaHora(d.activo.creado_en)}</strong>
                  </div>`
                : ''
            }
            ${
              d.aviso_antiguo
                ? html`<div class="aviso aviso-aviso">
                    ${icono('triangle-alert')}
                    <div>Este código tiene más de 30 días. Conviene generar uno nuevo.</div>
                  </div>`
                : ''
            }
            <div id="a-codigo"></div>`,
          html`<button class="btn btn-primario" id="a-generar">
            ${icono('scan-barcode')} Generar nuevo código de barras
          </button>`,
        )}
        ${tarjeta(
          'Códigos generados',
          d.historial.length
            ? html`<div class="tabla-envoltura">
                <table class="tabla">
                  <thead>
                    <tr>
                      <th>Generado</th>
                      <th>Estado</th>
                      <th>Revocado</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${d.historial.map(
                      (h) =>
                        html`<tr>
                          <td>${fechaHora(h.creado_en)}</td>
                          <td>
                            ${h.estado === 'activo' ? html`<span class="insignia insignia-exito">Vigente</span>` : html`<span class="insignia">Revocado</span>`}
                          </td>
                          <td>${h.revocado_en ? fechaHora(h.revocado_en) : '—'}</td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
            : html`<p class="descripcion">Todavía no se generó ningún código.</p>`,
        )}`,
      );
      $('#a-generar', sec).addEventListener('click', async () => {
        const datos = await pedirDatos({
          titulo: 'Generar nuevo código de barras',
          iconoTitulo: 'scan-barcode',
          descripcion:
            'El código actual dejará de funcionar de inmediato. El nuevo se muestra una sola vez. Ingresá tu PIN para continuar.',
          campos: [
            { nombre: 'pin', etiqueta: 'Tu PIN actual', tipo: 'password', inputmode: 'numeric', valor: '' },
          ],
          textoAceptar: 'Generar',
          validar: (x) => (!/^\d{4,8}$/.test(x.pin) ? 'Escribí tu PIN (4 a 8 números).' : null),
        });
        if (!datos) return;
        try {
          const r = await post('/anulacion/generar', { pin: datos.pin });
          pintar(
            $('#a-codigo', sec),
            html`<div class="codigo-anulacion">
              <div class="aviso aviso-aviso">
                ${icono('info')}
                <div><strong>Sacale una foto ahora.</strong> Este código no se vuelve a mostrar.</div>
              </div>
              <div class="codigo-anulacion-barras">${crudo(code128Svg(r.codigo))}</div>
              <button class="btn" id="a-ocultar">${icono('x')} Ya saqué la foto: ocultar</button>
            </div>`,
          );
          $('#a-ocultar', sec).addEventListener('click', () => render());
          exito('Código nuevo generado. El anterior ya no funciona.');
        } catch (err) {
          mostrarError(err);
        }
      });
    },

    // ---------------------------------------------------------------- Seguridad
    seguridad(sec) {
      pintar(
        sec,
        html`${tarjeta(
          'Cambiar el PIN del dueño',
          html`<form id="s-pin" class="formulario" novalidate>
            <div class="fila-campos">
              <div class="campo">
                <label for="s-actual">PIN actual</label
                ><input
                  id="s-actual"
                  type="password"
                  inputmode="numeric"
                  class="entrada"
                  autocomplete="off"
                />
              </div>
              <div class="campo">
                <label for="s-nuevo">PIN nuevo (4 a 8 números)</label
                ><input
                  id="s-nuevo"
                  type="password"
                  inputmode="numeric"
                  class="entrada"
                  autocomplete="new-password"
                />
              </div>
              <div class="campo">
                <label for="s-nuevo2">Repetí el PIN nuevo</label
                ><input
                  id="s-nuevo2"
                  type="password"
                  inputmode="numeric"
                  class="entrada"
                  autocomplete="new-password"
                />
              </div>
            </div>
            <div>
              <button class="btn btn-primario" type="submit">${icono('key-round')} Cambiar PIN</button>
            </div>
          </form>`,
        )}
        ${tarjeta(
          'Registro de acciones sensibles',
          html`<p class="descripcion">
              Anulaciones, cambios de precio, ajustes de stock, cambios de configuración y más.
            </p>
            <div id="s-aud"></div>`,
        )}`,
      );
      $('#s-pin', sec).addEventListener('submit', async (e) => {
        e.preventDefault();
        const nuevo = $('#s-nuevo', sec).value;
        if (!/^\d{4,8}$/.test(nuevo)) return error('El PIN nuevo debe tener entre 4 y 8 números.');
        if (nuevo !== $('#s-nuevo2', sec).value) return error('Los PIN nuevos no coinciden.');
        try {
          await post('/pin/cambiar', { actual: $('#s-actual', sec).value, nuevo });
          exito('PIN cambiado. Volvé a desbloquear con el PIN nuevo.');
          salirModoDuenio();
          render();
        } catch (err) {
          mostrarError(err);
        }
      });
      const NOMBRES = {
        venta_anulada: 'Venta anulada',
        precio_cambiado: 'Precio cambiado',
        precios_masivos: 'Actualización masiva de precios',
        stock_ajuste: 'Ajuste de stock',
        stock_merma: 'Merma',
        configuracion_cambiada: 'Configuración cambiada',
        pin_incorrecto: 'PIN incorrecto',
        pin_cambiado: 'PIN cambiado',
        caja_abierta: 'Caja abierta',
        caja_cerrada: 'Caja cerrada',
        caja_retiro: 'Retiro de caja',
        caja_ingreso: 'Ingreso a caja',
        descuento_autorizado: 'Descuento autorizado',
        respaldo_restaurado: 'Respaldo restaurado',
        productos_importados: 'Productos importados',
        gasto_eliminado: 'Gasto eliminado',
        pago_proveedor_eliminado: 'Pago a proveedor eliminado',
        compra_eliminada: 'Compra eliminada',
        nota_credito_emitida: 'Nota de crédito emitida',
        facturacion_archivo_cargado: 'Certificado cargado',
        asistente_completado: 'Configuración inicial',
      };
      get('/auditoria')
        .then((lista) =>
          pintar(
            $('#s-aud', sec),
            html`<div class="tabla-envoltura" style="max-height: 380px">
              <table class="tabla">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Acción</th>
                    <th>Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  ${lista.map(
                    (a) =>
                      html`<tr>
                        <td>${fechaHora(a.fecha)}</td>
                        <td>${NOMBRES[a.accion] ?? a.accion}</td>
                        <td>
                          ${
                            a.detalle
                              ? Object.entries(a.detalle)
                                  .map(
                                    ([k, v]) =>
                                      `${k.replace(/_/g, ' ')}: ${Array.isArray(v) ? v.join(', ') : v}`,
                                  )
                                  .join(' · ')
                              : ''
                          }
                        </td>
                      </tr>`,
                  )}
                </tbody>
              </table>
            </div>`,
          ),
        )
        .catch(mostrarError);
    },
  };

  await render();
  return {};
}
