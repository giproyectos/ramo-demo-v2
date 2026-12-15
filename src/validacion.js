// Validación de los valores que entran (pantalla, carga de archivo y servidor). Módulo puro, sin DOM.
// Una sola fuente de verdad: lo que aquí no pasa, no se guarda en ninguna parte.
export const MAX_VALOR = 1e8;          // tope duro: ninguna cantidad de la planta llega a cien millones
export const MAX_TURNOS = 6;           // turnos por día y línea (configurable por quien llame)
export const FACTOR_RARO = 10;         // aviso si un valor supera 10 veces el máximo de sus vecinos
export const VENTANA = 28;             // días vecinos que se miran

const finito = (v) => typeof v === 'number' && Number.isFinite(v);

// Lee un número escrito a mano con la convención de Colombia (1.250 = mil doscientos cincuenta; 1,5 = uno y medio).
// `negativo`: acepta un signo menos al inicio (el inventario negativo es lo que quedó sin cubrir). Devuelve null si no se entiende.
export function leerNumero(texto, { negativo = false } = {}) {
  if (typeof texto === 'number') return finito(texto) && (negativo || texto >= 0) ? texto : null;
  let s = String(texto ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  let signo = 1;
  if (s[0] === '-') { if (!negativo) return null; signo = -1; s = s.slice(1); }
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
  let out;
  if (dots && commas) {
    const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.', th = dec === ',' ? '.' : ',';
    if ((s.match(dec === ',' ? /,/g : /\./g) || []).length > 1) return null;
    out = s.split(th).join('').replace(dec, '.');
  } else if (commas) {
    if (commas > 1 || /^\d{1,3},\d{3}$/.test(s)) return null;
    out = s.replace(',', '.');
  } else if (dots) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) out = s.replace(/\./g, '');
    else if (dots > 1) return null;
    else out = s;
  } else out = s;
  const n = Number(out);
  return Number.isFinite(n) ? signo * n : null;
}

// Cada tipo de valor con su regla. Devuelve { ok } o { ok:false, motivo } con un mensaje que se puede mostrar tal cual.
export function validarValor(tipo, v, { maxTurnos = MAX_TURNOS } = {}) {
  const no = (motivo) => ({ ok: false, motivo });
  switch (tipo) {
    case 'necesidad': case 'orden':
      if (!finito(v)) return no('Escribe un número.');
      if (v < 0) return no(tipo === 'orden' ? 'La cantidad no puede ser negativa.' : 'La necesidad no puede ser negativa.');
      if (v > MAX_VALOR) return no('Ese valor es demasiado grande (más de cien millones). Revisa que no sobre un cero.');
      return { ok: true };
    case 'inventario': // puede ser negativo: es lo que quedó sin cubrir la semana anterior
      if (!finito(v)) return no('Escribe un número.');
      if (Math.abs(v) > MAX_VALOR) return no('Ese valor es demasiado grande (más de cien millones). Revisa que no sobre un cero.');
      return { ok: true };
    case 'ritmo': // vacío = sin ritmo
      if (v == null) return { ok: true };
      if (!finito(v) || v <= 0) return no('El ritmo debe ser un número mayor que cero (o déjalo vacío si no se conoce).');
      if (v > MAX_VALOR) return no('Ese ritmo es demasiado grande.');
      return { ok: true };
    case 'turnos':
      if (!Number.isInteger(v) || v < 0 || v > maxTurnos) return no(`Los turnos son un número entero entre 0 y ${maxTurnos}.`);
      return { ok: true };
    case 'factor':
      if (!finito(v) || v <= 0 || v > 1e6) return no('El factor debe ser un número mayor que cero.');
      return { ok: true };
    case 'prioridad':
      if (!Number.isInteger(v) || v < 1 || v > 999) return no('La prioridad es un número entero desde 1.');
      return { ok: true };
    case 'costo':
      if (!finito(v) || v < 0 || v > 1e6) return no('El peso debe ser un número mayor o igual a cero.');
      return { ok: true };
    case 'horas': // horas de una parada o de una extensión
      if (!finito(v) || v <= 0 || v > 24) return no('Las horas van de más de 0 a 24.');
      return { ok: true };
    case 'delta': // ajuste de cantidad
      if (!finito(v)) return no('Escribe un número.');
      if (Math.abs(v) > MAX_VALOR) return no('Ese ajuste es demasiado grande (más de cien millones).');
      return { ok: true };
    case 'cobertura': // días de cobertura o de periodo del stock objetivo
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 365 || Math.abs(v * 10 - Math.round(v * 10)) > 1e-9) return no('Los días van de 0 a 365 (con una decimal como máximo).');
      return { ok: true };
    case 'fecha': return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? { ok: true } : no('Fecha no válida.');
    default: return no(`Tipo de valor desconocido: ${tipo}`);
  }
}

// ¿Es un valor sospechoso frente a sus vecinos? Aviso, no bloqueo. `serie` es la lista de valores del mismo producto y flujo; `i` la posición editada.
export function plausibilidad(serie, i, v, { factor = FACTOR_RARO, ventana = VENTANA } = {}) {
  const vecinos = [];
  for (let k = Math.max(0, i - ventana / 2); k <= Math.min(serie.length - 1, i + ventana / 2); k++) if (k !== i && finito(serie[k])) vecinos.push(Math.abs(serie[k]));
  const max = vecinos.length ? Math.max(...vecinos) : 0;
  if (!(max > 0) || !finito(v)) return { raro: false, max, veces: 0 };
  const veces = Math.abs(v) / max;
  return { raro: veces > factor, max, veces: Math.round(veces) };
}

// Revisa una configuración completa (la usa el servidor antes de guardar y la carga de archivo antes de aplicar). Devuelve la lista de problemas.
export function validarCfg(cfg, { maxTurnos = MAX_TURNOS } = {}) {
  const errs = [], push = (m) => errs.length < 20 && errs.push(m);
  if (!cfg || typeof cfg !== 'object') return ['La configuración no es válida.'];
  for (const [pid, dias] of Object.entries(cfg.need || {}))
    for (const [d, fl] of Object.entries(dias || {}))
      for (const [f, v] of Object.entries(fl || {})) { const r = validarValor('necesidad', v); if (!r.ok) push(`Necesidad de ${pid}, ${d}, ${f}: ${r.motivo}`); }
  for (const [pid, v] of Object.entries(cfg.inventory || {})) { const r = validarValor('inventario', v); if (!r.ok) push(`Inventario de ${pid}: ${r.motivo}`); }
  for (const [pid, lista] of Object.entries(cfg.orders || {}))
    for (const o of lista || []) { const r = validarValor('orden', o?.qty); if (!r.ok) push(`Orden de ${pid} (${o?.date}): ${r.motivo}`); }
  for (const [lid, l] of Object.entries(cfg.lines || {})) {
    const r = validarValor('ritmo', l.ritmo ?? null); if (!r.ok) push(`Ritmo de ${lid}: ${r.motivo}`);
    (l.turnos || []).forEach((t) => { const q = validarValor('turnos', t, { maxTurnos }); if (!q.ok) push(`Turnos de ${lid}: ${q.motivo}`); });
  }
  for (const [lid, dias] of Object.entries(cfg.turnosByDate || {}))
    for (const [d, t] of Object.entries(dias || {})) { const q = validarValor('turnos', t, { maxTurnos }); if (!q.ok) push(`Turnos de ${lid} el ${d}: ${q.motivo}`); }
  for (const p of cfg.products || []) {
    const f = validarValor('factor', p.factor); if (!f.ok) push(`Factor de ${p.id}: ${f.motivo}`);
    const q = validarValor('prioridad', p.prioridad); if (!q.ok) push(`Prioridad de ${p.id}: ${q.motivo}`);
  }
  for (const e of cfg.calendar || []) if (e.horas != null) { const r = validarValor('horas', e.horas); if (!r.ok) push(`Calendario ${e.date}: ${r.motivo}`); }
  for (const [k, a] of Object.entries(cfg.adjustments || {})) { const r = validarValor('delta', a?.delta); if (!r.ok) push(`Ajuste ${k}: ${r.motivo}`); }
  for (const [pid, st] of Object.entries(cfg.stock || {})) for (const v of [st?.default, ...Object.values(st?.weeks || {})]) { const r = validarStock(v); if (!r.ok) push(`Stock objetivo de ${pid}: ${r.motivo}`); }
  for (const [k, v] of Object.entries(cfg.costos || {})) { const r = validarValor('costo', v); if (!r.ok) push(`Peso «${k}»: ${r.motivo}`); }
  return errs;
}

function validarStock(v) {
  if (!v) return { ok: true };
  if (v.cantidad != null) { const r = validarValor('necesidad', v.cantidad); if (!r.ok) return r; }
  for (const k of ['diasPeriodo', 'diasTotales', 'diasCobertura']) if (v[k] != null) { const r = validarValor('cobertura', v[k]); if (!r.ok) return r; }
  if (v.nPeriodos != null && (!Number.isInteger(v.nPeriodos) || v.nPeriodos < 1 || v.nPeriodos > 13)) return { ok: false, motivo: 'El número de periodos va de 1 a 13 (entero).' };
  if (v.origen != null && !['manual', 'necesidad'].includes(v.origen)) return { ok: false, motivo: 'Origen de los periodos no válido.' };
  return { ok: true };
}

// Una operación del borrador antes de entrar a él.
export function validarOp(op, cfg) {
  switch (op.t) {
    case 'need': return validarValor('necesidad', op.val);
    case 'inventory': return validarValor('inventario', op.val);
    case 'orderAdd': case 'orderSet': return validarValor('orden', op.qty);
    case 'turnos': return validarValor('turnos', op.turnos);
    case 'param': return op.what === 'ritmo' ? validarValor('ritmo', op.val) : op.what === 'factor' ? validarValor('factor', op.val) : validarValor('prioridad', op.val);
    case 'cal': return op.entry?.horas != null ? validarValor('horas', op.entry.horas) : { ok: true };
    case 'adjust': return validarValor('delta', op.delta);
    case 'stock': return validarStock(op.val);
    default: return { ok: true };
  }
}
