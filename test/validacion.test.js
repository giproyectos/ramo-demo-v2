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
  const c = buildExample(); c.need.bloque['2026-12-14'].cedi = 1e12; c.lines.bloques.ritmo = 'abc'; c.lines.maiz.turnos[0] = 9;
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

// ---- Segunda revisión: P1 a P6 ----
import { validarCambio } from '../src/permisos.js';
import { parseUpload } from '../src/upload.js';
import { compute, applyOps, rollWeek, addDays, weekSummary } from '../src/engine.js';
import { START } from '../src/data.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const estadoDe = (cfg) => ({ cfg, estado: 0, sequences: {}, seqName: 'x', scenarios: [], history: [], versions: [], source: 'ej', oficiales: [], confirmaciones: {}, enviado: null });
const prod = { nombre: 'Miguel', rol: 'produccion' };

test('P1: validarCambio rechaza ritmo «abc», necesidad negativa o enorme y deja pasar lo válido', () => {
  const antes = estadoDe(buildExample());
  const ok = clone(antes); ok.cfg.need.bloque['2026-12-14'] = { cedi: 1500 };
  assert.equal(validarCambio(prod, antes, ok).ok, true);
  for (const f of [(e) => { e.cfg.lines.bloques.ritmo = 'abc'; }, (e) => { e.cfg.need.bloque['2026-12-14'] = { cedi: -5 }; }, (e) => { e.cfg.need.bloque['2026-12-14'] = { cedi: 1e12 }; }]) {
    const mal = clone(antes); f(mal);
    const r = validarCambio(prod, antes, mal);
    assert.equal(r.ok, false); assert.equal(r.invalido, true); assert.match(r.motivo, /no válidos/);
  }
});

test('P1: solo se culpa de lo que el cambio introduce, no de datos viejos', () => {
  const sucio = estadoDe(buildExample()); sucio.cfg.need.bloque['2026-12-14'] = { cedi: -5 };
  const mismo = clone(sucio); mismo.cfg.need.torta['2026-12-14'] = { cedi: 100 };
  assert.equal(validarCambio(prod, sucio, mismo).ok, true, 'el dato viejo no bloquea un cambio ajeno');
  const peor = clone(sucio); peor.cfg.need.torta['2026-12-14'] = { cedi: -9 };
  assert.equal(validarCambio(prod, sucio, peor).ok, false);
});

test('P2: la carga rechaza 9 turnos y ritmo 0 con hoja y fila', () => {
  const cfg = buildExample();
  const r1 = parseUpload({ ritmos_y_turnos: [{ linea: 'bloques', ritmo: 400, L: 9 }] }, cfg);
  assert.ok(r1.errors.some((e) => /ritmos_y_turnos, fila 2.*turnos/.test(e)), r1.errors.join('|'));
  const r2 = parseUpload({ ritmos_y_turnos: [{ linea: 'bloques', ritmo: 0 }] }, cfg);
  assert.ok(r2.errors.some((e) => /ritmos_y_turnos, fila 2.*ritmo/.test(e)), r2.errors.join('|'));
  const r3 = parseUpload({ ritmos_y_turnos: [{ linea: 'bloques', ritmo: 420, L: 2 }] }, cfg);
  assert.deepEqual(r3.errors, []);
});

test('P3: el inventario negativo se carga; la necesidad y las órdenes negativas se rechazan', () => {
  const cfg = buildExample();
  const r = parseUpload({ inventario_y_ordenes: [{ producto: 'bloque', tipo: 'inventario', fecha: START, cantidad: -2800 }] }, cfg);
  assert.deepEqual(r.errors, []); assert.equal(r.c.inventory.bloque, -2800);
  const t = parseUpload({ inventario_y_ordenes: [{ producto: 'bloque', tipo: 'inventario', fecha: START, cantidad: '-2.800' }] }, cfg);
  assert.equal(t.c.inventory.bloque, -2800);
  assert.ok(parseUpload({ necesidad: [{ producto: 'bloque', fecha: START, cantidad: -5, flujo: 'cedi' }] }, cfg).errors.length > 0);
  assert.ok(parseUpload({ inventario_y_ordenes: [{ producto: 'bloque', tipo: 'orden', fecha: START, cantidad: -5 }] }, cfg).errors.length > 0);
  assert.ok(parseUpload({ inventario_y_ordenes: [{ producto: 'bloque', tipo: 'inventario', fecha: START, cantidad: -1e12 }] }, cfg).errors.length > 0);
});

test('P3: ida y vuelta con inventario negativo tras abrir una semana con rojo', () => {
  const festivo = applyOps(buildExample(), [{ t: 'cal', entry: { date: addDays(START, 1), line: 'bloques', tipo: 'festivo' } }]);
  const rolled = rollWeek(festivo);
  const neg = Object.entries(rolled.inventory).filter(([, v]) => v < 0);
  assert.ok(neg.length > 0, 'hay inventario negativo tras abrir la semana');
  // lo que escribe la plantilla: producto, tipo, fecha, cantidad
  const filas = rolled.products.filter((p) => rolled.inventory[p.id]).map((p) => ({ producto: p.id, tipo: 'inventario', fecha: rolled.corte, cantidad: rolled.inventory[p.id] }));
  const r = parseUpload({ inventario_y_ordenes: filas }, rolled);
  assert.deepEqual(r.errors, []);
  for (const [id, v] of neg) assert.equal(r.c.inventory[id], v);
});

test('P4: paradas, ajustes y stock fuera de rango se rechazan antes de entrar al borrador', () => {
  assert.ok(!validarOp({ t: 'cal', entry: { date: START, line: 'bloques', tipo: 'parada', horas: -3 } }).ok);
  assert.ok(!validarOp({ t: 'cal', entry: { date: START, line: 'bloques', tipo: 'parada', horas: 30 } }).ok);
  assert.ok(validarOp({ t: 'cal', entry: { date: START, line: 'bloques', tipo: 'festivo', horas: null } }).ok);
  assert.ok(validarOp({ t: 'cal', entry: { date: START, line: 'bloques', tipo: 'parada', horas: 4 } }).ok);
  assert.ok(!validarOp({ t: 'adjust', prod: 'bloque', date: START, delta: 1e12 }).ok);
  assert.ok(validarOp({ t: 'adjust', prod: 'bloque', date: START, delta: -500 }).ok);
  assert.ok(!validarOp({ t: 'stock', prod: 'bloque', week: START, val: { metodo: 'fijo', cantidad: -1 } }).ok);
  assert.ok(!validarOp({ t: 'stock', prod: 'bloque', week: START, val: { metodo: 'cobertura', diasCobertura: 999 } }).ok);
  assert.ok(validarOp({ t: 'stock', prod: 'bloque', week: START, val: { metodo: 'fijo', cantidad: 2000 } }).ok);
});
