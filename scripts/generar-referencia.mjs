// Libro de referencia con todos los datos modelados de la demo (productos, líneas, necesidad por semana, stock, parámetros).
// Uso: node scripts/generar-referencia.mjs   → escribe ejemplos/ramo_datos_modelados_referencia.xlsx
import { writeFileSync } from 'node:fs';
import { buildExample } from '../src/data.js';
import { DIAS_LARGO, addDays, COSTOS, compute, stockValue, diasTotalesDe } from '../src/engine.js';
import { XLSX } from './generar-ejemplos.mjs';

const c = buildExample(), r = compute(c);
const hoja = (rows) => XLSX.utils.json_to_sheet(rows);
const wb = XLSX.utils.book_new();
const add = (n, rows) => XLSX.utils.book_append_sheet(wb, hoja(rows), n);

add('Léeme', [
  { Tema: 'Qué es', Detalle: 'Los datos modelados que usa la demo «Ramo · Capacidad y programación».' },
  { Tema: 'Qué es de Ramo', Detalle: 'Los nombres de producto, la planta Chocoramo, 29.000 unidades por hora y unas 114 horas efectivas por semana.' },
  { Tema: 'Qué es de ejemplo', Detalle: 'Las cantidades, los demás ritmos, los turnos, los inventarios, las órdenes y el stock de seguridad. No son datos de Ramo.' },
  { Tema: 'Para cargar en la app', Detalle: 'Usa ramo_datos_modelados.xlsx (cuatro hojas: necesidad, inventario_y_ordenes, ritmos_y_turnos, calendario). Este libro es de consulta.' },
  { Tema: 'Semana 1', Detalle: `Lunes ${c.startDate}, corte ${c.corte}, ${c.nWeeks} semanas.` },
]);
add('Productos', c.products.map((p) => ({ id: p.id, producto: p.nombre, familia: p.familia, formato: p.formato, linea: c.lines[p.linea].nombre, 'prioridad en la línea': p.prioridad, 'factor a unidad productiva': p.factor, 'días de corrida': p.dias.map((d) => DIAS_LARGO[d]).join(', '), 'plantilla según Ramo (secuencia)': p.plantilla, 'unidad comercial': p.unidadCom })));
add('Líneas', Object.entries(c.lines).map(([id, l]) => ({ id, línea: l.nombre, planta: l.planta, cuadrilla: l.cuadrilla, unidad: l.unidad, 'ritmo por hora': l.ritmo, 'horas efectivas por turno': l.horasTurno, ...Object.fromEntries(DIAS_LARGO.map((d, i) => [`turnos ${d.toLowerCase()}`, l.turnos[i]])) })));
const sem = [];
for (const p of c.products) {
  const fila = { producto: p.nombre, unidad: p.unidadCom };
  for (let w = 0; w < c.nWeeks; w++) fila[`S${w + 1} (${addDays(c.startDate, w * 7)})`] = Array.from({ length: 7 }, (_, i) => r.rows[p.id][w * 7 + i].need).reduce((a, b) => a + b, 0);
  sem.push(fila);
}
add('Necesidad por semana', sem);
add('Inventario y órdenes', c.products.map((p) => ({ producto: p.nombre, 'inventario al corte': c.inventory[p.id] ?? 0, órdenes: (c.orders[p.id] || []).map((o) => `${o.date}: ${o.qty}`).join('; ') })));
add('Stock objetivo', c.products.map((p) => { const v = c.stock[p.id]?.default; return { producto: p.nombre, método: v ? (v.metodo === 'fijo' ? 'cantidad fija' : 'días de cobertura') : 'sin stock objetivo', periodos: v?.periodos?.join(', ') || '', 'días totales de los periodos': v?.metodo === 'cobertura' ? diasTotalesDe(v) : '', 'días de cobertura': v?.diasCobertura ?? '', 'stock objetivo': v ? stockValue(v) : 0 }; }));
add('Parámetros', [
  { parámetro: 'Semana 1 (lunes)', valor: c.startDate }, { parámetro: 'Fecha de corte', valor: c.corte }, { parámetro: 'Semanas del horizonte', valor: c.nWeeks },
  ...Object.entries(COSTOS).map(([k, v]) => ({ parámetro: `Peso de costo: ${k}`, valor: v })),
]);
writeFileSync(new URL('../ejemplos/ramo_datos_modelados_referencia.xlsx', import.meta.url), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
console.log('ejemplos/ramo_datos_modelados_referencia.xlsx');
