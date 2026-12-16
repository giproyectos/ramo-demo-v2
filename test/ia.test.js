import test from 'node:test';
import assert from 'node:assert/strict';
import { historiaEjemplo, DECISIONES } from '../src/historia.js';
import { aprenderPesos, costoConPesos, desviacionContraHistoria, promedioDia, sugerirCobertura } from '../src/modelos.js';

const H = historiaEjemplo();

test('A: la cobertura sugerida de Maíz Picante queda entre 3 y 3,5 días y las demás entre 1 y 5', () => {
  const p = sugerirCobertura(H.demanda.picante);
  assert.ok(p.dias >= 3 && p.dias <= 3.5, String(p.dias));
  const n = sugerirCobertura(H.demanda.natural);
  assert.ok(n.dias >= 1 && n.dias <= 5, String(n.dias));
});

test('C: hay 12 decisiones y los pesos aprendidos se acercan a los supuestos sin igualarlos', () => {
  assert.equal(DECISIONES.length, 12);
  const { pesos } = aprenderPesos(H.decisiones);
  assert.equal(pesos.extra, 3);
  assert.ok(pesos.sinCubrir >= 10 && pesos.sinCubrir <= 14, JSON.stringify(pesos));
  assert.ok(pesos.adelantado >= 1 && pesos.adelantado <= 2, JSON.stringify(pesos));
  assert.ok(pesos.secuencia >= 0.5 && pesos.secuencia <= 0.7, JSON.stringify(pesos));
  assert.notDeepEqual(pesos, { extra: 3, sinCubrir: 12, adelantado: 1, secuencia: 0.5 });
});

test('C: los pesos se calculan de las decisiones: cambiar una decisión cambia los pesos; con los pesos aprendidos la elegida sale con el menor costo en la mayoría', () => {
  const base = aprenderPesos(H.decisiones).pesos;
  const d2 = JSON.parse(JSON.stringify(H.decisiones)); d2[0].elegida = 2;
  assert.notDeepEqual(aprenderPesos(d2).pesos, base);
  const aciertos = H.decisiones.filter((d) => { const c = d.alternativas.map((a) => costoConPesos(a, base)); return c.indexOf(Math.min(...c)) === d.elegida; }).length;
  assert.ok(aciertos >= 9, String(aciertos));
  assert.equal(aprenderPesos([]), null);
});

test('E: el promedio por producto y día sale de las últimas 8 semanas y la desviación se calcula contra él', () => {
  const m = promedioDia(H.diario, 'picante', 0);
  assert.ok(m > 700 && m < 850);
  const d = desviacionContraHistoria(H.diario, 'picante', 0, m * 1.38);
  assert.ok(Math.abs(d.pct - 0.38) < 1e-9);
  assert.equal(promedioDia(H.diario, 'no-existe', 0), null);
});

test('C: con el festivo del martes en Bloques y tortas, los pesos aprendidos cambian el orden de B y C y siguen cerca de los supuestos', async () => {
  const { buildExample, START } = await import('../src/data.js');
  const E = await import('../src/engine.js');
  const cfg = E.applyOps(buildExample(), [{ t: 'cal', entry: { date: E.addDays(START, 1), line: 'bloques', tipo: 'festivo' } }]);
  const { lista } = E.alternativas(cfg, 0, { familia: 'Bloques y tortas' });
  const w = aprenderPesos(H.decisiones).pesos;
  assert.equal(w.extra, 3);
  assert.ok(w.sinCubrir >= 10 && w.sinCubrir <= 14 && w.adelantado >= 1 && w.adelantado <= 2 && w.secuencia >= 0.5 && w.secuencia <= 0.7, JSON.stringify(w));
  const orden = (pesos) => lista.map((a, i) => [costoConPesos(a.costo, pesos), i]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => lista[x[1]].titulo);
  const sup = orden({ extra: 3, sinCubrir: 12, adelantado: 1, secuencia: 0.5 }), apr = orden(w);
  assert.notDeepEqual(sup, apr);
  assert.equal(sup[0], apr[0]);
  assert.deepEqual([sup[1], sup[2]], [apr[2], apr[1]]);
});
