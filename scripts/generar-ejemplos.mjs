// Genera los archivos de ejemplo (Excel) con los datos modelados de la demo.
// Uso: node scripts/generar-ejemplos.mjs   → escribe en ejemplos/
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildExample } from '../src/data.js';
import { DIAS, addDays } from '../src/engine.js';

export const XLSX = new Function(readFileSync(new URL('../vendor/xlsx.mini.min.js', import.meta.url), 'utf8') + ';return XLSX')();
const FLUJOS = ['cedi', 'hd', 'export', 'innov'];

// Devuelve las cuatro hojas como filas (objetos), tal como las lee la carga del Excel.
export function hojasBase(c) {
  const nombre = (id) => c.products.find((p) => p.id === id).nombre;
  const necesidad = [], inv = [];
  for (const p of c.products) {
    for (const [d, f] of Object.entries(c.need[p.id] || {}).sort()) for (const k of FLUJOS) if (f[k]) necesidad.push({ producto: p.nombre, fecha: d, flujo: k, cantidad: f[k] });
    if (c.inventory[p.id] != null) inv.push({ producto: p.nombre, tipo: 'inventario', fecha: c.corte, cantidad: c.inventory[p.id] });
    for (const o of c.orders[p.id] || []) inv.push({ producto: p.nombre, tipo: 'orden', fecha: o.date, cantidad: o.qty });
  }
  const ritmos = Object.entries(c.lines).map(([k, l]) => ({ linea: k, ritmo: l.ritmo, ...Object.fromEntries(DIAS.map((d, i) => [d, l.turnos[i]])) }));
  const calendario = c.calendar.map((e) => ({ fecha: e.date, linea: e.line, tipo: e.tipo, horas: e.horas, nota: e.nota }));
  return { necesidad, inventario_y_ordenes: inv, ritmos_y_turnos: ritmos, calendario, _nombre: nombre };
}

// Segunda versión: «la semana siguiente trae cambios», para enseñar el resumen de diferencias al cargar.
export function hojasCambios(c) {
  const h = hojasBase(c);
  const w2 = (d) => d >= addDays(c.startDate, 7) && d < addDays(c.startDate, 14);
  h.necesidad.forEach((r) => { if (r.producto === 'Chocoramo paquete x 5' && w2(r.fecha)) r.cantidad = Math.round(r.cantidad * 1.15); });
  h.inventario_y_ordenes.forEach((r) => { if (r.producto === 'Gansito x 37 g' && r.tipo === 'inventario') r.cantidad = Math.round(r.cantidad * 0.8); });
  h.inventario_y_ordenes.push({ producto: 'Ponqué Gala Natural x 60 g', tipo: 'orden', fecha: addDays(c.startDate, 3), cantidad: 1500 });
  h.calendario.push(
    { fecha: addDays(c.startDate, 18), linea: '*', tipo: 'festivo', horas: null, nota: 'Navidad' },
    { fecha: addDays(c.startDate, 16), linea: 'choco', tipo: 'mantenimiento', horas: 4, nota: 'Mantenimiento preventivo' });
  return h;
}

export function libro(h) {
  const wb = XLSX.utils.book_new();
  const cols = { necesidad: ['producto', 'fecha', 'flujo', 'cantidad'], inventario_y_ordenes: ['producto', 'tipo', 'fecha', 'cantidad'], ritmos_y_turnos: ['linea', 'ritmo', ...DIAS], calendario: ['fecha', 'linea', 'tipo', 'horas', 'nota'] };
  for (const [hoja, header] of Object.entries(cols)) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(h[hoja], { header }), hoja);
  return wb;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const c = buildExample();
  mkdirSync(new URL('../ejemplos/', import.meta.url), { recursive: true });
  for (const [f, h] of [['ramo_datos_modelados.xlsx', hojasBase(c)], ['ramo_datos_con_cambios.xlsx', hojasCambios(c)]]) {
    writeFileSync(new URL('../ejemplos/' + f, import.meta.url), XLSX.write(libro(h), { type: 'buffer', bookType: 'xlsx' }));
    console.log('ejemplos/' + f);
  }
}
