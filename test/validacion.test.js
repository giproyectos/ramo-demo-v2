import test from 'node:test';
import assert from 'node:assert/strict';
import { leerNumero, validarValor, plausibilidad, validarCfg, validarOp, MAX_VALOR } from '../src/validacion.js';
import { buildExample } from '../src/data.js';

test('leerNumero: convención de Colombia y límites', () => {
  assert.equal(leerNumero('1.250'), 1250);
  assert.equal(leerNumero('1.250,5'), 1250.5);
  assert.equal(leerNumero('12500'), 12500);
  assert.equal(leerNumero('1,5'), 1.5);
  assert.equal(leerNumero('abc'), null);
  assert.equal(leerNumero(''), null);
  assert.equal(leerNumero('-5'), null);
  assert.equal(leerNumero('-5', { negativo: true }), -5);
  assert.equal(leerNumero('1,500'), null, 'ambiguo');
  assert.equal(leerNumero(NaN), null);
});

test('validarValor: valores límite por tipo', () => {
  assert.ok(validarValor('necesidad', 0).ok);
  assert.ok(validarValor('necesidad', MAX_VALOR).ok);
  assert.ok(!validarValor('necesidad', MAX_VALOR + 1).ok);
  assert.ok(!validarValor('necesidad', -1).ok);
  assert.ok(!validarValor('necesidad', NaN).ok);
  assert.ok(!validarValor('necesidad', Infinity).ok);
  assert.ok(!validarValor('necesidad', '5').ok, 'texto no es número');
  assert.ok(validarValor('inventario', -800).ok, 'el inventario puede ser negativo (sin cubrir de la semana anterior)');
  assert.ok(!validarValor('inventario', -1e12).ok);
  assert.ok(validarValor('ritmo', null).ok);
  assert.ok(validarValor('ritmo', 0.5).ok);
  assert.ok(!validarValor('ritmo', 0).ok);
  assert.ok(!validarValor('ritmo', -3).ok);
  assert.ok(!validarValor('ritmo', 'abc').ok);
  assert.ok(validarValor('turnos', 0).ok && validarValor('turnos', 3).ok);
  assert.ok(!validarValor('turnos', 7).ok && !validarValor('turnos', 1.5).ok && !validarValor('turnos', -1).ok);
  assert.ok(validarValor('turnos', 8, { maxTurnos: 8 }).ok);
  assert.ok(!validarValor('prioridad', 0).ok && validarValor('prioridad', 1).ok);
  assert.ok(!validarValor('factor', 0).ok && validarValor('factor', 1.5).ok);
});

test('plausibilidad: avisa de lo que es muy distinto de los días vecinos', () => {
  const serie = Array(40).fill(1000);
  assert.equal(plausibilidad(serie, 10, 5000).raro, false);
  const p = plausibilidad(serie, 10, 400000);
  assert.equal(p.raro, true);
  assert.equal(p.veces, 400);
  assert.equal(plausibilidad(Array(40).fill(0), 10, 500).raro, false, 'sin referencia no se avisa');
  assert.equal(plausibilidad(serie, 10, 10000).raro, false, 'justo 10 veces no es raro');
});

test('validarCfg: el ejemplo es válido y cada falla se nombra', () => {
  assert.deepEqual(validarCfg(buildExample()), []);
  const c = buildExample(); c.need.bloque['2026-12-07'].cedi = 1e12; c.lines.bloques.ritmo = 'abc'; c.lines.maiz.turnos[0] = 9;
  const e = validarCfg(c);
  assert.ok(e.some((x) => /Necesidad de bloque/.test(x)) && e.some((x) => /Ritmo de bloques/.test(x)) && e.some((x) => /Turnos de maiz/.test(x)), e.join(' | '));
});

test('validarOp: el borrador no acepta valores imposibles', () => {
  assert.ok(!validarOp({ t: 'need', val: -5 }).ok);
  assert.ok(!validarOp({ t: 'need', val: 1e12 }).ok);
  assert.ok(validarOp({ t: 'need', val: 100 }).ok);
  assert.ok(!validarOp({ t: 'turnos', turnos: 99 }).ok);
  assert.ok(!validarOp({ t: 'param', what: 'ritmo', val: 'abc' }).ok);
  assert.ok(validarOp({ t: 'param', what: 'ritmo', val: null }).ok);
});
