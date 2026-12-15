import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyOps, addDays } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';
import { crearOficial } from '../src/versiones.js';
import { generarSalida, filasSap, celda, sha256, ordenId } from '../src/sap.js';

const oficial = (cfg, oficiales = []) => crearOficial({ cfg, oficiales, cuando: '1 dic', nota: '' });
const v1 = () => oficial(buildExample());
const D = (n) => addDays(START, n);

test('Primera versión: solo CREAR, un archivo por planta, con las cantidades del plan final', async () => {
  const o = v1(), s = await generarSalida(o, null, addDays);
  assert.deepEqual(s.archivos.map((a) => a.planta), ['Planta Chocoramo', 'Planta Pasabocas', 'Planta Ponqués']);
  assert.equal(s.resumen.borrar, 0);
  const bl = s.archivos.find((a) => a.planta === 'Planta Ponqués');
  const lineas = bl.contenido.trim().split('\r\n');
  assert.equal(lineas[0], 'accion;planta;linea;codigo_producto;producto;fecha;cantidad;unidad;orden_provisional;version;reemplaza_version');
  assert.ok(lineas.every((l, i) => i === 0 || l.startsWith('CREAR;Planta Ponqués;bloques;')));
  assert.ok(lineas.includes(`CREAR;Planta Ponqués;bloques;bloque;Ponqué Ramo Tradicional x 230 g;${D(0)};${o.plan.bloque[D(0)].e};unidades;P-${o.id}-bloque-${D(0).replace(/-/g, '')};v1;`));
  assert.equal(bl.filas, lineas.length - 1);
});

test('Segunda versión: BORRAR de lo que cambió con su orden anterior y CREAR de lo nuevo; lo que no cambió no se toca', async () => {
  const o1 = v1();
  const cfg2 = applyOps(buildExample(), [{ t: 'cal', entry: { date: D(1), line: 'bloques', tipo: 'festivo', horas: null, nota: '' } }, { t: 'turnos', line: 'bloques', date: D(0), turnos: 2 }]);
  const o2 = { ...oficial(cfg2, [o1]), n: 2, id: `${START}-v2` };
  const filas = filasSap(o2, o1, addDays);
  assert.ok(filas.length > 0);
  assert.ok(filas.every((f) => f.planta === 'Planta Ponqués'), 'solo cambió la planta de Bloques');
  const borra = filas.find((f) => f.accion === 'BORRAR' && f.cod === 'bloque' && f.fecha === D(1));
  assert.ok(borra, 'la corrida del martes se borra (era festivo)');
  assert.equal(borra.orden, ordenId(o1, 'bloque', D(1)), 'se borra con el número de orden de la v1');
  assert.equal(borra.version, 'v1');
  const crea = filas.find((f) => f.accion === 'CREAR' && f.cod === 'bloque' && f.fecha === D(0));
  assert.equal(crea.reemplaza, 'v1');
  assert.equal(crea.cant, o2.plan.bloque[D(0)].e);
  // cada CREAR de una fecha que ya tenía orden viene precedido de su BORRAR
  for (const c of filas.filter((f) => f.accion === 'CREAR' && f.reemplaza)) assert.ok(filas.some((f) => f.accion === 'BORRAR' && f.cod === c.cod && f.fecha === c.fecha));
});

test('Sin cambios entre versiones no hay filas', async () => {
  const o1 = v1(), o2 = { ...oficial(buildExample(), [o1]), n: 2, id: `${START}-v2` };
  assert.deepEqual(filasSap(o2, o1, addDays), []);
});

test('Determinista: misma versión, mismos bytes y misma huella; la huella coincide con SHA-256 de Node', async () => {
  const o = v1(), a = await generarSalida(o, null, addDays), b = await generarSalida(o, null, addDays);
  assert.deepEqual(a.archivos.map((x) => x.sha256), b.archivos.map((x) => x.sha256));
  for (const x of a.archivos) assert.equal(x.sha256, createHash('sha256').update(x.contenido).digest('hex'));
  const man = JSON.parse(a.manifiesto.contenido);
  assert.equal(man.archivos.length, 3);
  assert.deepEqual(man.archivos.map((x) => x.sha256), a.archivos.map((x) => x.sha256));
  assert.match(man.formato, /PROVISIONAL/);
});

test('Cambiar un solo valor cambia la huella del archivo de esa planta y no la de las otras', async () => {
  const o1 = v1(), cfg2 = applyOps(buildExample(), [{ t: 'adjust', prod: 'bloque', date: D(0), delta: 100, motivo: 'x' }]);
  const o1b = oficial(cfg2);
  const a = await generarSalida(o1, null, addDays), b = await generarSalida(o1b, null, addDays);
  const h = (s, p) => s.archivos.find((x) => x.planta === p).sha256;
  assert.notEqual(h(a, 'Planta Ponqués'), h(b, 'Planta Ponqués'));
  assert.equal(h(a, 'Planta Pasabocas'), h(b, 'Planta Pasabocas'));
});

test('CSV: separador y comillas se escapan y no se permite la inyección de fórmulas', () => {
  assert.equal(celda('a;b'), '"a;b"');
  assert.equal(celda('di "hola"'), '"di ""hola"""');
  assert.equal(celda('=CMD()'), "'=CMD()");
  assert.equal(celda('-5'), '-5');
  assert.equal(celda(1234), '1234');
});

test('SHA-256 de un texto conocido', async () => {
  assert.equal(await sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
