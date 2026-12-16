import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNum, parseDate, parseUpload } from '../src/upload.js';
import { buildExample, START } from '../src/data.js';
import { addDays, applyOps } from '../src/engine.js';

test('parseNum: números de Excel, decimales con punto o coma y miles con punto', () => {
  assert.equal(parseNum(812.5), 812.5);
  assert.equal(parseNum('812.5'), 812.5);
  assert.equal(parseNum('1234.5'), 1234.5);
  assert.equal(parseNum('1,5'), 1.5);
  assert.equal(parseNum('1.500'), 1500);
  assert.equal(parseNum('1.234.567'), 1234567);
  assert.equal(parseNum('1.500,25'), 1500.25);
  assert.equal(parseNum('1,500.25'), 1500.25);
  assert.equal(parseNum(' 2 000 '), 2000);
  assert.equal(parseNum(0), 0);
});

test('parseNum: lo negativo, lo ambiguo y lo que no es número se rechaza', () => {
  for (const v of [-5, '-5', '1,500', '1,2,3', '1.2.3', 'abc', '', null, undefined, NaN, '12 kg']) assert.equal(parseNum(v), null, String(v));
});

test('parseDate: ISO, dd/mm/aaaa, serie de Excel y Date; fechas imposibles se rechazan', () => {
  assert.equal(parseDate('2026-12-07'), '2026-12-07');
  assert.equal(parseDate('7/12/2026'), '2026-12-07');
  assert.equal(parseDate(46363), '2026-12-07'); // serie de Excel
  assert.equal(parseDate(new Date('2026-12-07T00:00:00Z')), '2026-12-07');
  assert.equal(parseDate('2026-02-30'), null);
  assert.equal(parseDate('7/12/26'), null);
  assert.equal(parseDate('hoy'), null);
});

test('Carga: los decimales llegan sin multiplicarse por 10', () => {
  const cfg = buildExample();
  const { c, errors } = parseUpload({ necesidad: [{ producto: 'picante', fecha: START, cantidad: '812.5', flujo: 'cedi' }] }, cfg);
  assert.equal(c.need.picante[START].cedi, 812.5);
  assert.deepEqual(errors, []);
});

test('Carga: las fechas fuera del horizonte se avisan y no se pierden en silencio', () => {
  const cfg = buildExample();
  const { c, avisos: errors } = parseUpload({ necesidad: [
    { producto: 'picante', fecha: START, cantidad: 10, flujo: 'cedi' },
    { producto: 'picante', fecha: '2027-06-01', cantidad: 99, flujo: 'cedi' },
  ] }, cfg);
  assert.equal(c.need.picante['2027-06-01'], undefined);
  assert.ok(errors.some((e) => /fuera de las 13 semanas/.test(e) && /necesidad/.test(e)));
});

test('Carga: inventario y órdenes solo reemplazan lo que el archivo trae', () => {
  const cfg = buildExample(); // torta 2000, ramito 4000; picante con una orden
  const { c, diff } = parseUpload({ inventario_y_ordenes: [{ producto: 'torta', tipo: 'inventario', fecha: START, cantidad: 500 }] }, cfg);
  assert.equal(c.inventory.torta, 500);
  assert.equal(c.inventory.ramito, 4000); // no venía: se conserva
  assert.deepEqual(c.orders.picante, cfg.orders.picante); // no venía: se conserva
  assert.ok(diff.some((d) => /Torta/.test(d)));
  const r2 = parseUpload({ inventario_y_ordenes: [{ producto: 'picante', tipo: 'orden', fecha: addDays(START, 2), cantidad: 700 }] }, cfg);
  assert.deepEqual(r2.c.orders.picante, [{ date: addDays(START, 2), qty: 700 }]);
  assert.equal(r2.c.inventory.torta, 2000);
});

test('Carga: cantidades, fechas, flujos y líneas inválidos se reportan con hoja y fila', () => {
  const cfg = buildExample();
  const { errors } = parseUpload({
    necesidad: [{ producto: 'picante', fecha: START, cantidad: '1,500', flujo: 'cedi' }, { producto: 'picante', fecha: 'x', cantidad: 5 }, { producto: 'picante', fecha: START, cantidad: 5, flujo: 'zzz' }],
    ritmos_y_turnos: [{ linea: 'nada', ritmo: 1 }],
  }, cfg);
  assert.ok(errors.some((e) => /necesidad, fila 2/.test(e)));
  assert.ok(errors.some((e) => /necesidad, fila 3.*fecha/.test(e)));
  assert.ok(errors.some((e) => /necesidad, fila 4.*flujo/.test(e)));
  assert.ok(errors.some((e) => /ritmos_y_turnos, fila 2/.test(e)));
});

test('Carga: un archivo sin ninguna hoja esperada da error y no cambia nada', () => {
  const cfg = buildExample();
  const { c, errors, diff } = parseUpload({}, cfg);
  assert.equal(errors.length, 1);
  assert.deepEqual(diff, []);
  assert.deepEqual(c, cfg);
});

test('Ediciones manuales: una carga que las pisa las lista aparte y quita la marca; lo que no cambia conserva la marca', () => {
  const cfg = applyOps(buildExample(), [
    { t: 'need', prod: 'bloque', date: START, flujo: 'cedi', val: 777, antes: 0 },
    { t: 'inventory', prod: 'ramito', val: 1, antes: 4000 },
  ]);
  assert.ok(cfg.editados[`need|bloque|${START}|cedi`] && cfg.editados['inv|ramito']);
  const r = parseUpload({
    necesidad: [{ producto: 'Bloque', fecha: START, flujo: 'cedi', cantidad: 5000 }],
    inventario_y_ordenes: [{ producto: 'Ramito', tipo: 'inventario', fecha: START, cantidad: 1 }],
  }, cfg);
  assert.equal(r.pisadas.length, 1);
  assert.match(r.pisadas[0], /Necesidad de Bloque.*editado a mano \(777\).*5\.000/);
  assert.equal(r.c.editados[`need|bloque|${START}|cedi`], undefined);
  assert.equal(r.c.editados['inv|ramito'], 1);
});

test('Ediciones manuales: deshacer (no aplicar la operación) no deja marca', () => {
  assert.equal(buildExample().editados, undefined);
});

test('Carga: un producto que no existe se omite con aviso y el resto se aplica; un error de número sigue bloqueando', () => {
  const cfg = buildExample();
  const ok = parseUpload({ necesidad: [
    { producto: 'picante', fecha: START, cantidad: 777, flujo: 'cedi' },
    { producto: 'Producto Fantasma', fecha: START, cantidad: 50, flujo: 'cedi' },
    { producto: 'otro-que-no-esta', fecha: START, cantidad: 60, flujo: 'cedi' },
  ] }, cfg);
  assert.deepEqual(ok.errors, []);
  assert.ok(ok.avisos.some((a) => /Producto Fantasma/.test(a) && /otro-que-no-esta/.test(a) && /se omiten/.test(a)));
  assert.equal(ok.c.need.picante[START].cedi, 777);
  assert.ok(ok.diff.length > 0);
  const mal = parseUpload({ necesidad: [
    { producto: 'picante', fecha: START, cantidad: -5, flujo: 'cedi' },
    { producto: 'Producto Fantasma', fecha: START, cantidad: 50, flujo: 'cedi' },
  ] }, cfg);
  assert.ok(mal.errors.some((e) => /necesidad, fila 2/.test(e)));
});
