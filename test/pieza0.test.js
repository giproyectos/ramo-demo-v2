// Pieza 0: periodos del stock por cobertura tomados de la necesidad (origen «necesidad»), desactivada por defecto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, addDays, stockObjetivo, stockResuelto, periodosDeNecesidad, describeOp } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';
import { validarOp } from '../src/validacion.js';

const W = (k) => addDays(START, 7 * k);
const conNecesidad = (c, extra = {}) => applyOps(c, [{ t: 'stock', prod: 'picante', week: W(0), val: { metodo: 'cobertura', origen: 'necesidad', nPeriodos: 3, diasTotales: 21, diasCobertura: 3, periodos: [5600, 5700, 5800], ...extra } }]);

test('Pieza 0: por defecto todo es manual y el stock de ejemplo no cambia (2.443 y 300)', () => {
  const c = buildExample();
  assert.equal(c.stock.picante.default.origen, undefined);
  assert.equal(stockObjetivo(c, 'picante', W(0)), 2443);
  assert.equal(stockObjetivo(c, 'queso', W(0)), 300);
  assert.deepEqual(stockResuelto(c, 'picante', W(0)), c.stock.picante.default);
});

test('Pieza 0: Tostacos Picante 200 g, semana 1, 3 periodos, 21 días y 3 de cobertura → 5.600, 5.600, 5.712 y 2.416', () => {
  const c = conNecesidad(buildExample());
  assert.deepEqual(periodosDeNecesidad(c, 'picante', W(0), 3), [5600, 5600, 5712]);
  assert.deepEqual(stockResuelto(c, 'picante', W(0)).periodos, [5600, 5600, 5712]);
  assert.equal(stockObjetivo(c, 'picante', W(0)), Math.round(16912 / 21 * 3));
  assert.equal(stockObjetivo(c, 'picante', W(0)), 2416);
  assert.equal(compute(c).rows.picante[0].so, 2416);
});

test('Pieza 0: si cambia la necesidad de la semana 3, el objetivo de la semana 1 cambia; en manual no', () => {
  const c = buildExample(), n = conNecesidad(c);
  const mod = (cfg) => { const x = JSON.parse(JSON.stringify(cfg)); x.need.picante[W(2)].cedi += 2100; return x; };
  assert.equal(stockObjetivo(mod(n), 'picante', W(0)), Math.round((16912 + 2100) / 21 * 3));
  assert.notEqual(stockObjetivo(mod(n), 'picante', W(0)), stockObjetivo(n, 'picante', W(0)));
  assert.equal(stockObjetivo(mod(c), 'picante', W(0)), 2443);
});

test('Pieza 0: cada semana usa su propia ventana (se recalcula cada semana)', () => {
  const c = buildExample();
  const n = applyOps(c, [{ t: 'stock', prod: 'picante', week: W(1), val: { metodo: 'cobertura', origen: 'necesidad', nPeriodos: 2, diasTotales: 14, diasCobertura: 3, periodos: [] } }]);
  assert.deepEqual(stockResuelto(n, 'picante', W(1)).periodos, [5600, 5712]);
  assert.equal(stockObjetivo(n, 'picante', W(1)), Math.round(11312 / 14 * 3));
});

test('Pieza 0: al final del horizonte usa las semanas que hay y semanas × 7 días; sin necesidad da 0 sin NaN', () => {
  const c = buildExample(), ult = W(c.nWeeks - 1);
  const n = applyOps(c, [{ t: 'stock', prod: 'picante', week: ult, val: { metodo: 'cobertura', origen: 'necesidad', nPeriodos: 3, diasTotales: 21, diasCobertura: 3, periodos: [] } }]);
  const r = stockResuelto(n, 'picante', ult);
  assert.equal(r.periodos.length, 1); assert.equal(r.diasTotales, 7);
  assert.equal(stockObjetivo(n, 'picante', ult), Math.round(r.periodos[0] / 7 * 3));
  const fuera = applyOps(c, [{ t: 'stock', prod: 'picante', week: W(c.nWeeks), val: { metodo: 'cobertura', origen: 'necesidad', nPeriodos: 3, diasTotales: 21, diasCobertura: 3 } }]);
  assert.equal(stockObjetivo(fuera, 'picante', W(c.nWeeks)), 0);
  const sinNec = conNecesidad(buildExample()); sinNec.need.picante = {};
  assert.equal(stockObjetivo(sinNec, 'picante', W(0)), 0);
  for (let k = 0; k < c.nWeeks; k++) assert.ok(Number.isFinite(compute(conNecesidad(c)).rows.picante[k * 7].so));
});

test('Pieza 0: cambiar N y los días totales recalcula; volver a manual devuelve los periodos escritos a mano', () => {
  const c = buildExample();
  const a = conNecesidad(c, { nPeriodos: 2, diasTotales: 15 });
  assert.equal(stockObjetivo(a, 'picante', W(0)), Math.round(11200 / 15 * 3));
  const manual = applyOps(a, [{ t: 'stock', prod: 'picante', week: W(0), val: { ...a.stock.picante.weeks[W(0)], origen: 'manual', diasTotales: 21 } }]);
  assert.deepEqual(stockResuelto(manual, 'picante', W(0)).periodos, [5600, 5700, 5800]);
  assert.equal(stockObjetivo(manual, 'picante', W(0)), 2443);
});

test('Pieza 0: describeOp lo dice y la validación acepta/rechaza N', () => {
  const c = buildExample(), op = { t: 'stock', prod: 'picante', week: W(0), val: { metodo: 'cobertura', origen: 'necesidad', nPeriodos: 3, diasTotales: 21, diasCobertura: 3 } };
  assert.match(describeOp(op, c), /\(periodos de la necesidad\)/);
  assert.ok(validarOp(op, c).ok);
  assert.ok(!validarOp({ ...op, val: { ...op.val, nPeriodos: 0 } }, c).ok);
  assert.ok(!validarOp({ ...op, val: { ...op.val, nPeriodos: 40 } }, c).ok);
  assert.ok(!validarOp({ ...op, val: { ...op.val, origen: 'otro' } }, c).ok);
});

test('Pieza 0: producto sin demanda → objetivo 0', () => {
  const c = buildExample(); c.need.natural = {};
  const n = applyOps(c, [{ t: 'stock', prod: 'natural', week: W(0), val: { metodo: 'cobertura', origen: 'necesidad', nPeriodos: 3, diasTotales: 21, diasCobertura: 3 } }]);
  assert.equal(stockObjetivo(n, 'natural', W(0)), 0);
});

test('Pieza 0 con la pieza A: «Usar sugerencia» conserva el origen «necesidad» y solo cambia los días de cobertura', async () => {
  const { sugerirCobertura } = await import('../src/modelos.js');
  const { historiaEjemplo } = await import('../src/historia.js');
  const c = conNecesidad(buildExample()), sv = c.stock.picante.weeks[W(0)], m = sugerirCobertura(historiaEjemplo().demanda.picante);
  const c2 = applyOps(c, [{ t: 'stock', prod: 'picante', week: W(0), val: { ...sv, diasCobertura: m.dias }, nota: 'x' }]);
  assert.equal(c2.stock.picante.weeks[W(0)].origen, 'necesidad');
  assert.equal(stockObjetivo(c2, 'picante', W(0)), Math.round(16912 / 21 * m.dias));
});
