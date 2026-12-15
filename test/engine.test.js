import test from 'node:test';
import assert from 'node:assert/strict';
import { stockValue as sv, diasTotalesDe } from '../src/engine.js';
import { compute, applyOps, weekSummary, alerts, scheduleSet, stockObjetivo, repeatOps, addDays } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';

const D = (n) => addDays(START, n); // 0 = lunes

// Config mínima de un producto con una línea
function mini({ ritmo = 400, turnos = [1, 2, 1, 2, 1, 2, 0], dias = [0, 1], need = {}, inv = 0, orders = [], so = 0, factor = 1 } = {}) {
  return {
    startDate: START, nWeeks: 2,
    products: [{ id: 'p', nombre: 'P', familia: 'F', factor, linea: 'l', prioridad: 1, dias }],
    lines: { l: { nombre: 'L', ritmo, horasTurno: 8, cuadrilla: 'c', turnos } },
    need: { p: need }, inventory: { p: inv }, orders: { p: orders },
    stock: so ? { p: { default: { metodo: 'fijo', cantidad: so } } } : {},
    calendar: [], adjustments: {}, scheduleEdits: [], turnosByDate: {}, rules: [], ordersNetted: false,
  };
}
const bloqueNeed = () => Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [D(i), { cedi: 1000 }]));

test('6.6 plan de producción: 1.500 a producir, capacidad 1.400, 100 pendientes', () => {
  const c = mini({ ritmo: 175, turnos: [1, 1, 1, 1, 1, 1, 1], dias: [0], need: { [D(0)]: { cedi: 2000 } }, inv: 400, orders: [{ date: D(0), qty: 500 }], so: 400 });
  const r = compute(c).rows.p[0];
  assert.equal(r.planned, 1500);
  assert.equal(r.effective, 1400);
  assert.equal(r.sinCubrir, 100);
});

test('6.6 órdenes en curso contra capacidad (necesidad 400, capacidad 350)', () => {
  for (const [ord, plan, cabe] of [[200, 200, true], [50, 350, true], [0, 400, false]]) {
    const c = mini({ ritmo: 350 / 8, turnos: [1, 1, 1, 1, 1, 1, 1], dias: [0], need: { [D(0)]: { cedi: 400 } }, orders: ord ? [{ date: D(0), qty: ord }] : [] });
    const r = compute(c).rows.p[0];
    assert.equal(r.planned, plan);
    assert.equal(r.sinCubrir === 0, cabe);
  }
  const c0 = mini({ ritmo: 350 / 8, turnos: [1, 1, 1, 1, 1, 1, 1], dias: [0], need: { [D(0)]: { cedi: 400 } } });
  assert.equal(compute(c0).rows.p[0].sinCubrir, 50);
});

test('6.6 Bloque: semana base', () => {
  const res = compute(mini({ need: bloqueNeed() }));
  const [lun, mar] = res.lineDay.l;
  assert.equal(res.rows.p[0].planned, 1000);
  assert.ok(Math.abs(lun.req - 2.5) < 1e-9 && Math.round(lun.load * 100) === 31);
  assert.equal(res.rows.p[1].planned, 5000);
  assert.ok(Math.abs(mar.req - 12.5) < 1e-9 && Math.round(mar.load * 100) === 78);
  assert.equal(weekSummary(res, 0).red, false);
});

test('6.6 Bloque: martes festivo → rojo desde el jueves', () => {
  const c = mini({ need: bloqueNeed() });
  c.calendar.push({ date: D(1), line: '*', tipo: 'festivo' });
  const res = compute(c);
  assert.equal(res.rows.p[0].planned, 6000);
  assert.equal(Math.round(res.lineDay.l[0].load * 100), 188);
  assert.equal(res.rows.p[0].effective, 3200);
  assert.deepEqual([3, 4, 5].map((i) => res.rows.p[i].saldo), [-800, -1800, -2800]);
  assert.equal(res.rows.p[2].saldo, 200);
  assert.ok(alerts(res, 0).some((a) => a.tipo === 'saldo' && /Jueves/.test(a.text) && /800/.test(a.text)));
});

test('6.6 Bloque: martes festivo y lunes con 2 turnos → todo cubierto', () => {
  const c = mini({ need: bloqueNeed(), turnos: [2, 2, 1, 2, 1, 2, 0] });
  c.calendar.push({ date: D(1), line: '*', tipo: 'festivo' });
  const res = compute(c);
  assert.equal(res.rows.p[0].planned, 6000);
  assert.equal(Math.round(res.lineDay.l[0].load * 100), 94);
  assert.equal(weekSummary(res, 0).red, false);
});

test('Stock objetivo por cobertura cambia lo que hay que producir', () => {
  const c = mini({ ritmo: 1e6, dias: [0], need: { [D(0)]: { cedi: 1000 } } });
  const base = compute(c).rows.p[0].planned;
  c.stock = { p: { default: { metodo: 'cobertura', periodos: [2100, 2100], diasPeriodo: 21, diasCobertura: 3 } } };
  assert.equal(stockObjetivo(c, 'p', START), 300);
  assert.equal(compute(c).rows.p[0].planned, base + 300);
  c.stock.p.weeks = { [START]: { metodo: 'cobertura', periodos: [2100], diasPeriodo: 21, diasCobertura: 5 } };
  assert.equal(compute(c).rows.p[0].planned, base + 500);
});

test('Órdenes en curso se restan una sola vez; con "ya descontadas" no se restan', () => {
  const c = mini({ ritmo: 1e6, dias: [0], need: { [D(0)]: { cedi: 1000 } }, orders: [{ date: D(2), qty: 300 }] });
  assert.equal(compute(c).rows.p[0].planned, 700);
  assert.equal(compute(c).rows.p[2].saldo, 0); // 700 producidos + 300 de la orden − 1.000 de necesidad
  c.ordersNetted = true;
  assert.equal(compute(c).rows.p[0].planned, 1000);
});

test('Conversión: x5 consume 5 unidades productivas', () => {
  const c = mini({ ritmo: 1000, turnos: [1, 1, 1, 1, 1, 1, 1], dias: [0], need: { [D(0)]: { cedi: 400 } }, factor: 5 });
  const r = compute(c).rows.p[0];
  assert.equal(r.horas, 2); // 400*5/1000
});

test('Producto sin ritmo nunca queda en verde y no se limita', () => {
  const c = mini({ ritmo: null, dias: [0], need: { [D(0)]: { cedi: 500 } } });
  const res = compute(c);
  assert.equal(res.rows.p[0].status, 'sinritmo');
  assert.equal(res.rows.p[0].effective, 500);
  assert.ok(alerts(res, 0).some((a) => a.tipo === 'sinritmo'));
});

test('Semana base coincide con la tabla 5.1 y es verde', () => {
  const cfg = buildExample();
  const exp = { 'choco-u': [0, 1, 2, 3, 4, 5], 'choco-x5': [0, 1, 2, 3, 4, 5], bloque: [0, 1], torta: [2, 3], ramito: [4, 5], picante: [0, 1, 2], queso: [3], natural: [4, 5] };
  for (const [id, dias] of Object.entries(exp)) {
    const s = scheduleSet(cfg, id);
    assert.deepEqual([...Array(7).keys()].filter((i) => s.has(D(i))), dias, id);
  }
  const res = compute(cfg);
  assert.equal(weekSummary(res, 0).red, false);
  assert.equal(weekSummary(res, 6).red, true); // semana de promoción
});

test('Festivo el lunes marca a Chocoramo, Bloque y Picante y a nadie más', () => {
  const cfg = buildExample();
  const a = applyOps(cfg, [{ t: 'cal', entry: { date: D(0), line: '*', tipo: 'festivo' } }]);
  const base = compute(cfg), res = compute(a);
  const changed = cfg.products.filter((p) => res.rows[p.id][0].run !== base.rows[p.id][0].run).map((p) => p.id).sort();
  assert.deepEqual(changed, ['bloque', 'choco-u', 'choco-x5', 'picante']);
});

test('Invertir el maíz mueve los sabores y no cambia los turnos', () => {
  const cfg = buildExample();
  const a = applyOps(cfg, [{ t: 'invert', familia: 'Pasabocas', week: START }]);
  const days = (id) => { const s = scheduleSet(a, id); return [...Array(7).keys()].filter((i) => s.has(D(i))); };
  assert.deepEqual(days('natural'), [0, 1]);
  assert.deepEqual(days('queso'), [2]);
  assert.deepEqual(days('picante'), [3, 4, 5]);
  assert.deepEqual(a.lines.maiz.turnos, cfg.lines.maiz.turnos);
  assert.deepEqual(a.turnosByDate, cfg.turnosByDate);
});

test('Deshacer devuelve exactamente al estado anterior', () => {
  const cfg = buildExample();
  const snap = JSON.stringify(cfg);
  const ops = [{ t: 'move', prod: 'bloque', from: D(1), to: D(3) }, { t: 'invert', familia: 'Pasabocas', week: START }];
  const conAmbos = JSON.stringify(compute(applyOps(cfg, ops)));
  const sinElUltimo = JSON.stringify(compute(applyOps(cfg, ops.slice(0, 1))));
  assert.equal(JSON.stringify(cfg), snap); // aplicar cambios no modifica la configuración original
  assert.notEqual(conAmbos, sinElUltimo);
  assert.equal(JSON.stringify(compute(applyOps(cfg, ops.slice(0, 1)))), sinElUltimo); // deshacer = volver a calcular sin el último
  assert.equal(JSON.stringify(compute(applyOps(cfg, []))), JSON.stringify(compute(cfg)));
});

test('Intercambiar dos días intercambia todas las filas', () => {
  const cfg = buildExample();
  const a = applyOps(cfg, [{ t: 'swapDays', a: D(2), b: D(3) }]);
  const s = scheduleSet(a, 'torta');
  assert.ok(s.has(D(2)) && s.has(D(3))); // ya corría ambos: sin cambio
  const s2 = scheduleSet(a, 'queso');
  assert.ok(s2.has(D(2)) && !s2.has(D(3)));
});

test('Vigencia: las operaciones se repiten semana a semana', () => {
  const ops = repeatOps([{ t: 'invert', familia: 'Pasabocas', week: START }, { t: 'adjust', prod: 'bloque', date: D(0), delta: 5, motivo: 'x' }], 3);
  assert.equal(ops.filter((o) => o.t === 'invert').length, 3);
  assert.equal(ops.filter((o) => o.t === 'adjust').length, 1);
  assert.equal(ops[2].week, addDays(START, 14));
});

test('Alerta: cuadrilla en dos líneas y regla de día no permitido', () => {
  const cfg = buildExample();
  cfg.lines.maiz.cuadrilla = 'Cuadrilla ponqués'; // comparten cuadrilla
  cfg.rules = [{ tipo: 'dia_no_permitido', prod: 'queso', dia: 3 }];
  const al = alerts(compute(cfg), 0);
  assert.ok(al.some((a) => a.tipo === 'cuadrilla'));
  assert.ok(al.some((a) => a.tipo === 'regla'));
});

test('Ajuste con motivo cambia lo que se produce', () => {
  const cfg = buildExample();
  const a = applyOps(cfg, [{ t: 'adjust', prod: 'bloque', date: D(0), delta: 200, motivo: 'pedido especial' }]);
  assert.equal(compute(a).rows.bloque[0].planned, compute(cfg).rows.bloque[0].planned + 200);
});

test('Vigencia: un festivo o una parada no se repiten cada semana', () => {
  const ops = repeatOps([
    { t: 'cal', entry: { date: D(1), line: '*', tipo: 'festivo' } },
    { t: 'turnos', line: 'bloques', date: D(0), turnos: 2 },
  ], 4);
  assert.equal(ops.filter((o) => o.t === 'cal').length, 1);
  assert.equal(ops.filter((o) => o.t === 'turnos').length, 4);
});

test('A1: un producto sin ritmo no deja la semana en «cabe»; el rojo real se muestra y se avisa aparte', () => {
  const sin = weekSummary(compute(mini({ ritmo: null, dias: [0], need: { [D(0)]: { cedi: 500 } } })), 0);
  assert.equal(sin.estado, 'sincalcular');
  assert.deepEqual(sin.sinRitmo, ['P']);
  assert.equal(sin.red, false);
  const ok = weekSummary(compute(mini({ dias: [0], need: { [D(0)]: { cedi: 100 } } })), 0);
  assert.equal(ok.estado, 'cabe');
  assert.deepEqual(ok.sinRitmo, []);
  const rojo = weekSummary(compute(mini({ ritmo: 10, turnos: [1, 1, 1, 1, 1, 1, 1], dias: [0], need: { [D(0)]: { cedi: 5000 } } })), 0);
  assert.equal(rojo.estado, 'nocabe');
});

test('A1: con el ejemplo y el ritmo de una línea vacío, ninguna semana con ese producto dice «cabe»', () => {
  const c = buildExample(); c.lines.maiz.ritmo = null;
  const res = compute(c);
  const s0 = weekSummary(res, 0);
  assert.notEqual(s0.estado, 'cabe');
  assert.ok(s0.sinRitmo.length >= 1);
});

test('Regresión 11 dic: registrar dos veces el mismo festivo da el mismo resultado que una sola vez', () => {
  const festivo = { t: 'cal', entry: { date: D(1), line: 'bloques', tipo: 'festivo' } };
  const una = compute(applyOps(buildExample(), [festivo])), dos = compute(applyOps(buildExample(), [festivo, festivo]));
  assert.deepEqual(weekSummary(dos, 0), weekSummary(una, 0));
  assert.deepEqual(dos.rows.bloque.slice(0, 7).map((r) => r.saldo), una.rows.bloque.slice(0, 7).map((r) => r.saldo));
});

test('Stock por cobertura (Fabio): suma de los periodos ÷ días totales × días de cobertura', () => {
  const c = { metodo: 'cobertura', periodos: [1900, 2100, 2900], diasTotales: 21, diasCobertura: 1 };
  assert.ok(Math.abs(6900 / 21 - 328.57) < 0.01);
  assert.equal(sv(c), 329); // consumo ≈ 328,6 por día
  assert.equal(sv({ metodo: 'cobertura', periodos: [800], diasTotales: 7, diasCobertura: 3 }), 343); // 800 ÷ 7 = 114,3 por día
  assert.equal(sv({ metodo: 'cobertura', periodos: [], diasTotales: 21, diasCobertura: 3 }), 0);
  assert.equal(sv({ metodo: 'cobertura', periodos: [100], diasCobertura: 3 }), 43); // sin días: 7 × periodos
  assert.ok(Number.isFinite(sv({ metodo: 'cobertura', periodos: [], diasCobertura: 3 })));
});
test('Stock por cobertura: los datos guardados con diasPeriodo se convierten a diasPeriodo × periodos', () => {
  assert.equal(diasTotalesDe({ periodos: [1, 2, 3], diasPeriodo: 21 }), 63);
  assert.equal(sv({ metodo: 'cobertura', periodos: [2100, 2100], diasPeriodo: 21, diasCobertura: 3 }), 300);
});
