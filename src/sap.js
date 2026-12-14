// Salida a SAP por archivos (RF-13). Sin DOM y sin conexión: genera CSV por planta con las órdenes provisionales
// de una versión oficial y el borrado de las de la versión anterior, más un manifiesto con la huella SHA-256 de cada archivo.
//
// IMPORTANTE: el formato es PROVISIONAL. Lo definió esta demo mientras Ramo no entregue el suyo (columnas, separador,
// códigos de producto y de planta, numeración de órdenes). El contenido es determinista: la misma versión oficial
// genera siempre los mismos bytes y, por tanto, la misma huella.

export const FORMATO = {
  nombre: 'PROVISIONAL (definido por la demo; el formato real lo define Ramo)',
  separador: ';',
  columnas: ['accion', 'planta', 'linea', 'codigo_producto', 'producto', 'fecha', 'cantidad', 'unidad', 'orden_provisional', 'version', 'reemplaza_version'],
};

const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Una celda de CSV: si trae separador, comillas o saltos de línea se entrecomilla. Además se neutraliza la inyección de fórmulas.
export function celda(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const ordenId = (o, pid, fecha) => `P-${o.id}-${pid}-${fecha.replace(/-/g, '')}`;

export async function sha256(texto) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const finDe = (o, addDays) => addDays(o.cfg.startDate, o.cfg.nWeeks * 7 - 1);

// Calcula las filas por planta. `o` es una versión oficial; `previa` la versión oficial inmediatamente anterior (o null).
// Solo se tocan las fechas que están en las dos versiones: lo que está fuera del horizonte común no se borra ni se crea de nuevo.
export function filasSap(o, previa, addDays) {
  const cfg = o.cfg, filas = [];
  const desde = previa ? (previa.cfg.startDate > cfg.startDate ? previa.cfg.startDate : cfg.startDate) : cfg.startDate;
  const hasta = previa ? (finDe(previa, addDays) < finDe(o, addDays) ? finDe(previa, addDays) : finDe(o, addDays)) : finDe(o, addDays);
  const comun = (d) => d >= desde && d <= hasta;
  const info = (c, pid) => { const p = c.products.find((x) => x.id === pid); return { p, l: c.lines[p.linea] }; };
  const fila = (accion, c, ver, pid, fecha, cant, reemplaza) => {
    const { p, l } = info(c, pid);
    return { planta: l.planta || l.nombre, accion, linea: p.linea, cod: p.codigoSap || p.id, nombre: p.nombre, fecha, cant, unidad: p.unidadCom || 'unidades', orden: ordenId(ver, pid, fecha), version: `v${ver.n}`, reemplaza: reemplaza ? `v${reemplaza.n}` : '' };
  };
  const nuevo = (pid, d) => o.plan[pid]?.[d]?.e ?? 0, viejo = (pid, d) => previa?.plan[pid]?.[d]?.e ?? 0;
  const pids = [...new Set([...Object.keys(o.plan), ...Object.keys(previa?.plan || {})])].filter((pid) => cfg.products.some((p) => p.id === pid) || previa?.cfg.products.some((p) => p.id === pid)).sort();
  for (const pid of pids) {
    const fechas = [...new Set([...Object.keys(o.plan[pid] || {}), ...Object.keys(previa?.plan[pid] || {})])].filter(comun).sort();
    for (const d of fechas) {
      const a = viejo(pid, d), b = nuevo(pid, d);
      if (a === b && previa) continue; // sin cambios frente a la versión anterior: SAP ya tiene esa orden
      if (previa && a > 0) filas.push(fila('BORRAR', previa.cfg, previa, pid, d, a, null));
      if (b > 0 && cfg.products.some((p) => p.id === pid)) filas.push(fila('CREAR', cfg, o, pid, d, b, previa && a > 0 ? previa : null));
    }
  }
  // Sin versión anterior solo hay CREAR de lo que está fuera del horizonte común (todo el horizonte); con ella, solo lo que cambió.
  return filas.sort((x, y) => x.planta.localeCompare(y.planta) || x.fecha.localeCompare(y.fecha) || x.cod.localeCompare(y.cod) || (x.accion === 'BORRAR' ? -1 : 1));
}

const aCsv = (filas) => [FORMATO.columnas.join(FORMATO.separador), ...filas.map((f) => [f.accion, f.planta, f.linea, f.cod, f.nombre, f.fecha, f.cant, f.unidad, f.orden, f.version, f.reemplaza].map(celda).join(FORMATO.separador))].join('\r\n') + '\r\n';

// Genera los archivos (uno por planta) y el manifiesto. Devuelve { archivos: [{nombre, contenido, filas, crear, borrar, sha256}], manifiesto: {nombre, contenido, sha256} }.
export async function generarSalida(o, previa, addDays) {
  const filas = filasSap(o, previa, addDays), porPlanta = new Map();
  for (const f of filas) { if (!porPlanta.has(f.planta)) porPlanta.set(f.planta, []); porPlanta.get(f.planta).push(f); }
  const plantas = [...new Set(o.cfg.products.map((p) => (o.cfg.lines[p.linea].planta || o.cfg.lines[p.linea].nombre)))].sort();
  const archivos = [];
  for (const planta of plantas) {
    const fs = porPlanta.get(planta) || [], contenido = aCsv(fs);
    archivos.push({ planta, nombre: `SAP_${slug(planta)}_${o.id}.csv`, contenido, filas: fs.length, crear: fs.filter((f) => f.accion === 'CREAR').length, borrar: fs.filter((f) => f.accion === 'BORRAR').length, sha256: await sha256(contenido) });
  }
  const man = {
    formato: FORMATO.nombre, version: `v${o.n}`, id: o.id, semana: o.weekStart, autor: o.autor, fechaVersion: o.when,
    versionAnterior: previa ? previa.id : null,
    aviso: 'Códigos de producto y de planta internos de la demo; sin equivalencias SAP. Las huellas SHA-256 permiten verificar que un archivo no cambió.',
    archivos: archivos.map(({ nombre, filas, crear, borrar, sha256 }) => ({ nombre, filas, crear, borrar, sha256 })),
  };
  const contenido = JSON.stringify(man, null, 2) + '\n';
  return { archivos, manifiesto: { nombre: `SAP_manifiesto_${o.id}.json`, contenido, sha256: await sha256(contenido) }, resumen: { crear: archivos.reduce((s, a) => s + a.crear, 0), borrar: archivos.reduce((s, a) => s + a.borrar, 0) } };
}
