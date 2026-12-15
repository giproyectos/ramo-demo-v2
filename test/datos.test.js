import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, repeatOps, describeOp, rollWeek, addDays, weekSummary } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';

const D = (n) => addDays(START, n);

test('Editar la necesidad en pantalla cambia lo que hay que producir', () => {
  const cfg = buildExample();
  const antes = compute(cfg).rows.bloque[0].planned; // 1.000
  const a = applyOps(cfg, [{ t: 'need', prod: 'bloque', date: D(0), flujo: 'cedi', val: 1500, antes: 1000 }]);
  assert.equal(compute(a).rows.bloque[0].planned, antes + 500);
  assert.equal(cfg.need.bloque[D(0)].cedi, 1000); // el original no cambia
});

test('Editar un flujo no toca los otros y el total los suma', () => {
  const cfg = buildExample();
  const a = applyOps(cfg, [{ t: 'need', prod: 'bloque', date: D(0), flujo: 'export', val: 200, antes: 0 }]);
  const f = compute(a).rows.bloque[0].flows;
  assert.deepEqual([f.cedi, f.export], [1000, 200]);
  assert.equal(compute(a).rows.bloque[0].need, 1200);
});

test('Dejar todos los flujos en cero borra la necesidad de ese día', () => {
  const cfg = buildExample();
  const a = applyOps(cfg, [{ t: 'need', prod: 'bloque', date: D(0), flujo: 'cedi', val: 0, antes: 1000 }]);
  assert.equal(a.need.bloque[D(0)], undefined);
});

test('Editar inventario y órdenes en curso', () => {
  const cfg = buildExample();
  const a = applyOps(cfg, [
    { t: 'inventory', prod: 'torta', val: 3000, antes: 2000 },
    { t: 'orderAdd', prod: 'torta', date: D(2), qty: 500 },
    { t: 'orderSet', prod: 'picante', date: D(1), antes: 1500, qty: 1000 },
    { t: 'orderDel', prod: 'picante', date: D(1), qty: 1000 },
  ]);
  assert.equal(a.inventory.torta, 3000);
  assert.deepEqual(a.orders.torta, [{ date: D(2), qty: 500 }]);
  assert.deepEqual(a.orders.picante, []);
});

test('Los cambios de datos no se repiten con la vigencia y se describen', () => {
  const ops = [{ t: 'need', prod: 'bloque', date: D(0), flujo: 'cedi', val: 1, antes: 2 }, { t: 'inventory', prod: 'torta', val: 1, antes: 2 }, { t: 'orderAdd', prod: 'torta', date: D(0), qty: 1 }];
  assert.equal(repeatOps(ops, 4).length, 3);
  assert.match(describeOp(ops[0], buildExample()), /Necesidad de Ponqué Ramo Tradicional x 230 g \(CEDI\).*de 2 a 1/);
});

test('Abrir la semana siguiente: inventario proyectado, horizonte desplazado, pasado descartado', () => {
  const cfg = buildExample();
  const res = compute(cfg);
  const c = rollWeek(cfg);
  assert.equal(c.startDate, D(7));
  assert.equal(c.corte, D(7));
  for (const p of cfg.products) assert.equal(c.inventory[p.id], Math.round(res.rows[p.id][6].saldo), p.id);
  assert.ok(!c.need.bloque[D(0)] && c.need.bloque[D(7)]); // lo pasado sale, lo futuro se queda
  assert.deepEqual(c.orders.picante, []); // la orden del martes ya entró
  assert.equal(cfg.startDate, START); // no modifica el original
  // la semana 1 nueva coincide con la semana 2 de antes (mismo saldo de arranque, mismas necesidades)
  const r2 = compute(c);
  for (const p of cfg.products) assert.equal(r2.rows[p.id][0].planned, res.rows[p.id][7].planned, p.id);
});

test('Abrir la semana siguiente copia la última semana o la deja vacía', () => {
  const cfg = buildExample();
  const last = addDays(START, 7 * 12); // lunes de la última semana
  const conCopia = rollWeek(cfg, { copiarUltima: true });
  assert.deepEqual(conCopia.need.bloque[addDays(last, 7)], cfg.need.bloque[last]);
  const vacia = rollWeek(cfg, { copiarUltima: false });
  assert.equal(vacia.need.bloque[addDays(last, 7)], undefined);
  assert.equal(compute(vacia).rows.bloque[7 * 12].need, 0);
});

test('Abrir la semana siguiente conserva el pendiente por cubrir (saldo negativo)', () => {
  const cfg = applyOps(buildExample(), [{ t: 'cal', entry: { date: D(1), line: '*', tipo: 'festivo' } }]);
  const before = compute(cfg);
  assert.ok(before.rows.bloque[6].saldo < 0);
  const c = rollWeek(cfg);
  assert.equal(c.inventory.bloque, before.rows.bloque[6].saldo);
  assert.deepEqual(c.calendar, []); // el festivo ya pasó
});

test('Abrir la semana siguiente descarta cambios de fechas pasadas y conserva los futuros', () => {
  const ops = [
    { t: 'move', prod: 'torta', from: D(2), to: D(4) },
    { t: 'move', prod: 'torta', from: D(9), to: D(11) },
    { t: 'turnos', line: 'bloques', date: D(0), turnos: 2 },
    { t: 'turnos', line: 'bloques', date: D(8), turnos: 2 },
    { t: 'adjust', prod: 'bloque', date: D(0), delta: 5, motivo: 'x' },
    { t: 'adjust', prod: 'bloque', date: D(7), delta: 5, motivo: 'y' },
  ];
  const c = rollWeek(applyOps(buildExample(), ops));
  assert.equal(c.scheduleEdits.length, 1);
  assert.deepEqual(c.scheduleEdits[0].remove, [D(9)]);
  assert.deepEqual(Object.keys(c.turnosByDate.bloques), [D(8)]);
  assert.deepEqual(Object.keys(c.adjustments), ['bloque|' + D(7)]);
});

test('Se puede abrir varias semanas seguidas', () => {
  const orig = buildExample(), ref = compute(orig);
  let c = orig;
  for (let i = 0; i < 3; i++) c = rollWeek(c);
  const r = compute(c);
  assert.equal(c.startDate, D(21));
  assert.equal(r.dates.length, 91);
  for (const p of orig.products) assert.equal(r.rows[p.id][0].planned, ref.rows[p.id][21].planned, p.id);
  assert.equal(weekSummary(r, 3).red, weekSummary(ref, 6).red); // la semana de promoción (S7) pasó a ser la S4
});
