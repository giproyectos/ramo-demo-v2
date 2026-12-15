import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, alerts, addDays } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';
import { agruparAlertas, rangoDias } from '../src/alertas.js';

const D = (n) => addDays(START, n);
const grupos = (cfg, w) => { const res = compute(cfg); return agruparAlertas(res, w, alerts(res, w)); };

test('S7 (promoción): una sola causa de Chocoramo en lugar de una alerta por día', () => {
  const cfg = buildExample(), res = compute(cfg), lista = alerts(res, 6);
  assert.ok(lista.length >= 2, 'hay varias alertas planas');
  const g = agruparAlertas(res, 6, lista);
  const choco = g.filter((x) => x.linea === 'choco');
  assert.equal(choco.length, 1);
  assert.equal(choco[0].causa, 'Exceso de carga');
  assert.ok(choco[0].horas > 0 && choco[0].unidades > 0);
  assert.equal(choco[0].items.length, lista.filter((x) => x.line === 'choco' || ['choco-u', 'choco-x5'].includes(x.prod)).length);
});

test('Festivo del martes en Bloques: la causa lleva el nombre del festivo y el rango dice desde qué día', () => {
  const cfg = applyOps(buildExample(), [{ t: 'cal', entry: { date: D(1), line: 'bloques', tipo: 'festivo', horas: null, nota: '' } }]);
  const g = grupos(cfg, 0);
  assert.equal(g.length, 1);
  assert.equal(g[0].causa, 'Festivo del martes');
  assert.equal(g[0].titulo, 'Festivo del martes · Ponqués');
  assert.equal(g[0].unidades, 2800);
  assert.deepEqual(g[0].productos, ['Ponqué Ramo Tradicional x 230 g']);
  assert.equal(rangoDias({ dias: [], desde: D(3) }), 'Jueves en adelante');
});

test('Gravedad: se ordena por horas sobre la capacidad; lo que no es carga va después', () => {
  const cfg = applyOps(buildExample(), [{ t: 'cal', entry: { date: D(1), line: 'bloques', tipo: 'festivo', horas: null, nota: '' } }]);
  cfg.products.find((p) => p.id === 'queso').linea = 'maiz';
  cfg.lines.maiz.ritmo = null; // genera una alerta «sin ritmo»
  const g = grupos(cfg, 0);
  assert.equal(g[0].tipo, 'carga');
  assert.ok(g.findIndex((x) => x.tipo === 'sinritmo') > 0);
});

test('Rango de días: consecutivos con guion, salteados con comas', () => {
  assert.equal(rangoDias({ dias: [D(0), D(1), D(2), D(3), D(4), D(5)] }), 'Lunes–sábado');
  assert.equal(rangoDias({ dias: [D(0), D(2)] }), 'Lunes, Miércoles');
  assert.equal(rangoDias({ dias: [D(1)] }), 'Martes');
});
