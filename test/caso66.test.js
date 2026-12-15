// Los tres casos de la sección 6.6 de la especificación y el festivo del lunes, dejados como prueba para que no vuelvan a fallar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, addDays, weekSummary } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';

const D = (n) => addDays(START, n);
const festivo = (n, line) => ({ t: 'cal', entry: { date: D(n), line, tipo: 'festivo' } });
const uso = (res) => res.lineDay.bloques.slice(0, 7).map((x) => (x.avail ? Math.round((100 * x.req) / x.avail) : null));
const saldos = (res, p) => res.rows[p].slice(0, 7).map((r) => Math.round(r.saldo));

test('6.6 caso 1: semana base de Bloques, 31 % y 78 % de uso', () => {
  const res = compute(buildExample());
  assert.deepEqual(uso(res), [31, 78, 31, 78, 31, 78, null]);
  assert.equal(weekSummary(res, 0).estado, 'cabe');
});

test('6.6 caso 2: martes festivo, 188 % el lunes y Bloque en −800, −1.800, −2.800', () => {
  const res = compute(applyOps(buildExample(), [festivo(1, 'bloques')]));
  assert.equal(uso(res)[0], 188);
  assert.deepEqual(saldos(res, 'bloque').slice(3, 6), [-800, -1800, -2800]);
  assert.equal(weekSummary(res, 0).estado, 'nocabe');
});

test('6.6 caso 3: martes festivo con el lunes en 2 turnos, 94 % y todo cubierto', () => {
  const res = compute(applyOps(buildExample(), [festivo(1, 'bloques'), { t: 'turnos', line: 'bloques', date: D(0), turnos: 2 }]));
  assert.equal(uso(res)[0], 94);
  assert.ok(saldos(res, 'bloque').every((s) => s >= 0));
  assert.equal(weekSummary(res, 0).unmet, 0);
});

test('Festivo el lunes (todas las líneas): rojo solo en Chocoramo fracción x 65 g, Chocoramo paquete x 5, Bloque y Tostacos Picante 200 g', () => {
  const cfg = applyOps(buildExample(), [festivo(0, '*')]), res = compute(cfg);
  const rojos = cfg.products.filter((p) => res.rows[p.id].slice(0, 7).some((r) => r.saldo < 0)).map((p) => p.id).sort();
  assert.deepEqual(rojos, ['bloque', 'choco-u', 'choco-x5', 'picante']);
});
