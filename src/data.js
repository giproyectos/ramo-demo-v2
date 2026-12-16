// Datos de ejemplo. Todo lo de aquí es [Ejemplo] salvo la semana base (5.1), que viene de Ramo.
import { addDays, wd } from './engine.js';

export const START = '2026-12-14'; // lunes
const WEEK_FACTOR = [1, 1, 1.02, 1, 0.98, 1.03, 1, 1, 1, 1.02, 1, 1.04, 1];
const CHOCO_FACTOR = [1, 1, 1.02, 1, 0.98, 1.03, 1.18, 1, 1, 1.02, 1, 1.04, 1]; // semana 7: promoción

export function buildExample() {
  const products = [
    { id: 'choco-u', nombre: 'Chocoramo Unidad', familia: 'Chocoramo', formato: 'Unidad', factor: 1, linea: 'choco', prioridad: 2, dias: [0, 1, 2, 3, 4, 5], plantilla: 'Única', unidadCom: 'unidades' },
    { id: 'choco-x5', nombre: 'Chocoramo x5', familia: 'Chocoramo', formato: 'x5', factor: 5, linea: 'choco', prioridad: 1, dias: [0, 1, 2, 3, 4, 5], plantilla: 'Única', unidadCom: 'paquetes' },
    { id: 'bloque', nombre: 'Bloque', familia: 'Bloques y tortas', formato: 'Bloque', factor: 1, linea: 'bloques', prioridad: 1, dias: [0, 1], plantilla: 'Compartida', unidadCom: 'unidades' },
    { id: 'torta', nombre: 'Torta', familia: 'Bloques y tortas', formato: 'Torta', factor: 1, linea: 'bloques', prioridad: 2, dias: [2, 3], plantilla: 'Compartida', unidadCom: 'unidades' },
    { id: 'ramito', nombre: 'Ramito', familia: 'Bloques y tortas', formato: 'Ramito', factor: 1, linea: 'bloques', prioridad: 3, dias: [4, 5], plantilla: 'Compartida', unidadCom: 'unidades' },
    { id: 'picante', nombre: 'Maíz Picante', familia: 'Maíz', formato: 'Picante', factor: 1, linea: 'maiz', prioridad: 1, dias: [0, 1, 2], plantilla: 'Única', unidadCom: 'kg' },
    { id: 'queso', nombre: 'Maíz Queso', familia: 'Maíz', formato: 'Queso', factor: 1, linea: 'maiz', prioridad: 2, dias: [3], plantilla: 'Única', unidadCom: 'kg' },
    { id: 'natural', nombre: 'Maíz Natural', familia: 'Maíz', formato: 'Natural', factor: 1, linea: 'maiz', prioridad: 3, dias: [4, 5], plantilla: 'Única', unidadCom: 'kg' },
  ];
  const lines = {
    choco: { nombre: 'Chocoramo', planta: 'Planta Chocoramo', unidad: 'u', ritmo: 29000, horasTurno: 6.3333, cuadrilla: 'Cuadrilla Chocoramo', turnos: [1, 3, 3, 3, 3, 3, 0] },
    bloques: { nombre: 'Bloques y tortas', planta: 'Planta Bloques', unidad: 'u', ritmo: 400, horasTurno: 8, cuadrilla: 'Cuadrilla bloques', turnos: [1, 2, 1, 2, 1, 2, 0] },
    maiz: { nombre: 'Maíz', planta: 'Planta Maíz', unidad: 'kg', ritmo: 620, horasTurno: 8, cuadrilla: 'Cuadrilla maíz', turnos: [1, 1, 1, 1, 1, 1, 0] },
  };
  // Chocoramo trabaja un solo turno el lunes (6:00 a 14:00), así que su necesidad del lunes es menor.
  const diaChoco = (d) => (d === 6 ? 0.15 : d === 0 ? 0.20 : 1);
  const daily = {
    'choco-u': (w, d) => 260000 * diaChoco(d) * CHOCO_FACTOR[w],
    'choco-x5': (w, d) => 40000 * diaChoco(d) * CHOCO_FACTOR[w],
    bloque: (w, d) => (d === 6 ? 0 : 1000 * WEEK_FACTOR[w]),
    torta: (w, d) => (d === 6 ? 0 : 1000 * WEEK_FACTOR[w]),
    ramito: (w, d) => (d === 6 ? 0 : 1000 * WEEK_FACTOR[w]),
    picante: (w) => 800 * WEEK_FACTOR[w],
    queso: (w) => 400 * WEEK_FACTOR[w],
    natural: (w) => 600 * WEEK_FACTOR[w],
  };
  const need = {};
  for (const p of products) {
    need[p.id] = {};
    for (let t = 0; t < 91; t++) {
      const d = addDays(START, t);
      const q = Math.round(daily[p.id](Math.floor(t / 7), wd(d)));
      if (q > 0) need[p.id][d] = { cedi: q, hd: 0, export: 0, innov: 0 };
    }
  }
  // Un poco de Hard Discount y exportación para que se vean los flujos.
  need['choco-u'][addDays(START, 3)].hd = 20000;
  need['bloque'][addDays(START, 8)].export = 500;
  return {
    startDate: START, nWeeks: 13, corte: '2026-12-14',
    products, lines, need,
    inventory: { torta: 2000, ramito: 4000, queso: 1200, natural: 2400 },
    orders: { picante: [{ date: addDays(START, 1), qty: 1500 }] },
    // Stock de seguridad de ejemplo. Va en los maíces, no en Chocoramo ni en Bloques, para no mover las cifras del guion.
    stock: {
      picante: { default: { metodo: 'cobertura', periodos: [5600, 5700, 5800], diasTotales: 21, diasCobertura: 3 } },
      queso: { default: { metodo: 'fijo', cantidad: 300 } },
    },
    calendar: [], adjustments: {}, scheduleEdits: [], turnosByDate: {},
    rules: [], ordersNetted: false,
  };
}
export function weekPattern(cfg) {
  return Object.fromEntries(cfg.products.map((p) => [p.id, [...p.dias]]));
}
