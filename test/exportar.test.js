import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, addDays } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';
import { hojasPlan } from '../src/exportar.js';
import { planMatriz, semanasRojas } from '../src/versiones.js';

test('B2: una hoja por semana, la de sin cubrir y ninguna de diferencias si no hay versión anterior', () => {
  const cfg = buildExample(), h = hojasPlan(cfg);
  assert.equal(h.length, cfg.nWeeks + 1);
  assert.match(h[0].nombre, /^S1 /);
  assert.equal(h[h.length - 1].nombre, 'sin_cubrir');
  assert.equal(h[0].aoa[0].length, 3 + 7 + 2);
  assert.equal(h[0].aoa.length, cfg.products.length + 1);
  assert.ok(!h.some((x) => x.nombre === 'diferencias'));
});

test('B2: con una versión anterior se agrega la hoja de diferencias, y lista solo lo que cambió', () => {
  const cfg = buildExample(), previa = { cfg, plan: planMatriz(cfg), rojas: semanasRojas(compute(cfg)) };
  const nueva = applyOps(cfg, [{ t: 'cal', entry: { date: addDays(START, 1), line: '*', tipo: 'festivo' } }]);
  const h = hojasPlan(nueva, compute(nueva), previa), d = h.find((x) => x.nombre === 'diferencias');
  assert.ok(d && d.aoa.length > 1);
  assert.ok(d.aoa.slice(1).every((f) => f[3] !== f[4]));
  const igual = hojasPlan(cfg, compute(cfg), previa).find((x) => x.nombre === 'diferencias');
  assert.match(igual.aoa[1][0], /Sin diferencias/);
});
