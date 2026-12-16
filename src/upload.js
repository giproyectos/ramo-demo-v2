// Lectura y validación del archivo de carga. Sin DOM ni librerías: recibe las filas ya extraídas del Excel.
import { MAX_VALOR, leerNumero, validarValor, validarCfg } from './validacion.js';
import { DIAS, DIAS_LARGO, wd, diffDays, addDays, fmt } from './engine.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dshort = (d) => `${+d.slice(8)} ${MESES[+d.slice(5, 7) - 1]}`;
const N = fmt.n;
const FLUJOS = ['cedi', 'hd', 'export', 'innov'];
const clone = (o) => JSON.parse(JSON.stringify(o));

// Cantidad ≥ 0. Un número de Excel se usa tal cual. En texto se acepta la convención de Colombia
// (1.500 = mil quinientos; 1,5 = uno y medio) y el punto decimal (812.5). Lo ambiguo (1,500) se rechaza.
export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null;
  if (v == null) return null;
  const s = String(v).trim().replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
  let out;
  if (dots && commas) {
    const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.', th = dec === ',' ? '.' : ',';
    if ((s.match(dec === ',' ? /,/g : /\./g) || []).length > 1) return null;
    out = s.split(th).join('').replace(dec, '.');
  } else if (commas) {
    if (commas > 1 || /^\d{1,3},\d{3}$/.test(s)) return null; // «1,500» puede ser mil quinientos o 1,5
    out = s.replace(',', '.');
  } else if (dots) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) out = s.replace(/\./g, '');
    else if (dots > 1) return null;
    else out = s;
  } else out = s;
  const n = Number(out);
  return Number.isFinite(n) ? n : null;
}

// Fecha ISO (yyyy-mm-dd). Acepta texto ISO, dd/mm/aaaa, número de serie de Excel y Date.
export function parseDate(v) {
  let s = null;
  if (v instanceof Date) s = isNaN(v) ? null : v.toISOString().slice(0, 10);
  else if (typeof v === 'number') s = v > 20000 && v < 80000 ? new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10) : null;
  else if (v != null) {
    const t = String(v).trim();
    let m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t))) s = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) s = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (!s) return null;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : null;
}

// sheets: { necesidad, inventario_y_ordenes, ritmos_y_turnos, calendario } (cada una, lista de filas o null)
export function parseUpload(sheets, cfg) {
  const errors = [], avisos = [], diff = [], missing = new Set(), c = clone(cfg);
  const H = cfg.nWeeks * 7, last = addDays(cfg.startDate, H - 1);
  const inHorizon = (d) => { const k = diffDays(cfg.startDate, d); return k >= 0 && k < H; };
  const outside = {};
  const noteOutside = (hoja) => { outside[hoja] = (outside[hoja] || 0) + 1; };
  const resolve = (x) => { const k = String(x ?? '').trim().toLowerCase(); return c.products.find((p) => p.id.toLowerCase() === k || p.nombre.toLowerCase() === k); };
  const qty = (v, hoja, fila) => { const n = parseNum(v); if (n == null) errors.push(`Hoja ${hoja}, fila ${fila}: cantidad «${v}» no válida o ambigua (usa un número, con coma o punto decimal)`); if (n != null && n > MAX_VALOR) { errors.push(`Hoja ${hoja}, fila ${fila}: cantidad «${v}» demasiado grande (más de cien millones); revisa que no sobre un cero`); return null; } return n; };
  const date = (v, hoja, fila) => { const d = parseDate(v); if (!d) errors.push(`Hoja ${hoja}, fila ${fila}: fecha «${v}» no válida (usa aaaa-mm-dd o dd/mm/aaaa)`); return d; };

  if (!Object.values(sheets).some(Boolean)) errors.push('El archivo no tiene ninguna de las hojas esperadas: necesidad, inventario_y_ordenes, ritmos_y_turnos, calendario.');

  const nec = sheets.necesidad;
  if (nec) {
    const touched = new Set(), next = clone(cfg.need);
    nec.forEach((r, i) => {
      const p = resolve(r.producto); if (!p) { missing.add(String(r.producto)); return; }
      const q = qty(r.cantidad, 'necesidad', i + 2), d = date(r.fecha, 'necesidad', i + 2); if (q == null || d == null) return;
      if (!inHorizon(d)) return noteOutside('necesidad');
      let fl = String(r.flujo ?? 'cedi').trim().toLowerCase() || 'cedi';
      if (!FLUJOS.includes(fl)) { errors.push(`Hoja necesidad, fila ${i + 2}: flujo «${r.flujo}» no existe (cedi, hd, export, innov)`); return; }
      const key = p.id + '|' + d;
      if (!touched.has(key)) { touched.add(key); (next[p.id] ||= {})[d] = { cedi: 0, hd: 0, export: 0, innov: 0 }; }
      next[p.id][d][fl] += q;
    });
    const sum = (o) => Object.values(o || {}).reduce((x, y) => x + y, 0);
    for (const key of touched) {
      const [pid, d] = key.split('|'), pn = c.products.find((x) => x.id === pid).nombre;
      const a0 = sum(cfg.need[pid]?.[d]), b0 = sum(next[pid][d]);
      if (a0 !== b0) diff.push(`${pn}, ${DIAS_LARGO[wd(d)]} ${dshort(d)}: de ${N(a0)} a ${N(b0)}`);
    }
    c.need = next;
  }

  const inv = sheets.inventario_y_ordenes;
  if (inv) {
    const ni = {}, no = {};
    inv.forEach((r, i) => {
      const p = resolve(r.producto); if (!p) { missing.add(String(r.producto)); return; }
      const esInv = String(r.tipo ?? '').trim().toLowerCase().startsWith('inv');
      let q;
      if (esInv) { // el inventario puede ser negativo: es lo que quedó sin cubrir la semana anterior
        q = leerNumero(r.cantidad, { negativo: true });
        const v = q == null ? { ok: false, motivo: 'no es un número' } : validarValor('inventario', q);
        if (!v.ok) { errors.push(`Hoja inventario_y_ordenes, fila ${i + 2}: inventario «${r.cantidad}»: ${v.motivo}`); return; }
      } else { q = qty(r.cantidad, 'inventario_y_ordenes', i + 2); if (q == null) return; }
      if (esInv) ni[p.id] = (ni[p.id] || 0) + q;
      else {
        const d = date(r.fecha, 'inventario_y_ordenes', i + 2); if (!d) return;
        if (!inHorizon(d)) return noteOutside('inventario_y_ordenes');
        (no[p.id] ||= []).push({ date: d, qty: q });
      }
    });
    // Solo se reemplaza lo que el archivo trae: un producto sin filas de inventario (o de órdenes) conserva lo que tenía.
    for (const p of c.products) {
      if (p.id in ni) {
        if ((cfg.inventory[p.id] || 0) !== ni[p.id]) diff.push(`${p.nombre}: inventario de ${N(cfg.inventory[p.id] || 0)} a ${N(ni[p.id])}`);
        c.inventory[p.id] = ni[p.id];
      }
      if (p.id in no) {
        if (JSON.stringify(cfg.orders[p.id] || []) !== JSON.stringify(no[p.id])) diff.push(`${p.nombre}: cambian las órdenes en curso`);
        c.orders[p.id] = no[p.id];
      }
    }
  }

  const rt = sheets.ritmos_y_turnos;
  if (rt) rt.forEach((r, i) => {
    const l = c.lines[r.linea]; if (!l) { errors.push(`Hoja ritmos_y_turnos, fila ${i + 2}: línea «${r.linea}» no existe`); return; }
    const before = JSON.stringify([l.ritmo, l.turnos]);
    const ritmo = r.ritmo === null || r.ritmo === '' || r.ritmo === undefined ? null : parseNum(r.ritmo);
    if (r.ritmo != null && r.ritmo !== '' && ritmo == null) { errors.push(`Hoja ritmos_y_turnos, fila ${i + 2}: ritmo «${r.ritmo}» no válido`); return; }
    const vr = validarValor('ritmo', ritmo); if (!vr.ok) { errors.push(`Hoja ritmos_y_turnos, fila ${i + 2}: ritmo «${r.ritmo}»: ${vr.motivo}`); return; }
    const turnos = [...l.turnos];
    for (const [k, d] of DIAS.entries()) {
      if (r[d] === null || r[d] === '' || r[d] === undefined) continue;
      const n = parseNum(r[d]);
      if (n == null || !Number.isInteger(n)) { errors.push(`Hoja ritmos_y_turnos, fila ${i + 2}: turnos del día ${d} «${r[d]}» no válidos`); return; }
      const vt = validarValor('turnos', n); if (!vt.ok) { errors.push(`Hoja ritmos_y_turnos, fila ${i + 2}: turnos del día ${d} «${r[d]}»: ${vt.motivo}`); return; }
      turnos[k] = n;
    }
    l.ritmo = ritmo; l.turnos = turnos;
    if (before !== JSON.stringify([l.ritmo, l.turnos])) diff.push(`${l.nombre}: cambian el ritmo o los turnos`);
  });

  const cal = sheets.calendario;
  if (cal && (cal.length || cfg.calendar.length)) {
    c.calendar = [];
    cal.forEach((r, i) => {
      const d = date(r.fecha, 'calendario', i + 2); if (!d) return;
      if (!inHorizon(d)) return noteOutside('calendario');
      const linea = r.linea || '*';
      if (linea !== '*' && !c.lines[linea]) { errors.push(`Hoja calendario, fila ${i + 2}: línea «${linea}» no existe`); return; }
      const horas = r.horas === null || r.horas === '' || r.horas === undefined ? null : parseNum(r.horas);
      if (r.horas != null && r.horas !== '' && horas == null) { errors.push(`Hoja calendario, fila ${i + 2}: horas «${r.horas}» no válidas`); return; }
      c.calendar.push({ date: d, line: linea, tipo: r.tipo || 'festivo', horas, nota: r.nota || '' });
    });
    if (JSON.stringify(c.calendar) !== JSON.stringify(cfg.calendar)) diff.push(`Calendario: ${c.calendar.length} eventos (antes ${cfg.calendar.length}).`);
  }

  // Ediciones manuales (RF-03) que esta carga va a sobrescribir: se avisan aparte y dejan de estar marcadas.
  const pisadas = [], ed = cfg.editados || {}, nom = (id) => c.products.find((x) => x.id === id)?.nombre || id;
  if (cfg.editados) c.editados = { ...ed };
  for (const key of Object.keys(ed)) {
    const [tipo, pid, d, fl] = key.split('|');
    let antes, despues, que;
    if (tipo === 'need') { antes = cfg.need[pid]?.[d]?.[fl] || 0; despues = c.need[pid]?.[d]?.[fl] || 0; que = `Necesidad de ${nom(pid)} (${fl}) ${dshort(d)}`; }
    else if (tipo === 'inv') { antes = cfg.inventory[pid] || 0; despues = c.inventory[pid] || 0; que = `Inventario de ${nom(pid)}`; }
    else if (tipo === 'ord') { antes = JSON.stringify(cfg.orders[pid] || []); despues = JSON.stringify(c.orders[pid] || []); que = `Órdenes en curso de ${nom(pid)}`; }
    else if (tipo === 'corte') { antes = cfg.corte; despues = c.corte; que = 'Fecha de corte'; }
    else continue;
    if (antes !== despues) {
      pisadas.push(tipo === 'ord' ? `${que}: la carga reemplaza lo que editaste a mano` : `${que}: editado a mano (${tipo === 'corte' ? antes : N(antes)}), la carga lo cambia a ${tipo === 'corte' ? despues : N(despues)}`);
      delete c.editados[key];
    }
  }
  // Segunda red: lo que la configuración resultante tenga de nuevo y no pase la validación (no se culpa al archivo por datos viejos).
  const viejos = new Set(validarCfg(cfg));
  for (const m of validarCfg(c)) if (!viejos.has(m)) errors.push(`Configuración resultante: ${m}`);
  if (missing.size) avisos.unshift(`Productos que no existen en el plan (se omiten sus filas y el resto se carga): ${[...missing].join(', ')}`);
  for (const [hoja, n] of Object.entries(outside))
    avisos.unshift(`Hoja ${hoja}: ${n} fila${n > 1 ? 's' : ''} con fecha fuera de las ${cfg.nWeeks} semanas (${dshort(cfg.startDate)} al ${dshort(last)}); se omite${n > 1 ? 'n' : ''}.`);
  const noRate = c.products.filter((p) => !c.lines[p.linea].ritmo).map((p) => p.nombre);
  if (noRate.length) diff.push(`Sin ritmo (se cargan, pero su carga quedará «sin ritmo»): ${noRate.join(', ')}`);
  return { c, errors, avisos, diff, pisadas };
}
