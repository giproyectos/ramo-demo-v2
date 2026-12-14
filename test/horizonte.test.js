import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, reencuadrar, addDays, weekSummary } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';

test('Reencuadrar 4 semanas adelante: S1 es la nueva fecha, lo fuera de horizonte se descarta y se cuenta', () => {
  const cfg = applyOps(buildExample(), [{ t: 'cal', entry: { date: addDays(START, 1), line: '*', tipo: 'festivo', horas: null, nota: '' } }, { t: 'cal', entry: { date: addDays(START, 40), line: '*', tipo: 'festivo', horas: null, nota: '' } }]);
  const ini = addDays(START, 28), r = reencuadrar(cfg, ini);
  assert.equal(r.c.startDate, ini);
  assert.equal(r.c.corte, ini);
  assert.equal(r.descartados.calendario, 1);
  assert.equal(r.c.calendar.length, 1);
  assert.equal(r.descartados.ordenes, 1); // la orden del 8 dic queda atrás
  assert.ok(r.descartados.necesidad > 0 && r.total >= r.descartados.necesidad + 2);
  assert.ok(Object.keys(r.c.need.bloque).every((d) => d >= ini));
});

test('Reencuadrar: el lunes es obligatorio y el horizonte va de 4 a 26 semanas', () => {
  const cfg = buildExample();
  assert.throws(() => reencuadrar(cfg, addDays(START, 1)), /lunes/);
  assert.throws(() => reencuadrar(cfg, START, { nWeeks: 3 }), /4 a 26/);
  assert.throws(() => reencuadrar(cfg, START, { nWeeks: 27 }), /4 a 26/);
});

test('Con horizonte de 4 y de 26 semanas el cálculo no se rompe y resume todas las semanas', () => {
  for (const n of [4, 26]) {
    const { c } = reencuadrar(buildExample(), START, { nWeeks: n });
    const res = compute(c);
    assert.equal(c.nWeeks, n);
    for (let w = 0; w < n; w++) assert.equal(typeof weekSummary(res, w).red, 'boolean');
  }
});

test('Mover el horizonte una semana: lo que se conserva calcula igual salvo el saldo inicial', () => {
  const cfg = buildExample(), ini = addDays(START, 7);
  const { c } = reencuadrar(cfg, ini);
  c.inventory = Object.fromEntries(cfg.products.map((p) => [p.id, Math.round(compute(cfg).rows[p.id][6].saldo)]));
  const a = compute(cfg), b = compute(c);
  // necesidad por día de la S2 anterior = necesidad de la nueva S1
  for (const p of cfg.products) for (let i = 0; i < 7; i++) assert.equal(b.rows[p.id][i].need, a.rows[p.id][7 + i].need);
});
