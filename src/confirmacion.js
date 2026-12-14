// Confirmación de plantas: qué se puede fabricar de verdad, con trazabilidad. Sin DOM.
import { addDays, wd, DIAS } from './engine.js';

// [Confirmar con Ramo] qué estado cuenta como «plan cerrado»: aquí, Ajustado u Oficial (índices 2 y 3).
export const CERRADOS = [2, 3];
export const planCerrado = (estado) => CERRADOS.includes(estado);
export const plantaDe = (linea) => linea.planta || linea.nombre;
export const clave = (weekStart, pid) => `${weekStart}|${pid}`;

export function planeadoSemana(res, week, pid) {
  return res.rows[pid].slice(week * 7, week * 7 + 7).reduce((s, r) => s + r.effective, 0);
}

// Estado de un producto en una semana:
//  pendiente · confirmada (100 %) · parcial (menos o más de lo planeado) · por reconfirmar (el plan cambió después)
export function estadoConf(reg, planeado) {
  if (!reg) return 'pendiente';
  if (reg.plan !== planeado) return 'por reconfirmar';
  return reg.cant === reg.plan ? 'confirmada' : 'parcial';
}

export function listaPlantas(cfg, res, week, conf) {
  const ws = addDays(cfg.startDate, week * 7), por = {};
  for (const p of cfg.products) {
    const planeado = planeadoSemana(res, week, p.id);
    const reg = conf?.[clave(ws, p.id)] || null;
    const hayCorrida = res.rows[p.id].slice(week * 7, week * 7 + 7).some((r) => r.run);
    if (!hayCorrida && !reg) continue;
    (por[plantaDe(cfg.lines[p.linea])] ||= []).push({
      prod: p.id, nombre: p.nombre, unidad: p.unidadCom || 'unidades', planeado,
      confirmado: reg ? reg.cant : null, diff: reg ? reg.cant - planeado : null,
      estado: estadoConf(reg, planeado), por: reg?.por || '', cuando: reg?.when || '', motivo: reg?.motivo || '', planConfirmado: reg?.plan ?? null,
    });
  }
  return Object.entries(por).map(([planta, items]) => ({ planta, items }));
}

// Registra una confirmación. Devuelve el nuevo mapa; no modifica el anterior.
export function confirmar(conf, { weekStart, prod, plan, cant, motivo = '', por = '', cuando }) {
  if (!String(por).trim()) throw new Error('Escribe quién confirma.');
  if (!Number.isFinite(cant) || cant < 0) throw new Error('La cantidad confirmada debe ser un número desde cero.');
  if (cant !== plan && !String(motivo).trim()) throw new Error('Si confirmas una cantidad distinta de la planeada, el motivo es obligatorio.');
  return { ...conf, [clave(weekStart, prod)]: { plan, cant, motivo: String(motivo).trim(), por: String(por).trim(), when: cuando } };
}

// Alertas para la programación: una confirmación menor pide segunda ronda; un plan que cambió pide reconfirmar.
export function alertasConfirmacion(cfg, res, week, conf) {
  const out = [];
  for (const { planta, items } of listaPlantas(cfg, res, week, conf))
    for (const it of items) {
      const fecha = res.rows[it.prod].slice(week * 7, week * 7 + 7).find((r) => r.run)?.date || addDays(cfg.startDate, week * 7);
      const n = (x) => Math.round(x).toLocaleString('es-CO');
      if (it.estado === 'por reconfirmar')
        out.push({ date: fecha, tipo: 'confirmacion', prod: it.prod, text: `${it.nombre}: el plan cambió después de que ${planta} confirmara (${n(it.planConfirmado)} → ${n(it.planeado)}). Hay que reconfirmar.` });
      else if (it.estado === 'parcial' && it.diff < 0)
        out.push({ date: fecha, tipo: 'confirmacion', prod: it.prod, text: `${planta} confirmó ${n(it.confirmado)} de ${n(it.planeado)} de ${it.nombre}: quedan ${n(-it.diff)} sin confirmar. Segunda ronda.` });
    }
  return out;
}

// Filas para exportar por planta (una hoja por planta).
export function filasPorPlanta(cfg, res, week, conf) {
  const ws = addDays(cfg.startDate, week * 7), dias = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  return listaPlantas(cfg, res, week, conf).map(({ planta, items }) => ({
    planta,
    filas: [['Producto', ...dias.map((d, i) => `${DIAS[i]} ${d.slice(8)}/${d.slice(5, 7)}`), 'Planeado', 'Confirmado', 'Diferencia', 'Estado', 'Confirmó', 'Motivo'],
      ...items.map((it) => [it.nombre, ...dias.map((d) => { const r = res.rows[it.prod][res.idx[d]]; return r.run ? r.effective : 0; }), it.planeado, it.confirmado ?? '', it.diff ?? '', it.estado, it.por, it.motivo])],
  }));
}
