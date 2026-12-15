import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, addDays } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';
import { crearOficial, siguienteNumero, compararVersiones, planMatriz, etiqueta } from '../src/versiones.js';
import { confirmar, estadoConf, listaPlantas, alertasConfirmacion, planCerrado, filasPorPlanta, planeadoSemana, clave } from '../src/confirmacion.js';

const D = (n) => addDays(START, n);

test('Las versiones oficiales se numeran por semana', () => {
  const cfg = buildExample();
  const v1 = crearOficial({ cfg, oficiales: [], cuando: 'x' });
  assert.equal(v1.n, 1);
  assert.equal(v1.id, `${START}-v1`);
  const v2 = crearOficial({ cfg, oficiales: [v1], cuando: 'y' });
  assert.equal(v2.n, 2);
  assert.equal(siguienteNumero([v1, v2], START), 3);
  assert.equal(siguienteNumero([v1, v2], D(7)), 1); // otra semana empieza en 1
  assert.match(etiqueta(v2), /^v2 · semana del 14\/12$/);
});

test('Una versión oficial es una copia: cambiar el plan después no la toca', () => {
  const cfg = buildExample();
  const v1 = crearOficial({ cfg, oficiales: [], cuando: 'x' });
  const antes = JSON.stringify(v1);
  cfg.need.bloque[D(0)].cedi = 99999; cfg.inventory.torta = 1; cfg.lines.bloques.ritmo = 1;
  assert.equal(JSON.stringify(v1), antes);
  assert.equal(v1.cfg.need.bloque[D(0)].cedi, 1000);
});

test('Comparar dos versiones: lista exactamente lo que cambió en el plan final y en la necesidad', () => {
  const cfg = buildExample();
  const v1 = crearOficial({ cfg, oficiales: [], cuando: 'x' });
  const cfg2 = applyOps(cfg, [{ t: 'need', prod: 'torta', date: D(3), flujo: 'cedi', val: 800, antes: 1000 }]);
  const v2 = crearOficial({ cfg: cfg2, oficiales: [v1], cuando: 'y' });
  const c = compararVersiones(v1, v2);
  assert.deepEqual(c.need.map((x) => [x.prod, x.date, x.a, x.b]), [['torta', D(3), 1000, 800]]);
  assert.ok(c.plan.length >= 1 && c.plan.every((x) => x.prod === 'torta'));
  assert.equal(c.plan.reduce((s, x) => s + x.diff, 0), -200);
  assert.equal(c.mismoHorizonte, true);
});

test('Comparar una versión consigo misma no da diferencias; contra el plan en trabajo sí', () => {
  const cfg = buildExample();
  const v1 = crearOficial({ cfg, oficiales: [], cuando: 'x' });
  assert.deepEqual(compararVersiones(v1, v1).plan, []);
  const trabajo = { cfg: applyOps(cfg, [{ t: 'cal', entry: { date: D(1), line: '*', tipo: 'festivo' } }]) };
  const c = compararVersiones(v1, trabajo);
  assert.ok(c.plan.length > 0);
  assert.ok(c.rojasB.includes(0) && !c.rojasA.includes(0)); // el festivo pone la semana 1 en rojo
});

test('Comparar con horizontes distintos solo mira las fechas en común', () => {
  const cfg = buildExample(), otra = { ...cfg, startDate: D(7) };
  const c = compararVersiones({ cfg }, { cfg: otra });
  assert.equal(c.mismoHorizonte, false);
  assert.equal(c.desde, D(7));
});

test('Confirmación: solo con el plan cerrado (Ajustado u Oficial)', () => {
  assert.deepEqual([0, 1, 2, 3].map(planCerrado), [false, false, true, true]);
});

test('Confirmar 100 %, parcial con motivo obligatorio y quién confirma obligatorio', () => {
  const cfg = buildExample(), res = compute(cfg);
  const plan = planeadoSemana(res, 0, 'bloque'); // 6.000
  let conf = {};
  assert.throws(() => confirmar(conf, { weekStart: START, prod: 'bloque', plan, cant: plan, por: '' }), /quién confirma/);
  assert.throws(() => confirmar(conf, { weekStart: START, prod: 'bloque', plan, cant: 5000, por: 'Jefe', motivo: '' }), /motivo/);
  assert.throws(() => confirmar(conf, { weekStart: START, prod: 'bloque', plan, cant: -1, por: 'Jefe', motivo: 'x' }), /cantidad/);
  conf = confirmar(conf, { weekStart: START, prod: 'bloque', plan, cant: plan, por: 'Jefe de planta', cuando: 't' });
  assert.equal(estadoConf(conf[clave(START, 'bloque')], plan), 'confirmada');
  const c2 = confirmar(conf, { weekStart: START, prod: 'torta', plan: 6000, cant: 5000, por: 'Jefe', motivo: 'falta empaque', cuando: 't' });
  assert.equal(estadoConf(c2[clave(START, 'torta')], 6000), 'parcial');
  assert.deepEqual(Object.keys(conf), [clave(START, 'bloque')]); // no modifica el original
});

test('Listado por planta: planeado, confirmado y diferencia', () => {
  const cfg = buildExample(), res = compute(cfg);
  let conf = confirmar({}, { weekStart: START, prod: 'torta', plan: 6000, cant: 5000, por: 'Jefe', motivo: 'empaque', cuando: 't' });
  const l = listaPlantas(cfg, res, 0, conf);
  assert.deepEqual(l.map((x) => x.planta), ['Planta Chocoramo', 'Planta Ponqués', 'Planta Pasabocas']);
  const torta = l.find((x) => x.planta === 'Planta Ponqués').items.find((i) => i.prod === 'torta');
  assert.deepEqual([torta.planeado, torta.confirmado, torta.diff, torta.estado], [6000, 5000, -1000, 'parcial']);
  const bloque = l.find((x) => x.planta === 'Planta Ponqués').items.find((i) => i.prod === 'bloque');
  assert.equal(bloque.estado, 'pendiente');
});

test('Una confirmación menor genera alerta de segunda ronda', () => {
  const cfg = buildExample(), res = compute(cfg);
  const conf = confirmar({}, { weekStart: START, prod: 'torta', plan: 6000, cant: 5000, por: 'Jefe', motivo: 'empaque', cuando: 't' });
  const a = alertasConfirmacion(cfg, res, 0, conf);
  assert.equal(a.length, 1);
  assert.match(a[0].text, /Planta Ponqués confirmó 5\.000 de 6\.000 de Ponqué Gala Natural x 60 g: quedan 1\.000 sin confirmar. Segunda ronda\./);
});

test('Si el plan cambia después de confirmar, queda «por reconfirmar»', () => {
  const cfg = buildExample();
  const conf = confirmar({}, { weekStart: START, prod: 'bloque', plan: 6000, cant: 6000, por: 'Jefe', cuando: 't' });
  const cfg2 = applyOps(cfg, [{ t: 'need', prod: 'bloque', date: D(1), flujo: 'cedi', val: 1300, antes: 1000 }]);
  const res2 = compute(cfg2);
  const it = listaPlantas(cfg2, res2, 0, conf).find((x) => x.planta === 'Planta Ponqués').items.find((i) => i.prod === 'bloque');
  assert.equal(it.estado, 'por reconfirmar');
  const a = alertasConfirmacion(cfg2, res2, 0, conf);
  assert.match(a[0].text, /el plan cambió.*6\.000 → 6\.300.*reconfirmar/);
  assert.equal(alertasConfirmacion(cfg, compute(cfg), 0, conf).length, 0); // sin cambio, sin alerta
});

test('Exportar por planta: una hoja por planta con lo planeado y lo confirmado', () => {
  const cfg = buildExample(), res = compute(cfg);
  const conf = confirmar({}, { weekStart: START, prod: 'bloque', plan: 6000, cant: 6000, por: 'Jefe', cuando: 't' });
  const hojas = filasPorPlanta(cfg, res, 0, conf);
  assert.equal(hojas.length, 3);
  const b = hojas.find((h) => h.planta === 'Planta Ponqués');
  assert.equal(b.filas[0][0], 'Producto');
  const fila = b.filas.find((f) => f[0] === 'Ponqué Ramo Tradicional x 230 g');
  assert.equal(fila[1], 1000); // lunes
  assert.deepEqual(fila.slice(8, 12), [6000, 6000, 0, 'confirmada']);
});
