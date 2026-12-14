// Archivo del plan para Distribución. Una hoja por semana (no 13 semanas en una sola), con lo que se fabrica por producto y día,
// la hoja de lo que queda sin cubrir y, si hay una versión anterior, la hoja de diferencias. Sin DOM: devuelve filas para SheetJS.
// La estructura es provisional hasta tener el Excel real que Distribución usa hoy (pregunta D2).
import { addDays, wd, DIAS, DIAS_LARGO, compute } from './engine.js';
import { compararVersiones } from './versiones.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dcorta = (d) => `${+d.slice(8)} ${MESES[+d.slice(5, 7) - 1]}`;

export function hojasPlan(cfg, res = compute(cfg), previa = null) {
  const hojas = [];
  for (let w = 0; w < cfg.nWeeks; w++) {
    const a = w * 7, ini = addDays(cfg.startDate, a), dias = Array.from({ length: 7 }, (_, i) => addDays(ini, i));
    const aoa = [['Producto', 'Familia', 'Unidad', ...dias.map((d, i) => `${DIAS[i]} ${dcorta(d)}`), 'Total semana', 'Sin cubrir']];
    for (const p of cfg.products) {
      const rs = res.rows[p.id].slice(a, a + 7), vals = rs.map((r) => (r.run ? Math.round(r.effective) : 0));
      aoa.push([p.nombre, p.familia, p.unidadCom || 'unidades', ...vals, vals.reduce((s, x) => s + x, 0), Math.round(rs.reduce((s, r) => s + r.sinCubrir, 0))]);
    }
    hojas.push({ nombre: `S${w + 1} ${dcorta(ini)}`.slice(0, 31), aoa });
  }
  const pend = [['Producto', 'Fecha', 'Día', 'A producir', 'Cabe', 'Sin cubrir']];
  for (const p of cfg.products) for (const r of res.rows[p.id]) if (r.sinCubrir > 0) pend.push([p.nombre, r.date, DIAS_LARGO[wd(r.date)], Math.round(r.planned), Math.round(r.effective), Math.round(r.sinCubrir)]);
  hojas.push({ nombre: 'sin_cubrir', aoa: pend });
  if (previa) {
    const c = compararVersiones(previa, { cfg });
    const dif = [['Producto', 'Fecha', 'Día', 'Antes', 'Ahora', 'Diferencia']];
    for (const x of c.plan) dif.push([x.nombre, x.date, x.dia, Math.round(x.a), Math.round(x.b), Math.round(x.diff)]);
    if (dif.length === 1) dif.push(['Sin diferencias frente a la versión anterior', '', '', '', '', '']);
    hojas.push({ nombre: 'diferencias', aoa: dif });
  }
  return hojas;
}
