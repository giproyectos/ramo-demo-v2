// Historia de ejemplo, no son datos de Ramo.
// Sirve solo a la capa opcional «Fase 2»: es determinística (generador con semilla fija) y se inventó para mostrar el cálculo.
import { addDays } from './engine.js';
import { buildExample } from './data.js';

const CORTE = '2026-12-14';
export const SEMANAS = 52;

// Generador pseudoaleatorio con semilla fija (mulberry32).
function azar(semilla) {
  let a = semilla >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Normal estándar por Box-Muller.
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const redondea = (n) => Math.round(n);

const inicioSemana = (k) => addDays(CORTE, -7 * (SEMANAS - k)); // k = 0..51: de la más antigua a la más reciente
const semanaDelAño = (iso) => Math.floor((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(+iso.slice(0, 4), 0, 1)) / 604800000);

// Producto: nivel semanal, desviación del error y la semana de la promoción puntual.
const PRODUCTOS = {
  picante: { nivel: 5500, sigma: 0.35, promo: 31, alza: 0.22 },
  natural: { nivel: 4000, sigma: 0.22, promo: 18, alza: 0.15 },
};
// Línea: cumplimiento medio y horas nominales por semana (valores inventados).
const LINEAS = {
  choco: { nominal: 104, media: 0.95, dispersion: 0.035 },
  bloques: { nominal: 66, media: 0.93, dispersion: 0.04 },
  maiz: { nominal: 46, media: 0.92, dispersion: 0.045 },
};
const CAUSAS = ['Parada por falla de empaque', 'Aseo profundo', 'Avería de máquina', 'Cambio de sabor más largo', 'Poca gente disponible'];

// Doce semanas de «enviado vs ajustado»: [producto, día (0 = lunes), sentido, en cuántas de las 12 semanas]. La suma de apariciones se reparte con semilla fija.
const PATRONES = [
  ['torta', 3, 'baja', 8], // Torta se baja los jueves
  ['natural', 5, 'baja', 5],
  ['bloque', 0, 'sube', 4],
  ['picante', 1, 'sube', 4],
  ['choco-x5', 4, 'baja', 3],
  ['ramito', 4, 'baja', 2],
];

// Doce decisiones de ejemplo sobre alternativas (pieza C). Cada alternativa: horas extra, horas sobre la capacidad, días de inventario adelantado y cambios de secuencia.
// Están inventadas para que quien decide evite adelantar inventario algo más de lo que dice el supuesto y prefiera quedar algo más corto antes que pagar tantas horas extra: con esos pesos, en el festivo del martes la alternativa «Correr Bloque también el jueves» pasa por delante de «Extender horas».
const SITUACIONES = [
  'Festivo del martes en Bloques y tortas', 'Avería de máquina en Chocoramo el jueves', 'Promoción de Chocoramo en una semana',
  'Parada de aseo profundo en Maíz', 'Pedido especial de Torta', 'Poca gente disponible el sábado en Chocoramo',
  'Cambio de sabor más largo en Maíz', 'Festivo del lunes en Chocoramo', 'Falla de empaque en Bloques y tortas',
  'Necesidad alta de Ramito el viernes', 'Orden de Maíz Picante que llega tarde', 'Semana corta por mantenimiento',
];
const ALTS = [
  [[5, 3, 14, 1], [1, 0, 0, 0], [0, 0, 0, 2]],
  [[3, 0, 14, 2], [5, 1, 0, 2], [2, 3, 14, 0]],
  [[1, 0, 7, 3], [5, 0, 7, 0], [5, 0, 7, 3]],
  [[3, 0, 0, 0], [0, 0, 0, 0], [4, 2, 7, 0]],
  [[4, 0, 0, 1], [2, 0, 0, 3], [2, 2, 7, 1]],
  [[1, 1, 0, 2], [5, 0, 7, 3], [4, 0, 0, 1]],
  [[2, 0, 14, 3], [0, 0, 7, 0], [5, 1, 0, 0]],
  [[1, 2, 14, 0], [0, 0, 0, 1], [1, 0, 14, 3]],
  [[0, 0, 14, 1], [0, 0, 0, 2], [3, 0, 14, 1]],
  [[2.5, 2, 0, 0], [2.5, 3, 14, 0], [4, 0, 14, 0]],
  [[4, 3, 0, 1], [0, 3, 0, 0], [1, 0, 14, 2]],
  [[3, 1, 0, 1], [3, 2, 14, 3], [5, 0, 14, 0]],
];
const ELEGIDAS = [1, 1, 0, 1, 1, 2, 1, 1, 1, 0, 2, 0];
export const DECISIONES = SITUACIONES.map((situacion, i) => ({
  situacion, elegida: ELEGIDAS[i],
  alternativas: ALTS[i].map(([extra, sinCubrir, adelantado, secuencia], j) => ({ nombre: 'ABC'[j], extra, sinCubrir, adelantado, secuencia })),
}));

// Consumo diario de ejemplo de cada producto (52 semanas × 7 días), para el contexto del «¿Seguro?» (pieza E). Parte de la necesidad base del demo.
function consumoDiario() {
  const cfg = buildExample(), r = azar(20261215), out = {};
  for (const p of cfg.products) {
    const base = Array.from({ length: 7 }, (_, d) => { let s = 0; for (const w of [0, 1]) { const f = cfg.need[p.id][addDays(cfg.startDate, w * 7 + d)]; s += f ? f.cedi + f.hd + f.export + f.innov : 0; } return s / 2; });
    out[p.id] = Array.from({ length: SEMANAS }, (_, k) => ({ inicio: inicioSemana(k), dias: base.map((b) => Math.max(0, redondea(b * (1 + 0.06 * normal(r))))) }));
  }
  return out;
}

export function historiaEjemplo() {
  const r = azar(20261214);
  const demanda = {};
  for (const [id, m] of Object.entries(PRODUCTOS)) {
    demanda[id] = Array.from({ length: SEMANAS }, (_, k) => {
      const inicio = inicioSemana(k), sw = semanaDelAño(inicio);
      const temporada = 1 + 0.12 * Math.cos(((sw - 50 + 52) % 52) / 52 * 2 * Math.PI); // pico a fin de año
      const pronostico = redondea(m.nivel * temporada);
      let e = normal(r) * m.sigma * m.nivel;
      if (k === m.promo) e += m.alza * m.nivel;
      return { inicio, pronostico, real: Math.max(0, pronostico + redondea(e)) };
    });
  }
  const lineas = {};
  for (const [id, m] of Object.entries(LINEAS)) {
    lineas[id] = Array.from({ length: SEMANAS }, (_, k) => {
      const c = Math.min(1, Math.max(0.88, m.media + normal(r) * m.dispersion));
      const efectivas = Math.round(m.nominal * c * 10) / 10;
      return { inicio: inicioSemana(k), nominal: m.nominal, efectivas, causa: c < 0.97 ? CAUSAS[Math.floor(r() * CAUSAS.length)] : '' };
    });
  }
  const ajustes = Array.from({ length: 12 }, (_, i) => ({ inicio: addDays(CORTE, -7 * (12 - i)), cambios: [] }));
  for (const [prod, dia, sentido, veces] of PATRONES) {
    const orden = ajustes.map((_, i) => [r(), i]).sort((a, b) => a[0] - b[0]).slice(0, veces).map((x) => x[1]);
    for (const i of orden) ajustes[i].cambios.push({ prod, dia, sentido });
  }
  return { demanda, lineas, ajustes, decisiones: DECISIONES, diario: consumoDiario() };
}
