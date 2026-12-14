// Alertas agrupadas por causa y ordenadas por gravedad (D1 de la mejora de interfaz). Sin DOM.
import { wd, DIAS_LARGO } from './engine.js';

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const TIPO_CAL = { festivo: 'Festivo', parada: 'Parada', mantenimiento: 'Mantenimiento' };

// Causa reconocible de lo que pasa en una línea esta semana: un festivo, parada o mantenimiento registrado.
function causaDeLinea(cfg, lid, fechas) {
  const e = (cfg.calendar || []).find((x) => fechas.includes(x.date) && (x.line === '*' || x.line === lid) && TIPO_CAL[x.tipo] && x.horas == null);
  return e ? `${TIPO_CAL[e.tipo]} del ${DIAS_LARGO[wd(e.date)]}` : null;
}

// lista: alertas de `alerts()` (y de confirmaciones). Devuelve grupos: { clave, causa, tipo, linea, familia, productos, horas, unidades, dias, desde, items, indice }
// Se agrupa por línea (capacidad y saldo juntos); lo demás va aparte. Orden: horas sobre la capacidad, luego unidades sin cubrir.
export function agruparAlertas(res, week, lista) {
  const cfg = res.cfg, a = week * 7, fechas = Array.from({ length: 7 }, (_, i) => res.dates[a + i]);
  const grupos = new Map(), porLinea = (pid) => cfg.products.find((p) => p.id === pid).linea;
  lista.forEach((al, indice) => {
    const lid = al.tipo === 'capacidad' ? al.line : al.tipo === 'saldo' ? porLinea(al.prod) : null;
    const clave = lid ? `linea|${lid}` : `${al.tipo}|${al.prod || al.line || indice}`;
    if (!grupos.has(clave)) grupos.set(clave, { clave, tipo: lid ? 'carga' : al.tipo, linea: lid, items: [], indice, horas: 0, unidades: 0, dias: [], productos: [] });
    const g = grupos.get(clave); g.items.push(al); g.indice = Math.min(g.indice, indice);
  });
  for (const g of grupos.values()) {
    if (g.tipo === 'carga') {
      const l = cfg.lines[g.linea], ps = cfg.products.filter((p) => p.linea === g.linea);
      for (const x of res.lineDay[g.linea].slice(a, a + 7)) if (x.req > x.avail + 1e-9) { g.horas += x.req - x.avail; g.dias.push(x.date); }
      for (const p of ps) {
        const u = res.rows[p.id].slice(a, a + 7).reduce((s, r) => s + r.sinCubrir, 0);
        if (u > 0) { g.unidades += u; g.productos.push(p.nombre); }
      }
      const saldos = g.items.filter((i) => i.tipo === 'saldo').map((i) => i.date).sort();
      g.desde = saldos[0] || g.dias[0];
      g.familia = ps[0].familia;
      g.causa = causaDeLinea(cfg, g.linea, fechas) || 'Exceso de carga';
      g.titulo = `${g.causa} · ${l.nombre}`;
    } else {
      g.titulo = g.items[0].text; g.desde = g.items[0].date;
    }
  }
  return [...grupos.values()].sort((x, y) => (y.horas - x.horas) || (y.unidades - x.unidades) || x.desde.localeCompare(y.desde));
}

// Rango de días en lenguaje corrido: «Lunes–sábado», «Jueves en adelante», «Martes».
export function rangoDias(g) {
  const n = (d) => cap(DIAS_LARGO[wd(d)]);
  if (g.dias.length) {
    const d = [...g.dias].sort(), consecutivos = d.every((x, i) => i === 0 || wd(x) === wd(d[i - 1]) + 1);
    const base = d.length === 1 ? n(d[0]) : consecutivos ? `${n(d[0])}–${DIAS_LARGO[wd(d[d.length - 1])]}` : d.map(n).join(', ');
    return base;
  }
  return g.desde ? `${n(g.desde)} en adelante` : '';
}
