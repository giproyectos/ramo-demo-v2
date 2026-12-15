import test from 'node:test';
import assert from 'node:assert/strict';
import { puede, validarCambio, sellar, ROLES } from '../src/permisos.js';
import { buildExample } from '../src/data.js';

const base = () => ({ cfg: buildExample(), estado: 0, sequences: {}, seqName: 'x', scenarios: [], history: [], versions: [], source: 'Datos de ejemplo', oficiales: [], confirmaciones: {} });
const clone = (o) => JSON.parse(JSON.stringify(o));
const U = (rol, planta = '') => ({ usuario: rol, nombre: ROLES[rol], rol, planta });

test('Capacidades por rol', () => {
  assert.deepEqual(['admin', 'produccion', 'distribucion', 'planta', 'direccion'].map((r) => puede(r, 'plan')), [true, true, false, false, false]);
  assert.deepEqual(['admin', 'produccion', 'distribucion', 'planta', 'direccion'].map((r) => puede(r, 'datos')), [true, true, true, false, false]);
  assert.deepEqual(['admin', 'produccion', 'distribucion', 'planta', 'direccion'].map((r) => puede(r, 'confirmar')), [true, true, false, true, false]);
  assert.deepEqual(['admin', 'produccion'].map((r) => puede(r, 'usuarios')), [true, false]);
  assert.ok(['admin', 'produccion', 'distribucion', 'planta', 'direccion'].every((r) => puede(r, 'ver')));
});

test('Sin cambios, cualquiera pasa (un lector no cambia nada)', () => {
  const a = base();
  assert.equal(validarCambio(U('direccion'), a, clone(a)).ok, true);
});

test('Dirección y Planta no pueden tocar el plan', () => {
  const a = base(), b = clone(a); b.estado = 2;
  for (const r of ['direccion', 'planta', 'distribucion']) assert.equal(validarCambio(U(r, 'Planta Ponqués'), a, b).ok, false, r);
  assert.equal(validarCambio(U('produccion'), a, b).ok, true);
});

test('Distribución solo cambia necesidad, inventario, órdenes y corte', () => {
  const a = base();
  const ok = clone(a); ok.cfg.need.bloque['2026-12-14'].cedi = 1234; ok.cfg.inventory.torta = 5; ok.cfg.orders.torta = [{ date: '2026-12-15', qty: 10 }]; ok.cfg.corte = '2026-12-15';
  assert.equal(validarCambio(U('distribucion'), a, ok).ok, true);
  const mal = clone(a); mal.cfg.lines.bloques.ritmo = 1;
  const r = validarCambio(U('distribucion'), a, mal);
  assert.equal(r.ok, false); assert.match(r.motivo, /cfg\.lines/);
  const mal2 = clone(ok); mal2.estado = 3;
  assert.equal(validarCambio(U('distribucion'), a, mal2).ok, false);
});

test('Distribución puede cargar un archivo (versión y origen) pero no restaurar otra cosa', () => {
  const a = base(), b = clone(a);
  b.versions = [{ when: 'x', cfg: clone(a.cfg), source: 's' }]; b.source = 'Archivo n.xlsx'; b.cfg.inventory.torta = 1;
  b.history = [{ when: 'x', who: 'yo', what: 'Carga', causa: 'Carga' }];
  assert.equal(validarCambio(U('distribucion'), a, b).ok, true);
  const c = clone(b); c.versions = [{ when: 'x', cfg: { inventada: true }, source: 'falsa' }, ...b.versions];
  assert.equal(validarCambio(U('distribucion'), a, c).ok, false);
});

test('El historial solo crece por delante', () => {
  const a = base(); a.history = [{ what: 'a' }, { what: 'b' }];
  const ok = clone(a); ok.history.unshift({ what: 'c' });
  assert.equal(validarCambio(U('produccion'), a, ok).ok, true);
  const editado = clone(a); editado.history[1].what = 'cambiado';
  assert.match(validarCambio(U('produccion'), a, editado).motivo, /historial/);
  const borrado = clone(a); borrado.history = [];
  assert.equal(validarCambio(U('produccion'), a, borrado).ok, false);
});

test('Las versiones oficiales son inmutables: solo se agregan', () => {
  const a = base(); a.oficiales = [{ id: 'v1', n: 1, cfg: {} }];
  const ok = clone(a); ok.oficiales.push({ id: 'v2', n: 2, cfg: {} });
  assert.equal(validarCambio(U('produccion'), a, ok).ok, true);
  const mod = clone(a); mod.oficiales[0].n = 9;
  assert.match(validarCambio(U('produccion'), a, mod).motivo, /inmutables/);
  const del = clone(a); del.oficiales = [];
  assert.equal(validarCambio(U('admin'), a, del).ok, false);
});

test('Planta solo confirma sus productos y no borra confirmaciones', () => {
  const a = base(), b = clone(a);
  b.confirmaciones['2026-12-14|bloque'] = { plan: 1, cant: 1, motivo: '', por: 'x', when: 't' };
  assert.equal(validarCambio(U('planta', 'Planta Ponqués'), a, b).ok, true);
  assert.match(validarCambio(U('planta', 'Planta Pasabocas'), a, b).motivo, /Solo puedes confirmar los productos de Planta Pasabocas/);
  const c = clone(b), d = clone(b); delete d.confirmaciones['2026-12-14|bloque'];
  assert.match(validarCambio(U('planta', 'Planta Ponqués'), b, d).motivo, /no se borran/);
  assert.equal(validarCambio(U('direccion'), a, b).ok, false);
  assert.equal(validarCambio(U('produccion'), a, b).ok, true); // Producción confirma en nombre de la planta
});

test('La primera publicación solo la hace Producción', () => {
  const b = base();
  assert.equal(validarCambio(U('produccion'), null, b).ok, true);
  assert.equal(validarCambio(U('distribucion'), null, b).ok, false);
  assert.equal(validarCambio(U('produccion'), null, { cfg: {} }).ok, false);
});

test('Sellar: el servidor pone el nombre real en lo nuevo y no toca lo anterior', () => {
  const a = base(); a.history = [{ who: 'Ana', what: 'vieja' }];
  const b = clone(a); b.history.unshift({ who: 'FALSO', what: 'nueva' });
  b.confirmaciones['2026-12-14|bloque'] = { plan: 1, cant: 1, por: 'FALSO', when: 't' };
  b.oficiales = [{ id: 'v1', autor: 'FALSO' }];
  const s = sellar({ rol: 'planta', nombre: 'Jefe Bloques' }, a, b);
  assert.equal(s.history[0].who, 'Jefe Bloques');
  assert.equal(s.history[1].who, 'Ana');
  assert.equal(s.confirmaciones['2026-12-14|bloque'].por, 'Jefe Bloques');
  assert.equal(s.oficiales[0].autor, 'Jefe Bloques');
  assert.equal(b.history[0].who, 'FALSO'); // no modifica la entrada
});
