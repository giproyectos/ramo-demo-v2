import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, addDays } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';
import { datosReunion, htmlReunion, esc } from '../src/reporte.js';

const festivo = () => applyOps(buildExample(), [{ t: 'cal', entry: { date: addDays(START, 1), line: 'bloques', tipo: 'festivo', horas: null, nota: '' } }]);
const base = (cfg, extra = {}) => ({ cfg, res: compute(cfg), week: 0, estado: 'Ajustado', oficiales: [], history: [], source: 'Datos de ejemplo', ...extra });

test('Resumen: semana en verde no tiene sinCubrir y dice que todo cabe', () => {
  const d = datosReunion(base(buildExample()));
  assert.equal(d.sinCubrir.length, 0);
  const h = htmlReunion(d);
  assert.match(h, /semana 1/);
  assert.match(h, /Todo cabe/);
  assert.match(h, /DATOS DE EJEMPLO/);
  assert.match(h, /Nada sin cubrir/);
});

test('Resumen: con el festivo lista el pendiente de Bloque (2.800) y marca rojo', () => {
  const d = datosReunion(base(festivo()));
  assert.equal(d.sinCubrir.reduce((s, x) => s + x.cantidad, 0), 2800);
  const h = htmlReunion(d);
  assert.match(h, /Hay rojo/);
  assert.match(h, /<b>Ponqué Ramo Tradicional x 230 g<\/b>.*2\.800/);
  const fam = d.familias.find((f) => f.familia === 'Ponqués');
  assert.equal(fam.unmet, 2800);
});

test('Resumen: el texto de usuario se escapa y las decisiones salen en el documento', () => {
  assert.equal(esc('<img onerror=x>&"\''), '&lt;img onerror=x&gt;&amp;&quot;&#39;');
  const d = datosReunion(base(buildExample(), { history: [{ what: '<script>alert(1)</script>', who: 'Ana', causa: 'Personal', when: '1 dic' }], oficiales: [{ n: 2 }], ops: 1 }));
  const h = htmlReunion(d);
  assert.ok(!h.includes('<script>alert'));
  assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(h, /oficial v2/);
  assert.match(h, /1 cambio sin aplicar/);
});
