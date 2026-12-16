// Prueba «oro»: fija las cifras del demo con la Fase 2 apagada. Debe seguir pasando durante todo el trabajo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, addDays, weekSummary, sinCubrirPorProducto, stockObjetivo } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';

const D = (n) => addDays(START, n);
const festivo = (n, line) => ({ t: 'cal', entry: { date: D(n), line, tipo: 'festivo' } });
const PONQUE = 'bloque';
const uso = (res) => res.lineDay.bloques.slice(0, 7).map((x) => (x.avail ? Math.round((100 * x.req) / x.avail) : null));
const saldos = (res, p) => res.rows[p].slice(0, 7).map((r) => Math.round(r.saldo));

test('Oro: la fecha del demo es el lunes 14 de diciembre de 2026 y el martes 15 es festivo del guion', () => {
  assert.equal(START, '2026-12-14');
  assert.equal(D(1), '2026-12-15');
});

test('Oro: Bloque, 1.000 = 2,5 h / 31 % y 5.000 = 12,5 h / 78 %', () => {
  const c = buildExample(), res = compute(c);
  assert.equal(c.products.find((p) => p.id === PONQUE).nombre, 'Bloque');
  assert.deepEqual(uso(res).slice(0, 2), [31, 78]);
  assert.equal(Math.round(res.lineDay.bloques[0].req * 10) / 10, 2.5);
  assert.equal(Math.round(res.lineDay.bloques[1].req * 10) / 10, 12.5);
});

test('Oro: martes festivo en Bloques y tortas, 188 %, caben 3.200 y saldos −800 / −1.800 / −2.800', () => {
  const res = compute(applyOps(buildExample(), [festivo(1, 'bloques')]));
  assert.equal(uso(res)[0], 188);
  assert.equal(Math.round(res.rows[PONQUE][0].effective), 3200);
  assert.deepEqual(saldos(res, PONQUE).slice(3, 6), [-800, -1800, -2800]);
});

test('Oro: festivo más lunes con 2 turnos, 94 % y todo cubierto', () => {
  const res = compute(applyOps(buildExample(), [festivo(1, 'bloques'), { t: 'turnos', line: 'bloques', date: D(0), turnos: 2 }]));
  assert.equal(uso(res)[0], 94);
  assert.equal(weekSummary(res, 0).unmet, 0);
  assert.ok(saldos(res, PONQUE).every((s) => s >= 0));
});

test('Oro: solo la semana 7 no cabe y deja 73.223 de Chocoramo Unidad sin cubrir', () => {
  const c = buildExample(), res = compute(c);
  const rojas = Array.from({ length: c.nWeeks }, (_, w) => w).filter((w) => weekSummary(res, w).estado === 'nocabe');
  assert.deepEqual(rojas, [6]);
  const s = sinCubrirPorProducto(res, 6);
  assert.equal(s.length, 1);
  assert.equal(s[0].nombre, 'Chocoramo Unidad');
  assert.equal(Math.round(s[0].qty), 73223);
});

test('Oro: stock objetivo — Maíz Picante por cobertura 2.443 en la semana 1; Maíz Queso fijo 300', () => {
  const c = buildExample();
  assert.equal(stockObjetivo(c, 'picante', START), 2443);
  assert.equal(stockObjetivo(c, 'queso', START), 300);
});

test('Oro: casos de Fabio (necesidad 400, capacidad 350): 0 en curso → 350 y saldo −50; 50 → 350 y cabe; 200 → 200 y cabe', () => {
  const mini = (ord) => ({
    startDate: START, nWeeks: 2,
    products: [{ id: 'p', nombre: 'P', familia: 'F', factor: 1, linea: 'l', prioridad: 1, dias: [0] }],
    lines: { l: { nombre: 'L', ritmo: 350 / 8, horasTurno: 8, cuadrilla: 'c', turnos: [1, 1, 1, 1, 1, 1, 1] } },
    need: { p: { [D(0)]: { cedi: 400 } } }, inventory: { p: 0 }, orders: { p: ord ? [{ date: D(0), qty: ord }] : [] },
    stock: {}, calendar: [], adjustments: {}, scheduleEdits: [], turnosByDate: {}, rules: [], ordersNetted: false,
  });
  const r0 = compute(mini(0)).rows.p[0];
  assert.equal(Math.round(r0.effective), 350); assert.equal(Math.round(r0.saldo), -50); assert.ok(r0.sinCubrir > 0);
  const r50 = compute(mini(50)).rows.p[0]; assert.equal(Math.round(r50.planned), 350); assert.equal(r50.sinCubrir, 0);
  const r200 = compute(mini(200)).rows.p[0]; assert.equal(Math.round(r200.planned), 200); assert.equal(r200.sinCubrir, 0);
});

test('Oro: Chocoramo trabaja un solo turno el lunes (6,3 h) y tres de martes a sábado', async () => {
  const { availability } = await import('../src/engine.js');
  const c = buildExample();
  assert.deepEqual(c.lines.choco.turnos, [1, 3, 3, 3, 3, 3, 0]);
  assert.equal(Math.round(availability(c, 'choco', D(0)) * 10) / 10, 6.3);
  assert.equal(Math.round(availability(c, 'choco', D(1)) * 10) / 10, 19);
});
