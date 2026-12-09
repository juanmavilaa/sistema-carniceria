// Balance: semana (con comparación), día o rango; ventas por medio, ranking, gráficos y exportación.
import { get } from '../api.js';
import { estado } from '../estado.js';
import { exportarExcel, exportarPdf } from '../exportar.js';
import {
  $,
  $$,
  botonAyuda,
  cantidad,
  cargarScript,
  fecha,
  formatearKg,
  formatearPorcentaje,
  html,
  icono,
  mostrarError,
  pesos,
  pintar,
  sumarDiasLocal,
} from '../ui.js';

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/** Cada categoría tiene siempre el mismo color, para reconocerla de un vistazo. */
const COLORES_CATEGORIA = {
  Vacuno: '#a4262c',
  Cerdo: '#e0838a',
  Pollo: '#e3a21a',
  Achuras: '#8a5a35',
  Embutidos: '#d9622b',
  Pescado: '#2f7ea8',
  Almacén: '#6f8a3a',
  'Importe manual': '#8b8178',
  'Sin categoría': '#a39a90',
};
const PALETA_RESERVA = ['#1e4fbf', '#7c3aed', '#0e7490', '#be185d', '#4d7c0f'];
const colorCategoria = (nombre, i) => COLORES_CATEGORIA[nombre] ?? PALETA_RESERVA[i % PALETA_RESERVA.length];

export async function montar(contenedor) {
  let modo = 'semana';
  let fechaRef = estado.hoy;
  let rango = { desde: sumarDiasLocal(estado.hoy, -29), hasta: estado.hoy };
  let datos = null;
  const graficos = [];
  let generacion = 0; // cambia en cada dibujado para descartar gráficos de un período anterior

  async function cargar() {
    if (modo === 'semana') datos = await get(`/balance/semana?fecha=${fechaRef}`);
    else if (modo === 'dia') datos = await get(`/balance/dia?fecha=${fechaRef}`);
    else datos = await get(`/balance/rango?desde=${rango.desde}&hasta=${rango.hasta}`);
    // Un servidor que todavía no se reinició tras actualizar el sistema no manda estos datos.
    datos.por_hora ??= [];
    datos.por_categoria ??= [];
  }

  const textoPeriodo = () =>
    datos.desde === datos.hasta ? fecha(datos.desde) : `${fecha(datos.desde)} al ${fecha(datos.hasta)}`;

  function variacion(clave, invertir = false) {
    const c = datos.comparacion?.[clave];
    if (!c || c.variacion == null)
      return modo === 'semana' ? html`<div class="kpi-pie">Sin datos de la semana anterior</div>` : '';
    const sube = c.variacion >= 0;
    const bueno = invertir ? !sube : sube;
    return html`<div class="kpi-pie ${bueno ? 'sube' : 'baja'}">
      ${icono(sube ? 'trending-up' : 'trending-down')} ${sube ? '+' : ''}${formatearPorcentaje(c.variacion)}
      vs. semana anterior
    </div>`;
  }

  const unDia = () => datos.desde === datos.hasta;

  /** Hora con más ventas del período (o null si no hubo ventas). */
  const horaPico = () =>
    datos.por_hora.reduce((mejor, h) => (!mejor || h.total > mejor.total ? h : mejor), null);

  /** Cuántos días abarca un período (ambos extremos incluidos). */
  const diasEntre = (desde, hasta) =>
    Math.round((new Date(`${hasta}T12:00`) - new Date(`${desde}T12:00`)) / 86400000) + 1;

  /** Las tarjetas de gráficos, en el orden en que se muestran. */
  function tarjetas() {
    const sinDatos = (texto) => html`<p class="descripcion">${texto}</p>`;
    const pico = horaPico();
    const totalMedios = datos.por_medio.reduce((s, m) => s + m.total, 0);
    const lista = [];

    if (!unDia()) {
      lista.push(
        html`<div class="tarjeta" style="margin: 0">
          <div class="tarjeta-titulo"><h2>Ventas por día</h2></div>
          <p class="descripcion">
            ${modo === 'semana' ? 'Comparadas con la semana anterior' : 'Comparadas con el período anterior de igual duración'}
            (línea punteada).
          </p>
          <div class="grafico">
            <canvas
              id="g-dias"
              aria-label="Gráfico de ventas por día, comparadas con el período anterior"
              role="img"
            ></canvas>
          </div>
        </div>`,
      );
    }

    lista.push(
      html`<div class="tarjeta" style="margin: 0">
        <div class="tarjeta-titulo"><h2>¿A qué hora se vende más?</h2></div>
        ${
          pico
            ? html`<p class="descripcion">
                  Hora más fuerte:
                  <strong>de ${pico.hora} a ${pico.hora + 1} hs</strong> (${pesos(pico.total)} en
                  ${pico.cantidad}
                  ${pico.cantidad === 1 ? 'venta' : 'ventas'}${unDia() ? '' : ', sumando todos los días'}).
                </p>
                <div class="grafico">
                  <canvas id="g-horas" aria-label="Gráfico de ventas por hora del día" role="img"></canvas>
                </div>`
            : sinDatos('Sin ventas en el período.')
        }
      </div>`,
    );

    lista.push(
      html`<div class="tarjeta" style="margin: 0">
        <div class="tarjeta-titulo"><h2>Ventas por categoría</h2></div>
        ${
          datos.por_categoria.length
            ? html`<div class="balance-medios balance-categorias">
                  <div class="grafico" style="height: 190px">
                    <canvas
                      id="g-categorias"
                      aria-label="Gráfico de ventas por categoría"
                      role="img"
                    ></canvas>
                  </div>
                  <table class="tabla tabla-compacta">
                    <thead>
                      <tr>
                        <th>Categoría</th>
                        <th class="num">Kilos</th>
                        <th class="num">Importe</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${datos.por_categoria.map(
                        (c, i) =>
                          html`<tr>
                            <td>
                              <span
                                class="muestra-cat"
                                style="background: ${colorCategoria(c.nombre, i)}"
                              ></span
                              >${c.nombre}
                            </td>
                            <td class="num">${c.gramos ? formatearKg(c.gramos) : '—'}</td>
                            <td class="num"><strong>${pesos(c.importe)}</strong></td>
                          </tr>`,
                      )}
                    </tbody>
                  </table>
                </div>
                <p class="ayuda-campo">Importes antes de descuentos.</p>`
            : sinDatos('Sin ventas en el período.')
        }
      </div>`,
    );

    lista.push(
      html`<div class="tarjeta" style="margin: 0">
        <div class="tarjeta-titulo"><h2>Lo más vendido</h2></div>
        ${
          datos.ranking.length
            ? html`<p class="descripcion">Los 8 productos que más plata dejaron.</p>
                <div class="grafico" style="height: 300px">
                  <canvas id="g-top" aria-label="Gráfico de los productos más vendidos" role="img"></canvas>
                </div>
                <details class="detalle-ranking">
                  <summary>Ver la lista completa (${datos.ranking.length})</summary>
                  <div class="tabla-envoltura" style="max-height: 320px">
                    <table class="tabla">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Producto</th>
                          <th class="num">Cantidad</th>
                          <th class="num">Importe</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${datos.ranking.map(
                          (r, i) =>
                            html`<tr>
                              <td>${i + 1}</td>
                              <td>${r.nombre}</td>
                              <td class="num">${cantidad(r.cantidad, r.unidad)}</td>
                              <td class="num">${pesos(r.importe)}</td>
                            </tr>`,
                        )}
                      </tbody>
                    </table>
                  </div>
                </details>`
            : sinDatos('Sin ventas en el período.')
        }
      </div>`,
    );

    lista.push(
      html`<div class="tarjeta" style="margin: 0">
        <div class="tarjeta-titulo"><h2>Ventas por medio de pago</h2></div>
        ${
          datos.por_medio.length
            ? html`<table class="tabla">
                <tbody>
                  ${datos.por_medio.map(
                    (m) =>
                      html`<tr>
                        <td>${m.nombre}</td>
                        <td class="num">
                          ${formatearPorcentaje(Math.round((m.total * 10000) / totalMedios))}
                        </td>
                        <td class="num"><strong>${pesos(m.total)}</strong></td>
                      </tr>`,
                  )}
                </tbody>
              </table>`
            : sinDatos('Sin ventas en el período.')
        }
      </div>`,
    );

    lista.push(
      html`<div class="tarjeta" style="margin: 0">
        <div class="tarjeta-titulo"><h2>Gastos por categoría</h2></div>
        ${
          datos.gastos_por_categoria.length
            ? html`<table class="tabla">
                <tbody>
                  ${datos.gastos_por_categoria.map(
                    (g) =>
                      html`<tr>
                        <td>${g.nombre}</td>
                        <td class="num">${pesos(g.total)}</td>
                      </tr>`,
                  )}
                </tbody>
              </table>`
            : sinDatos('Sin gastos en el período.')
        }
      </div>`,
    );

    return html`<div class="grilla grilla-2" style="margin-top: 16px">${lista}</div>`;
  }

  function render() {
    generacion += 1;
    destruirGraficos();
    const t = datos.totales;
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('chart-column')} Balance</h1>
          <div class="acciones">
            <button class="btn" id="exp-excel">${icono('file-spreadsheet')} Excel</button>
            <button class="btn" id="exp-pdf">${icono('file-down')} PDF</button>
            ${botonAyuda('Ganancia = ventas − mercadería comprada − gastos generales del período. La mercadería se anota en la pantalla Mercadería y los gastos en Gastos. La semana empieza el día configurado en Configuración.')}
          </div>
        </div>
        <div class="barra-herramientas">
          <div class="pestanias" role="tablist" style="margin: 0; border: none">
            ${[
              ['semana', 'Semana'],
              ['dia', 'Día'],
              ['rango', 'Rango de fechas'],
            ].map(
              ([id, txt]) =>
                html`<button role="tab" data-modo="${id}" aria-selected="${modo === id ? 'true' : 'false'}">
                  ${txt}
                </button>`,
            )}
          </div>
          ${
            modo === 'rango'
              ? html`<div class="campo">
                    <label for="b-desde">Desde</label
                    ><input id="b-desde" type="date" class="entrada" value="${rango.desde}" />
                  </div>
                  <div class="campo">
                    <label for="b-hasta">Hasta</label
                    ><input id="b-hasta" type="date" class="entrada" value="${rango.hasta}" />
                  </div>`
              : html`<div class="navegador-fecha">
                  <button
                    class="btn btn-icono"
                    id="b-ant"
                    aria-label="${modo === 'semana' ? 'Semana anterior' : 'Día anterior'}"
                  >
                    ${icono('chevron-left')}
                  </button>
                  <span class="rango" aria-live="polite"
                    >${modo === 'semana' ? `Semana del ${textoPeriodo()}` : `${DIAS[new Date(`${datos.desde}T12:00`).getDay()]} ${textoPeriodo()}`}</span
                  >
                  <button
                    class="btn btn-icono"
                    id="b-sig"
                    aria-label="${modo === 'semana' ? 'Semana siguiente' : 'Día siguiente'}"
                    ${datos.hasta >= estado.hoy ? html`disabled` : ''}
                  >
                    ${icono('chevron-right')}
                  </button>
                  <button class="btn btn-chico" id="b-hoy">Hoy</button>
                </div>`
          }
        </div>
        <div class="grilla grilla-4">
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('shopping-cart')} Ventas</div>
            <div class="kpi-valor">${pesos(t.ventas)}</div>
            ${variacion('ventas')}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('truck')} Mercadería comprada</div>
            <div class="kpi-valor">${pesos(t.compras)}</div>
            ${variacion('compras', true)}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('receipt')} Gastos</div>
            <div class="kpi-valor">${pesos(t.gastos)}</div>
            ${variacion('gastos', true)}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('piggy-bank')} Ganancia</div>
            <div class="kpi-valor ${t.resultado_neto < 0 ? 'baja' : 'sube'}">${pesos(t.resultado_neto)}</div>
            ${variacion('resultado_neto')}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('scale')} Kilos vendidos</div>
            <div class="kpi-valor">${formatearKg(t.kg_vendidos)}</div>
            ${variacion('kg_vendidos')}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('list')} Cantidad de ventas</div>
            <div class="kpi-valor">${t.cantidad_ventas}</div>
            ${variacion('cantidad_ventas')}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('calculator')} Ticket promedio</div>
            <div class="kpi-valor">${pesos(t.ticket_promedio)}</div>
            ${variacion('ticket_promedio')}
          </div>
        </div>
        ${
          datos.anuladas.cantidad
            ? html`<p class="descripcion" style="margin-top: 10px">
                ${icono('info')} Ventas anuladas: ${datos.anuladas.cantidad} (${pesos(datos.anuladas.total)}).
              </p>`
            : ''
        }
        ${
          datos.fiscal?.por_tipo?.length
            ? html`<div class="tarjeta">
                <div class="tarjeta-titulo"><h2>${icono('file-text')} Comprobantes emitidos</h2></div>
                <p class="descripcion">
                  Neto, IVA y total por tipo de comprobante. Las notas de crédito restan.
                </p>
                <div class="tabla-envoltura">
                  <table class="tabla">
                    <thead>
                      <tr>
                        <th>Comprobante</th>
                        <th class="num">Cantidad</th>
                        <th class="num">Neto</th>
                        <th class="num">IVA</th>
                        <th class="num">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${datos.fiscal.por_tipo.map(
                        (t) =>
                          html`<tr>
                            <td>${t.nombre}</td>
                            <td class="num">${t.cantidad}</td>
                            <td class="num">${pesos(t.neto)}</td>
                            <td class="num">${pesos(t.iva)}</td>
                            <td class="num">${pesos(t.total)}</td>
                          </tr>`,
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colspan="2">Total</td>
                        <td class="num">${pesos(datos.fiscal.totales.neto)}</td>
                        <td class="num">${pesos(datos.fiscal.totales.iva)}</td>
                        <td class="num">${pesos(datos.fiscal.totales.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>`
            : ''
        }
        ${tarjetas()}`,
    );
    $$('[data-modo]', contenedor).forEach((b) =>
      b.addEventListener('click', () => {
        modo = b.dataset.modo;
        recargar();
      }),
    );
    const paso = modo === 'semana' ? 7 : 1;
    $('#b-ant', contenedor)?.addEventListener('click', () => {
      fechaRef = sumarDiasLocal(modo === 'semana' ? datos.desde : fechaRef, -paso);
      recargar();
    });
    $('#b-sig', contenedor)?.addEventListener('click', () => {
      fechaRef = sumarDiasLocal(modo === 'semana' ? datos.desde : fechaRef, paso);
      recargar();
    });
    $('#b-hoy', contenedor)?.addEventListener('click', () => {
      fechaRef = estado.hoy;
      recargar();
    });
    for (const id of ['b-desde', 'b-hasta']) {
      $(`#${id}`, contenedor)?.addEventListener('change', (e) => {
        rango[id === 'b-desde' ? 'desde' : 'hasta'] = e.target.value;
        recargar();
      });
    }
    $('#exp-excel', contenedor).addEventListener('click', excel);
    $('#exp-pdf', contenedor).addEventListener('click', pdf);
    dibujarGraficos();
  }

  async function recargar() {
    try {
      await cargar();
      render();
    } catch (e) {
      mostrarError(e);
    }
  }

  function colores() {
    const css = getComputedStyle(document.documentElement);
    return {
      acento: css.getPropertyValue('--acento').trim(),
      texto: css.getPropertyValue('--texto-suave').trim(),
      borde: css.getPropertyValue('--borde').trim(),
    };
  }

  /** Color con transparencia a partir de un #rrggbb (si no es hexadecimal se devuelve igual). */
  function conAlfa(color, alfa) {
    const m = /^#([0-9a-f]{6})$/i.exec(color);
    if (!m) return color;
    const n = parseInt(m[1], 16);
    return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alfa})`;
  }

  /** Ventas del período inmediatamente anterior y de igual duración, para compararlo con el actual. */
  function cargarPeriodoAnterior() {
    const dias = diasEntre(datos.desde, datos.hasta);
    const hasta = sumarDiasLocal(datos.desde, -1);
    const desde = sumarDiasLocal(datos.desde, -dias);
    return get(`/balance/rango?desde=${desde}&hasta=${hasta}`);
  }

  async function dibujarGraficos() {
    const generacionActual = generacion;
    try {
      await cargarScript('/vendor/chart.umd.min.js');
    } catch (e) {
      return mostrarError(e);
    }
    let anterior = null;
    if ($('#g-dias', contenedor)) anterior = await cargarPeriodoAnterior().catch(() => null);
    // Si mientras tanto se cambió de período, estos lienzos ya no existen: no se dibuja nada.
    if (generacionActual !== generacion) return;

    const Chart = window.Chart;
    const c = colores();
    Chart.defaults.color = c.texto;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.animation = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? false
      : { duration: 300 };
    const pesosEje = { callback: (v) => `$ ${Number(v).toLocaleString('es-AR')}` };

    // 1) Ventas por día, comparadas con el período anterior
    const lienzoDias = $('#g-dias', contenedor);
    if (lienzoDias) {
      const nombreAnterior = modo === 'semana' ? 'Semana anterior' : 'Período anterior';
      const conAnterior = anterior?.por_dia.some((d) => d.ventas > 0);
      const datasets = [
        {
          type: 'bar',
          label: 'Ventas',
          data: datos.por_dia.map((d) => d.ventas / 100),
          backgroundColor: c.acento,
          borderRadius: 6,
          order: 2,
        },
      ];
      if (conAnterior) {
        datasets.push({
          type: 'line',
          label: nombreAnterior,
          data: datos.por_dia.map((_, i) => (anterior.por_dia[i]?.ventas ?? 0) / 100),
          borderColor: c.texto,
          backgroundColor: c.texto,
          borderDash: [6, 4],
          borderWidth: 2,
          pointRadius: 3,
          tension: 0.25,
          order: 1,
        });
      }
      graficos.push(
        new Chart(lienzoDias, {
          data: {
            labels: datos.por_dia.map((d) =>
              datos.por_dia.length <= 7
                ? `${DIAS[new Date(`${d.dia}T12:00`).getDay()]} ${d.dia.slice(8)}`
                : `${d.dia.slice(8)}/${d.dia.slice(5, 7)}`,
            ),
            datasets,
          },
          options: {
            maintainAspectRatio: false,
            plugins: {
              legend: { display: conAnterior, position: 'bottom' },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    const texto = `${ctx.dataset.label}: ${pesos(Math.round(ctx.parsed.y * 100))}`;
                    const previo = ctx.dataset.type === 'line' ? anterior.por_dia[ctx.dataIndex] : null;
                    return previo ? `${texto} (${fecha(previo.dia)})` : texto;
                  },
                },
              },
            },
            scales: {
              y: { beginAtZero: true, grid: { color: c.borde }, ticks: pesosEje },
              x: { grid: { display: false } },
            },
          },
        }),
      );
    }

    // 2) Ventas por hora del día (la hora más fuerte se destaca)
    const lienzoHoras = $('#g-horas', contenedor);
    if (lienzoHoras) {
      const pico = horaPico();
      const porHora = new Map(datos.por_hora.map((h) => [h.hora, h]));
      const primera = Math.min(...datos.por_hora.map((h) => h.hora));
      const ultima = Math.max(...datos.por_hora.map((h) => h.hora));
      const horas = Array.from({ length: ultima - primera + 1 }, (_, i) => primera + i);
      graficos.push(
        new Chart(lienzoHoras, {
          type: 'bar',
          data: {
            labels: horas.map((h) => `${h} h`),
            datasets: [
              {
                label: 'Ventas',
                data: horas.map((h) => (porHora.get(h)?.total ?? 0) / 100),
                backgroundColor: horas.map((h) => (h === pico.hora ? c.acento : conAlfa(c.acento, 0.4))),
                borderRadius: 5,
              },
            ],
          },
          options: {
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  title: (items) => `De ${horas[items[0].dataIndex]} a ${horas[items[0].dataIndex] + 1} hs`,
                  label: (ctx) => {
                    const n = porHora.get(horas[ctx.dataIndex])?.cantidad ?? 0;
                    return `${pesos(Math.round(ctx.parsed.y * 100))} · ${n} ${n === 1 ? 'venta' : 'ventas'}`;
                  },
                },
              },
            },
            scales: {
              y: { beginAtZero: true, grid: { color: c.borde }, ticks: pesosEje },
              x: { grid: { display: false } },
            },
          },
        }),
      );
    }

    // 3) Ventas por categoría
    const lienzoCategorias = $('#g-categorias', contenedor);
    if (lienzoCategorias) {
      const suma = datos.por_categoria.reduce((s, x) => s + x.importe, 0);
      graficos.push(
        new Chart(lienzoCategorias, {
          type: 'doughnut',
          data: {
            labels: datos.por_categoria.map((x) => x.nombre),
            datasets: [
              {
                data: datos.por_categoria.map((x) => x.importe / 100),
                backgroundColor: datos.por_categoria.map((x, i) => colorCategoria(x.nombre, i)),
                borderWidth: 0,
              },
            ],
          },
          options: {
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    const x = datos.por_categoria[ctx.dataIndex];
                    const parte = formatearPorcentaje(Math.round((x.importe * 10000) / suma));
                    return `${x.nombre}: ${pesos(x.importe)} (${parte})${x.gramos ? ` · ${formatearKg(x.gramos)}` : ''}`;
                  },
                },
              },
            },
          },
        }),
      );
    }

    // 4) Los 8 productos que más plata dejaron
    const lienzoTop = $('#g-top', contenedor);
    if (lienzoTop) {
      const top = datos.ranking.slice(0, 8);
      graficos.push(
        new Chart(lienzoTop, {
          type: 'bar',
          data: {
            labels: top.map((r) => r.nombre),
            datasets: [
              {
                label: 'Importe',
                data: top.map((r) => r.importe / 100),
                backgroundColor: c.acento,
                borderRadius: 5,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    const r = top[ctx.dataIndex];
                    return `${pesos(r.importe)} · ${cantidad(r.cantidad, r.unidad)}`;
                  },
                },
              },
            },
            scales: {
              x: {
                beginAtZero: true,
                grid: { color: c.borde },
                ticks: { ...pesosEje, maxTicksLimit: 5, maxRotation: 0 },
              },
              y: { grid: { display: false } },
            },
          },
        }),
      );
    }
  }

  function destruirGraficos() {
    while (graficos.length) graficos.pop().destroy();
  }

  const nombreArchivo = (ext) => `balance-${datos.desde}-a-${datos.hasta}.${ext}`;

  async function excel() {
    const t = datos.totales;
    try {
      await exportarExcel(nombreArchivo('xlsx'), [
        {
          nombre: 'Resumen',
          filas: [
            { concepto: 'Ventas', importe: t.ventas / 100 },
            { concepto: 'Mercadería comprada', importe: t.compras / 100 },
            { concepto: 'Gastos', importe: t.gastos / 100 },
            { concepto: 'Ganancia', importe: t.resultado_neto / 100 },
            { concepto: 'Cantidad de ventas', importe: t.cantidad_ventas },
            { concepto: 'Kilos vendidos', importe: t.kg_vendidos / 1000 },
          ],
        },
        {
          nombre: 'Por día',
          filas: datos.por_dia.map((d) => ({
            dia: d.dia,
            ventas: d.ventas / 100,
            cantidad: d.cantidad,
            gastos: d.gastos / 100,
          })),
        },
        {
          nombre: 'Por medio de pago',
          filas: datos.por_medio.map((m) => ({ medio: m.nombre, total: m.total / 100 })),
        },
        {
          nombre: 'Ranking',
          filas: datos.ranking.map((r) => ({
            producto: r.nombre,
            cantidad: r.unidad === 'kg' ? r.cantidad / 1000 : r.cantidad,
            unidad: r.unidad,
            importe: r.importe / 100,
          })),
        },
        {
          nombre: 'Gastos',
          filas: datos.gastos_por_categoria.map((g) => ({ categoria: g.nombre, total: g.total / 100 })),
        },
      ]);
    } catch (e) {
      mostrarError(e);
    }
  }

  async function pdf() {
    const t = datos.totales;
    try {
      await exportarPdf(nombreArchivo('pdf'), {
        titulo: `Balance ${modo === 'semana' ? 'semanal' : modo === 'dia' ? 'diario' : 'por rango'}`,
        subtitulo: `Período: ${textoPeriodo()}`,
        secciones: [
          {
            titulo: 'Resumen',
            columnas: ['Concepto', 'Importe'],
            alinearDerecha: [1],
            filas: [
              ['Ventas', pesos(t.ventas)],
              ['Mercadería comprada', pesos(t.compras)],
              ['Gastos', pesos(t.gastos)],
              ['Ganancia', pesos(t.resultado_neto)],
              ['Cantidad de ventas', String(t.cantidad_ventas)],
              ['Kilos vendidos', formatearKg(t.kg_vendidos)],
            ],
          },
          {
            titulo: 'Ventas por medio de pago',
            columnas: ['Medio', 'Total'],
            alinearDerecha: [1],
            filas: datos.por_medio.map((m) => [m.nombre, pesos(m.total)]),
          },
          {
            titulo: 'Ventas por día',
            columnas: ['Día', 'Ventas', 'Cantidad', 'Gastos'],
            alinearDerecha: [1, 2, 3],
            filas: datos.por_dia.map((d) => [
              fecha(d.dia),
              pesos(d.ventas),
              String(d.cantidad),
              pesos(d.gastos),
            ]),
          },
          {
            titulo: 'Productos más vendidos',
            columnas: ['Producto', 'Cantidad', 'Importe'],
            alinearDerecha: [1, 2],
            filas: datos.ranking.map((r) => [r.nombre, cantidad(r.cantidad, r.unidad), pesos(r.importe)]),
          },
          {
            titulo: 'Gastos por categoría',
            columnas: ['Categoría', 'Total'],
            alinearDerecha: [1],
            filas: datos.gastos_por_categoria.map((g) => [g.nombre, pesos(g.total)]),
          },
        ],
      });
    } catch (e) {
      mostrarError(e);
    }
  }

  // El balance muestra lo que se gana: solo se abre con el PIN del dueño (el mismo de Configuración).
  async function iniciar() {
    try {
      await cargar();
      render();
    } catch (e) {
      if (!e.cancelado && e.codigo !== 'PIN_REQUERIDO') throw e;
      pintar(
        contenedor,
        html`<div class="encabezado"><h1>${icono('chart-column')} Balance</h1></div>
          <div class="caja-cerrada">
            <div class="tarjeta">
              <div class="vacio-icono">${icono('lock')}</div>
              <h2>Balance protegido</h2>
              <p class="descripcion">
                Para ver las ventas, los gastos y la ganancia hace falta el PIN del dueño (el mismo de
                Configuración).
              </p>
              <button class="btn btn-primario btn-grande" id="b-desbloquear">
                ${icono('lock-open')} Ingresar PIN
              </button>
            </div>
          </div>`,
      );
      $('#b-desbloquear', contenedor).addEventListener('click', iniciar);
    }
  }
  await iniciar();
  return { desmontar: destruirGraficos };
}
