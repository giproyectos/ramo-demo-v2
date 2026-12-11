// Versiones oficiales del plan: numeradas, inmutables y comparables. Sin DOM.
import { compute, weekSummary, addDays, wd, DIAS_LARGO } from './engine.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + (Number(b) || 0), 0);

// Lo que se va a fabricar: por producto y día de corrida, lo planeado y lo que cabe (plan final).
export function planMatriz(cfg, res = compute(cfg)) {
  const plan = {};
  for (const p of cfg.products) {
    plan[p.id] = {};
    for (const r of res.rows[p.id]) if (r.run) plan[p.id][r.date] = { p: r.planned, e: r.effective };
  }
  return plan;
}
export function semanasRojas(res) {
  const out = [];
  for (let w = 0; w < res.cfg.nWeeks; w++) if (weekSummary(res, w).red) out.push(w);
  return out;
}

// Número de la versión que está en trabajo para la semana que arranca en `weekStart`.
export const siguienteNumero = (oficiales, weekStart) => oficiales.filter((o) => o.weekStart === weekStart).length + 1;

// Congela una copia del plan. Nada de la app modifica estas versiones después de creadas.
export function crearOficial({ cfg, oficiales, nota = '', autor = 'Producción', cuando, fuente = '' }) {
  const res = compute(cfg), n = siguienteNumero(oficiales, cfg.startDate);
  return {
    id: `${cfg.startDate}-v${n}`, n, weekStart: cfg.startDate, when: cuando, autor, nota, fuente,
    cfg: clone(cfg), plan: planMatriz(cfg, res), rojas: semanasRojas(res),
  };
}
export const etiqueta = (o) => `v${o.n} · semana del ${o.weekStart.slice(8)}/${o.weekStart.slice(5, 7)}`;

// Compara dos planes (versiones oficiales o el plan en trabajo): { cfg, plan?, rojas? }.
// Solo se comparan las fechas que están en las dos; se avisa si los horizontes no coinciden.
export function compararVersiones(A, B) {
  const ra = A.plan ? null : compute(A.cfg), rb = B.plan ? null : compute(B.cfg);
  const pa = A.plan || planMatriz(A.cfg, ra), pb = B.plan || planMatriz(B.cfg, rb);
  const rojasA = A.rojas || semanasRojas(ra), rojasB = B.rojas || semanasRojas(rb);
  const finA = addDays(A.cfg.startDate, A.cfg.nWeeks * 7 - 1), finB = addDays(B.cfg.startDate, B.cfg.nWeeks * 7 - 1);
  const desde = A.cfg.startDate > B.cfg.startDate ? A.cfg.startDate : B.cfg.startDate, hasta = finA < finB ? finA : finB;
  const dentro = (d) => d >= desde && d <= hasta;
  const nombre = Object.fromEntries(A.cfg.products.concat(B.cfg.products).map((p) => [p.id, p.nombre]));
  const plan = [], need = [];
  for (const pid of Object.keys(nombre)) {
    const fechas = new Set([...Object.keys(pa[pid] || {}), ...Object.keys(pb[pid] || {})]);
    for (const d of [...fechas].filter(dentro).sort()) {
      const a = pa[pid]?.[d]?.e ?? 0, b = pb[pid]?.[d]?.e ?? 0;
      if (a !== b) plan.push({ prod: pid, nombre: nombre[pid], date: d, dia: DIAS_LARGO[wd(d)], a, b, diff: b - a });
    }
    const nf = new Set([...Object.keys(A.cfg.need[pid] || {}), ...Object.keys(B.cfg.need[pid] || {})]);
    for (const d of [...nf].filter(dentro).sort()) {
      const a = sum(A.cfg.need[pid]?.[d]), b = sum(B.cfg.need[pid]?.[d]);
      if (a !== b) need.push({ prod: pid, nombre: nombre[pid], date: d, dia: DIAS_LARGO[wd(d)], a, b, diff: b - a });
    }
  }
  return { plan, need, rojasA, rojasB, desde, hasta, mismoHorizonte: A.cfg.startDate === B.cfg.startDate };
}
