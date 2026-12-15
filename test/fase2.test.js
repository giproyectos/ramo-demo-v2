import test from 'node:test';
import assert from 'node:assert/strict';
import { historiaEjemplo } from '../src/historia.js';
import { mediana, sigmaRobusta, zDeServicio, percentil, sugerirCobertura, factorEsperado, factoresEsperados, conCapacidadEsperada, avisosAjuste } from '../src/modelos.js';
import { compute, applyOps, weekSummary, availability, stockObjetivo, addDays } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';

const H = historiaEjemplo();

test('Historia de ejemplo: es determinística y trae 52 semanas, líneas y 12 semanas de ajustes', () => {
  assert.deepEqual(historiaEjemplo(), H);
  assert.equal(H.demanda.picante.length, 52);
  assert.equal(H.demanda.picante.at(-1).inicio, '2026-12-07');
  for (const l of Object.values(H.lineas)) assert.equal(l.length, 52);
  assert.equal(H.ajustes.length, 12);
  const cum = (l) => H.lineas[l].map((x) => x.efectivas / x.nominal);
  for (const l of Object.keys(H.lineas)) assert.ok(cum(l).every((c) => c >= 0.879 && c <= 1.0001), l);
  assert.ok(Math.abs(cum('choco').reduce((a, b) => a + b) / 52 - 0.95) < 0.02);
  assert.ok(H.lineas.choco.some((x) => x.causa));
});

test('Estadística: z del 90 %, mediana, percentil y σ robusta a mano', () => {
  assert.ok(Math.abs(zDeServicio(0.9) - 1.2816) < 1e-3);
  assert.equal(mediana([3, 1, 2]), 2); assert.equal(mediana([1, 2, 3, 4]), 2.5);
  assert.equal(percentil([1, 2, 3, 4, 5], 0.2), 1.8);
  // errores [−2,−1,0,1,2]: mediana 0; |e| = 2,1,0,1,2 → mediana 1 → σ = 1,4826
  assert.ok(Math.abs(sigmaRobusta([-2, -1, 0, 1, 2]) - 1.4826) < 1e-9);
});

test('A: la sugerencia de Tostacos Picante 200 g es siempre la misma y coincide con el cálculo manual', () => {
  const a = sugerirCobertura(H.demanda.picante), b = sugerirCobertura(historiaEjemplo().demanda.picante);
  assert.deepEqual(a, b);
  const err = H.demanda.picante.map((x) => x.real - x.pronostico);
  const sigma = sigmaRobusta(err), consumo = H.demanda.picante.reduce((s, x) => s + x.real, 0) / 52 / 7;
  assert.ok(Math.abs(a.stockSeguridad - zDeServicio(0.9) * sigma) < 1e-9);
  assert.equal(a.dias, Math.round((a.stockSeguridad / consumo) * 10) / 10);
  assert.equal(a.dias, 0.8);
  assert.ok(a.cubre >= 0.85 && a.cubre <= 0.95);
});
test('A: con una serie conocida a mano el resultado coincide', () => {
  const serie = [-2, -1, 0, 1, 2, -2, -1, 0, 1, 2].map((e) => ({ pronostico: 700, real: 700 + e })); // σ = 1,4826; consumo 100 por día
  const m = sugerirCobertura(serie, { servicio: 0.9 });
  assert.ok(Math.abs(m.sigma - 1.4826) < 1e-9);
  assert.ok(Math.abs(m.stockSeguridad - 1.2816 * 1.4826) < 5e-3);
  assert.equal(m.dias, 0); // 1,9 unidades ÷ 100 por día
  assert.equal(sugerirCobertura(serie, { servicio: 0.99 }).dias >= m.dias, true);
});
test('A: sin historia no calcula y no hay NaN; el nivel de servicio recalcula', () => {
  assert.equal(sugerirCobertura(undefined), null);
  assert.equal(sugerirCobertura([]), null);
  assert.equal(H.demanda.bloque, undefined);
  assert.ok(sugerirCobertura(H.demanda.picante, { servicio: 0.99 }).dias > sugerirCobertura(H.demanda.picante, { servicio: 0.8 }).dias);
});
test('A: «Usar» cambia el objetivo y la cantidad a producir del producto y no afecta a los demás', () => {
  const c = buildExample(), m = sugerirCobertura(H.demanda.picante);
  const val = { metodo: 'cobertura', periodos: [5600, 5700, 5800], diasTotales: 21, diasCobertura: m.dias };
  const c2 = applyOps(c, [{ t: 'stock', prod: 'picante', week: START, val, nota: 'Sugerido por el modelo (historia de ejemplo)' }]);
  assert.equal(stockObjetivo(c, 'picante', START), 2443);
  assert.notEqual(stockObjetivo(c2, 'picante', START), 2443);
  assert.equal(stockObjetivo(c2, 'picante', START), Math.round((17100 / 21) * m.dias));
  const r1 = compute(c), r2 = compute(c2);
  assert.notEqual(r1.rows.picante[0].planned, r2.rows.picante[0].planned);
  for (const id of ['queso', 'natural', 'bloque', 'choco-u']) assert.deepEqual(r1.rows[id].slice(0, 7).map((r) => r.planned), r2.rows[id].slice(0, 7).map((r) => r.planned), id);
});

test('B: factor esperado = percentil 20 del cumplimiento, por línea', () => {
  const f = factoresEsperados(H.lineas);
  for (const [l, v] of Object.entries(f)) { assert.ok(v >= 0.88 && v <= 1, l); assert.equal(v, factorEsperado(H.lineas[l])); }
  assert.equal(factorEsperado([]), 1);
  assert.equal(factorEsperado([{ efectivas: 90, nominal: 100 }, { efectivas: 100, nominal: 100 }, { efectivas: 95, nominal: 100 }, { efectivas: 99, nominal: 100 }, { efectivas: 98, nominal: 100 }]), 0.94);
});
test('B: cumplimiento = 1 deja el motor idéntico; 0,9 baja las horas un 10 %', () => {
  const c = buildExample(), c1 = conCapacidadEsperada(c, { choco: 1, bloques: 1, maiz: 1 });
  assert.deepEqual(compute(c1).lineDay, compute(c).lineDay);
  assert.deepEqual(compute(c1).rows, compute(c).rows);
  const c9 = conCapacidadEsperada(c, { bloques: 0.9 });
  assert.ok(Math.abs(availability(c9, 'bloques', START) - 0.9 * availability(c, 'bloques', START)) < 1e-9);
  assert.equal(availability(c9, 'choco', START), availability(c, 'choco', START));
  assert.equal(c.lines.bloques.cumplimiento, undefined, 'la copia no toca el plan');
});
test('B: un caso que cabe al 95 % pasa a «sin margen» con la esperada; uno que no cabe sigue en rojo; volver a nominal restaura', () => {
  const c = buildExample();
  // Ponqués con 20 % más de necesidad: el martes usa ~94 % de la capacidad nominal.
  const k = Object.fromEntries(Object.entries(c.need.bloque).map(([d, f]) => [d, { ...f, cedi: Math.round(f.cedi * 1.2) }]));
  const c95 = { ...c, need: { ...c.need, bloque: k } };
  const nom = compute(c95), esp = compute(conCapacidadEsperada(c95, { bloques: 0.9 }));
  assert.equal(weekSummary(nom, 0).red, false);
  assert.equal(weekSummary(esp, 0).red, true);
  const rojo = compute(applyOps(c, [{ t: 'cal', entry: { date: addDays(START, 1), line: 'bloques', tipo: 'festivo' } }]));
  assert.equal(weekSummary(rojo, 0).red, true);
  assert.equal(weekSummary(compute(conCapacidadEsperada(applyOps(c, [{ t: 'cal', entry: { date: addDays(START, 1), line: 'bloques', tipo: 'festivo' } }]), { bloques: 0.9 })), 0).red, true);
  assert.deepEqual(compute(c95).rows.bloque, nom.rows.bloque);
});

test('D: con la historia fija el aviso sale solo para Ponqué Gala Natural x 60 g, jueves, 8 de 12', () => {
  const c = buildExample(), r = compute(c);
  const corre = (pid, dia) => !!r.rows[pid]?.[dia]?.run;
  const av = avisosAjuste(H.ajustes, corre);
  assert.deepEqual(av.map((x) => [x.prod, x.dia, x.sentido, x.veces, x.de]), [['torta', 3, 'baja', 8, 12]]);
  assert.equal(c.products.find((p) => p.id === 'torta').nombre, 'Ponqué Gala Natural x 60 g');
});
test('D: si el producto no corre ese día en el plan, no aparece', () => {
  assert.deepEqual(avisosAjuste(H.ajustes, () => false), []);
  const c = buildExample(); c.products.find((p) => p.id === 'torta').dias = [2, 4];
  const r = compute(c);
  assert.deepEqual(avisosAjuste(H.ajustes, (pid, dia) => !!r.rows[pid]?.[dia]?.run), []);
});
