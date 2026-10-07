const dos = (n) => String(n).padStart(2, '0');

/** Convierte un Date a texto local 'YYYY-MM-DD HH:MM:SS'. */
export function aTextoLocal(fecha) {
  return (
    `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())} ` +
    `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}`
  );
}

/** Fecha local 'YYYY-MM-DD'. */
export function aFechaLocal(fecha) {
  return aTextoLocal(fecha).slice(0, 10);
}

/** Suma días a una fecha 'YYYY-MM-DD' y devuelve 'YYYY-MM-DD'. */
export function sumarDias(fechaTexto, dias) {
  const [a, m, d] = fechaTexto.split('-').map(Number);
  const f = new Date(a, m - 1, d + dias, 12);
  return aFechaLocal(f);
}

/** Día de la semana (0 domingo … 6 sábado) de una fecha 'YYYY-MM-DD'. */
export function diaSemana(fechaTexto) {
  const [a, m, d] = fechaTexto.split('-').map(Number);
  return new Date(a, m - 1, d, 12).getDay();
}

/** Primer día de la semana que contiene la fecha, según el día de inicio configurado (0..6). */
export function inicioSemana(fechaTexto, diaInicio) {
  const atras = (diaSemana(fechaTexto) - diaInicio + 7) % 7;
  return sumarDias(fechaTexto, -atras);
}

export function esFechaValida(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [a, m, d] = texto.split('-').map(Number);
  const f = new Date(a, m - 1, d, 12);
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d;
}
