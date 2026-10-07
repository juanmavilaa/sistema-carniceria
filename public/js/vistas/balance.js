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

export async function montar(contenedor) {
  let modo = 'semana';
  let fechaRef = estado.hoy;
  let rango = { desde: sumarDiasLocal(estado.hoy, -29), hasta: estado.hoy };
  let datos = null;
  const graficos = [];

  async function cargar() {
    if (modo === 'semana') datos = await get(`/balance/semana?fecha=${fechaRef}`);
    else if (modo === 'dia') datos = await get(`/balance/dia?fecha=${fechaRef}`);
    else datos = await get(`/balance/rango?desde=${rango.desde}&hasta=${rango.hasta}`);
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

  function render() {
    destruirGraficos();
    const t = datos.totales;
    pintar(
      contenedor,
      html`<div class="encabezado">
          <h1>${icono('chart-column')} Balance</h1>
          <div class="acciones">
            <button class="btn" id="exp-excel">${icono('file-spreadsheet')} Excel</button>
            <button class="btn" id="exp-pdf">${icono('file-down')} PDF</button>
            ${botonAyuda('Resultado neto = ventas − compras − gastos (lo que ganaste según lo comprado en el período). Flujo de caja = ventas − pagos a proveedores − gastos (lo que efectivamente entró y salió). La semana empieza el día configurado en Configuración.')}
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
            <div class="kpi-etiqueta">${icono('truck')} Compras</div>
            <div class="kpi-valor">${pesos(t.compras)}</div>
            ${variacion('compras', true)}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('receipt')} Gastos</div>
            <div class="kpi-valor">${pesos(t.gastos)}</div>
            ${variacion('gastos', true)}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('piggy-bank')} Resultado neto</div>
            <div class="kpi-valor ${t.resultado_neto < 0 ? 'baja' : 'sube'}">${pesos(t.resultado_neto)}</div>
            ${variacion('resultado_neto')}
          </div>
          <div class="kpi">
            <div class="kpi-etiqueta">${icono('wallet')} Flujo de caja</div>
            <div class="kpi-valor">${pesos(t.flujo_caja)}</div>
            <div class="kpi-pie">Pagos a proveedores: ${pesos(t.pagos_proveedores)}</div>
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
          datos.margen_estimado?.importe_con_costo
            ? html`<p class="descripcion" style="margin-top: 10px">
                ${icono('info')} Ganancia bruta estimada sobre productos con costo cargado:
                <strong>${pesos(datos.margen_estimado.ganancia_bruta)}</strong> (vendido
                ${pesos(datos.margen_estimado.importe_con_costo)}, costo
                ${pesos(datos.margen_estimado.costo)}).
                ${datos.anuladas.cantidad ? ` Ventas anuladas: ${datos.anuladas.cantidad} (${pesos(datos.anuladas.total)}).` : ''}
              </p>`
            : ''
        }
        <div class="grilla grilla-2" style="margin-top: 16px">
          <div class="tarjeta" style="margin: 0">
            <div class="tarjeta-titulo"><h2>Ventas y gastos por día</h2></div>
            <div class="grafico">
              <canvas id="g-dias" aria-label="Gráfico de ventas y gastos por día" role="img"></canvas>
            </div>
          </div>
          <div class="tarjeta" style="margin: 0">
            <div class="tarjeta-titulo"><h2>Ventas por medio de pago</h2></div>
            ${
              datos.por_medio.length
                ? html`<div class="grilla" style="grid-template-columns: 1fr 1fr; align-items: center">
                    <div class="grafico" style="height: 220px">
                      <canvas
                        id="g-medios"
                        aria-label="Gráfico de ventas por medio de pago"
                        role="img"
                      ></canvas>
                    </div>
                    <table class="tabla">
                      <tbody>
                        ${datos.por_medio.map(
                          (m) =>
                            html`<tr>
                              <td>${m.nombre}</td>
                              <td class="num"><strong>${pesos(m.total)}</strong></td>
                            </tr>`,
                        )}
                      </tbody>
                    </table>
                  </div>`
                : html`<p class="descripcion">Sin ventas en el período.</p>`
            }
          </div>
        </div>
        <div class="grilla grilla-2" style="margin-top: 16px">
          <div class="tarjeta" style="margin: 0">
            <div class="tarjeta-titulo"><h2>Productos más vendidos</h2></div>
            ${
              datos.ranking.length
                ? html`<div class="tabla-envoltura" style="max-height: 360px">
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
                  </div>`
                : html`<p class="descripcion">Sin ventas en el período.</p>`
            }
          </div>
          <div class="tarjeta" style="margin: 0">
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
                : html`<p class="descripcion">Sin gastos en el período.</p>`
            }
          </div>
        </div>`,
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
      aviso: css.getPropertyValue('--aviso').trim(),
      paleta: ['#b4232a', '#1e4fbf', '#157a3c', '#b45309', '#7c3aed', '#0e7490', '#be185d', '#4d7c0f'],
    };
  }

  async function dibujarGraficos() {
    try {
      await cargarScript('/vendor/chart.umd.min.js');
    } catch (e) {
      return mostrarError(e);
    }
    const Chart = window.Chart;
    const c = colores();
    Chart.defaults.color = c.texto;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.animation = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? false
      : { duration: 300 };
    const lienzoDias = $('#g-dias', contenedor);
    if (lienzoDias) {
      graficos.push(
        new Chart(lienzoDias, {
          type: 'bar',
          data: {
            labels: datos.por_dia.map((d) =>
              datos.por_dia.length <= 7
                ? `${DIAS[new Date(`${d.dia}T12:00`).getDay()]} ${d.dia.slice(8)}`
                : `${d.dia.slice(8)}/${d.dia.slice(5, 7)}`,
            ),
            datasets: [
              {
                label: 'Ventas',
                data: datos.por_dia.map((d) => d.ventas / 100),
                backgroundColor: c.acento,
                borderRadius: 6,
              },
              {
                label: 'Gastos',
                data: datos.por_dia.map((d) => d.gastos / 100),
                backgroundColor: c.aviso,
                borderRadius: 6,
              },
            ],
          },
          options: {
            maintainAspectRatio: false,
            plugins: {
              tooltip: {
                callbacks: {
                  label: (ctx) => `${ctx.dataset.label}: ${pesos(Math.round(ctx.parsed.y * 100))}`,
                },
              },
            },
            scales: {
              y: {
                grid: { color: c.borde },
                ticks: { callback: (v) => `$ ${Number(v).toLocaleString('es-AR')}` },
              },
              x: { grid: { display: false } },
            },
          },
        }),
      );
    }
    const lienzoMedios = $('#g-medios', contenedor);
    if (lienzoMedios) {
      graficos.push(
        new Chart(lienzoMedios, {
          type: 'doughnut',
          data: {
            labels: datos.por_medio.map((m) => m.nombre),
            datasets: [
              { data: datos.por_medio.map((m) => m.total / 100), backgroundColor: c.paleta, borderWidth: 0 },
            ],
          },
          options: {
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'bottom' },
              tooltip: {
                callbacks: { label: (ctx) => `${ctx.label}: ${pesos(Math.round(ctx.parsed * 100))}` },
              },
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
            { concepto: 'Compras', importe: t.compras / 100 },
            { concepto: 'Pagos a proveedores', importe: t.pagos_proveedores / 100 },
            { concepto: 'Gastos', importe: t.gastos / 100 },
            { concepto: 'Resultado neto', importe: t.resultado_neto / 100 },
            { concepto: 'Flujo de caja', importe: t.flujo_caja / 100 },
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
              ['Compras', pesos(t.compras)],
              ['Pagos a proveedores', pesos(t.pagos_proveedores)],
              ['Gastos', pesos(t.gastos)],
              ['Resultado neto', pesos(t.resultado_neto)],
              ['Flujo de caja', pesos(t.flujo_caja)],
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

  await cargar();
  render();
  return { desmontar: destruirGraficos };
}
