// Los cinco ejemplos de Fabio (reuniones del 11 y 13 de noviembre): el motor ya los reproduce y deben seguir dando lo mismo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, addDays, stockValue } from '../src/engine.js';
import { START } from '../src/data.js';

const mini = ({ need = 1000, inv = 0, ord = 0, so = 0, cap = 350 }) => ({
  startDate: START, nWeeks: 2,
  products: [{ id: 'p', nombre: 'P', familia: 'F', factor: 1, linea: 'l', prioridad: 1, dias: [0] }],
  lines: { l: { nombre: 'L', ritmo: cap / 8, horasTurno: 8, cuadrilla: 'c', turnos: [1, 1, 1, 1, 1, 1, 1] } },
  need: { p: { [START]: { cedi: need } } }, inventory: { p: inv }, orders: { p: ord ? [{ date: START, qty: ord }] : [] },
  stock: so ? { p: { default: { metodo: 'fijo', cantidad: so } } } : {}, calendar: [], adjustments: {}, scheduleEdits: [], turnosByDate: {}, rules: [], ordersNetted: false,
});
const dia0 = (o) => compute(mini(o)).rows.p[0];

test('Fabio 1: necesidad 1.000, CEDI con 600, capacidad 350, órdenes en curso 200 → a producir 200', () => {
  assert.equal(Math.round(dia0({ inv: 600, ord: 200 }).planned), 200);
});
test('Fabio 2: igual, con órdenes en curso 50 → a producir 350 (justo en el límite)', () => {
  const r = dia0({ inv: 600, ord: 50 });
  assert.equal(Math.round(r.planned), 350); assert.equal(r.sinCubrir, 0);
});
test('Fabio 3: igual, con órdenes en curso 0 → a producir 400; caben 350; sobran 50', () => {
  const r = dia0({ inv: 600, ord: 0 });
  assert.equal(Math.round(r.planned), 400); assert.equal(Math.round(r.effective), 350); assert.equal(Math.round(r.sinCubrir), 50);
});
test('Fabio 4: necesidad 1.000, inventario 100, órdenes 200, stock de seguridad 150, capacidad holgada → 850', () => {
  assert.equal(Math.round(dia0({ inv: 100, ord: 200, so: 150, cap: 5000 }).planned), 850);
});
test('Fabio 5: stock por cobertura, 3 periodos 2.700 en 21 días y 3 días de cobertura → 386 (con 15 días totales: 540)', () => {
  assert.equal(stockValue({ metodo: 'cobertura', periodos: [900, 900, 900], diasTotales: 21, diasCobertura: 3 }), 386);
  assert.equal(stockValue({ metodo: 'cobertura', periodos: [900, 900, 900], diasTotales: 15, diasCobertura: 3 }), 540);
});
